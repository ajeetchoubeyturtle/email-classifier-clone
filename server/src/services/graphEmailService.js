/**
 * Microsoft Graph API Email Service
 *
 * Implements email send/receive via the Microsoft Graph REST API
 * using app-only (client credentials) authentication.
 *
 * An Azure AD app registration with admin-consented Mail.ReadWrite + Mail.Send
 * application permissions can access any mailbox in the tenant.
 */
const axios = require('axios');
const logger = require('../config/logger');

const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
const TOKEN_URL_FMT = 'https://login.microsoftonline.com/%s/oauth2/v2.0/token';
const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';

// Custom headers – consistent with the IMAP/SMTP channel
const HEADER_LOOP_PREVENTION = 'X-Libredesk-Loop-Prevention';
const HEADER_CONVERSATION_ID = 'X-Libredesk-Conversation-UUID';
const HEADER_AUTO_SUBMITTED = 'Auto-Submitted';
const HEADER_AUTOREPLY = 'X-Autoreply';

class GraphEmailService {
  /**
   * @param {object} opts
   * @param {number} opts.inboxId - DB primary key of this inbox
   * @param {object} opts.config  - GraphConfig from inbox config JSON
   * @param {string} opts.config.client_id
   * @param {string} opts.config.client_secret
   * @param {string} opts.config.tenant_id
   * @param {string} opts.config.mailbox_email
   * @param {string} [opts.config.read_interval] - e.g. "10s"
   * @param {boolean} [opts.enablePlusAddressing]
   */
  constructor(opts) {
    this.inboxId = opts.inboxId;
    this.cfg = opts.config;
    this.enablePlusAddr = opts.enablePlusAddressing || false;

    if (!this.cfg.client_id || !this.cfg.client_secret || !this.cfg.tenant_id) {
      throw new Error('Microsoft Graph: client_id, client_secret, and tenant_id are required');
    }
    if (!this.cfg.mailbox_email) {
      throw new Error('Microsoft Graph: mailbox_email is required');
    }

    // Token cache
    this._token = null;
    this._tokenExpiresAt = null;

    // Delta link for incremental sync
    this._deltaLink = null;

    this.httpClient = axios.create({ timeout: 30000 });
  }

  /**
   * Obtain a client-credentials access token, caching until near expiry.
   */
  async getAccessToken() {
    // Return cached token if still valid (5-minute buffer)
    if (this._token && this._tokenExpiresAt && Date.now() + 5 * 60 * 1000 < this._tokenExpiresAt) {
      return this._token;
    }

    const tokenUrl = TOKEN_URL_FMT.replace('%s', encodeURIComponent(this.cfg.tenant_id));
    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.cfg.client_id,
      client_secret: this.cfg.client_secret,
      scope: GRAPH_SCOPE,
    });

    const resp = await this.httpClient.post(tokenUrl, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    if (resp.data.error) {
      throw new Error(`Graph token error: ${resp.data.error}: ${resp.data.error_description}`);
    }

    this._token = resp.data.access_token;
    this._tokenExpiresAt = Date.now() + resp.data.expires_in * 1000;
    return this._token;
  }

  /**
   * Poll for new messages using the Graph delta API.
   * On the first call, fetches all inbox messages; subsequent calls use the delta link
   * for incremental sync.
   * @returns {Array<object>} Processed message objects
   */
  async pollMessages() {
    const token = await this.getAccessToken();
    let fetchURL = this._deltaLink;

    if (!fetchURL) {
      // First sync: all messages in inbox
      const params = new URLSearchParams({
        $select: 'id,subject,from,toRecipients,ccRecipients,bccRecipients,body,hasAttachments,internetMessageId,receivedDateTime,internetMessageHeaders',
        $expand: 'attachments',
      });
      fetchURL = `${GRAPH_BASE_URL}/users/${encodeURIComponent(this.cfg.mailbox_email)}/mailFolders/inbox/messages/delta?${params}`;
    }

    const processedMessages = [];
    let newDeltaLink = null;

    while (fetchURL) {
      const resp = await this.httpClient.get(fetchURL, {
        headers: {
          Authorization: `Bearer ${token}`,
          Prefer: 'outlook.body-content-type="html"',
        },
      });

      const page = resp.data;

      for (const msg of (page.value || [])) {
        try {
          const processed = this._processMessage(msg);
          if (processed) {
            processedMessages.push(processed);
          }
        } catch (err) {
          logger.error('Graph: error processing message', { id: msg.id, error: err.message });
        }
      }

      if (page['@odata.nextLink']) {
        fetchURL = page['@odata.nextLink'];
      } else {
        newDeltaLink = page['@odata.deltaLink'] || null;
        fetchURL = null;
      }
    }

    if (newDeltaLink) {
      this._deltaLink = newDeltaLink;
    }

    return processedMessages;
  }

  /**
   * Backfill historical emails received on or after `since`.
   * Does NOT update the delta link so normal incremental sync is unaffected.
   * @param {Date} since
   * @returns {Array<object>}
   */
  async backfill(since) {
    const token = await this.getAccessToken();

    const params = new URLSearchParams({
      $filter: `receivedDateTime ge ${since.toISOString()}`,
      $select: 'id,subject,from,toRecipients,ccRecipients,bccRecipients,body,hasAttachments,internetMessageId,receivedDateTime,internetMessageHeaders',
      $expand: 'attachments',
      $orderby: 'receivedDateTime asc',
    });

    let fetchURL = `${GRAPH_BASE_URL}/users/${encodeURIComponent(this.cfg.mailbox_email)}/mailFolders/inbox/messages?${params}`;
    const processedMessages = [];

    while (fetchURL) {
      const resp = await this.httpClient.get(fetchURL, {
        headers: {
          Authorization: `Bearer ${token}`,
          Prefer: 'outlook.body-content-type="html"',
        },
      });

      for (const msg of (resp.data.value || [])) {
        try {
          const processed = this._processMessage(msg);
          if (processed) {
            processedMessages.push(processed);
          }
        } catch (err) {
          logger.error('Graph backfill: error processing message', { id: msg.id, error: err.message });
        }
      }

      fetchURL = resp.data['@odata.nextLink'] || null;
    }

    return processedMessages;
  }

  /**
   * Send an email via the Graph API /sendMail endpoint using MIME format.
   * MIME format enables proper RFC 5322 threading headers (In-Reply-To, References, Message-ID).
   * @param {object} message
   */
  async sendMail(message) {
    const token = await this.getAccessToken();

    const mimeMessage = this._buildMIMEMessage(message);
    const encoded = Buffer.from(mimeMessage).toString('base64');

    const endpoint = `${GRAPH_BASE_URL}/users/${encodeURIComponent(this.cfg.mailbox_email)}/sendMail`;

    const resp = await this.httpClient.post(endpoint, encoded, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'text/plain',
      },
      validateStatus: (s) => s === 202,
    });

    return resp.status === 202;
  }

  /**
   * Send an email using the JSON sendMail endpoint (simpler, no custom headers).
   * @param {object} message
   */
  async sendMailJSON(message) {
    const token = await this.getAccessToken();

    const endpoint = `${GRAPH_BASE_URL}/users/${encodeURIComponent(this.cfg.mailbox_email)}/sendMail`;

    const payload = {
      message: {
        subject: message.subject,
        body: {
          contentType: message.content_type === 'text' ? 'Text' : 'HTML',
          content: message.content,
        },
        toRecipients: (message.to || []).map(a => ({ emailAddress: { address: a } })),
        ccRecipients: (message.cc || []).map(a => ({ emailAddress: { address: a } })),
        bccRecipients: (message.bcc || []).map(a => ({ emailAddress: { address: a } })),
      },
      saveToSentItems: true,
    };

    if (message.attachments && message.attachments.length > 0) {
      payload.message.attachments = message.attachments.map(att => ({
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: att.name,
        contentType: att.content_type,
        contentBytes: att.content instanceof Buffer
          ? att.content.toString('base64')
          : att.content,
      }));
    }

    await this.httpClient.post(endpoint, payload, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      validateStatus: (s) => s === 202,
    });
  }

  /**
   * Process a single Graph API message into a normalized format.
   * @private
   */
  _processMessage(msg) {
    if (!msg.from?.emailAddress?.address) {
      return null;
    }

    const headers = msg.internetMessageHeaders || [];
    const fromAddr = msg.from.emailAddress.address.toLowerCase();

    // Skip auto-replies
    for (const h of headers) {
      const name = h.name.toLowerCase();
      if (name === HEADER_AUTO_SUBMITTED.toLowerCase() && h.value && h.value.toLowerCase() !== 'no') {
        return null;
      }
      if (name === HEADER_AUTOREPLY.toLowerCase() && h.value) {
        return null;
      }
    }

    // Skip messages sent by this inbox (loop prevention)
    const inboxEmail = this.cfg.mailbox_email.toLowerCase();
    for (const h of headers) {
      if (h.name.toLowerCase() === HEADER_LOOP_PREVENTION.toLowerCase() &&
          h.value.toLowerCase() === inboxEmail) {
        return null;
      }
    }

    // Prefer RFC 5322 Message-ID; fall back to Graph's internal ID
    let messageId = (msg.internetMessageId || '').replace(/^<|>$/g, '').trim();
    if (!messageId) messageId = msg.id;

    // Extract threading headers and conversation UUID
    let inReplyTo = '';
    let references = [];
    let convUUID = '';

    for (const h of headers) {
      switch (h.name.toLowerCase()) {
        case 'in-reply-to':
          inReplyTo = h.value.replace(/^<|>$/g, '').trim();
          break;
        case 'references':
          references = h.value.split(/\s+/).map(r => r.replace(/^<|>$/g, '').trim()).filter(Boolean);
          break;
        case 'reply-to':
          convUUID = extractConvUUID(h.value) || convUUID;
          break;
      }
    }

    // Also check To addresses for plus-addressed conv UUID
    if (!convUUID) {
      for (const r of (msg.toRecipients || [])) {
        const uuid = extractConvUUID(r.emailAddress?.address);
        if (uuid) { convUUID = uuid; break; }
      }
    }

    const toAddrs = extractAddrs(msg.toRecipients);
    const ccAddrs = extractAddrs(msg.ccRecipients);
    const bccAddrs = extractAddrs(msg.bccRecipients);

    const [firstName, lastName] = splitName(msg.from.emailAddress.name || '');

    // Determine content type
    const contentType = (msg.body?.contentType || '').toLowerCase() === 'text' ? 'text' : 'html';

    // Process attachments
    const attachments = [];
    if (msg.attachments) {
      for (const att of msg.attachments) {
        if (att['@odata.type'] !== '#microsoft.graph.fileAttachment') continue;
        attachments.push({
          name: att.name,
          content_type: att.contentType,
          content_bytes: att.contentBytes, // base64
          content_id: att.contentId,
          is_inline: att.isInline,
          size: att.size,
        });
      }
    }

    return {
      inbox_id: this.inboxId,
      message_id: messageId,
      subject: msg.subject || '',
      from_address: fromAddr,
      from_name: msg.from.emailAddress.name || '',
      first_name: firstName,
      last_name: lastName,
      to: toAddrs,
      cc: ccAddrs,
      bcc: bccAddrs,
      content: msg.body?.content || '',
      content_type: contentType,
      in_reply_to: inReplyTo,
      references,
      conversation_uuid: convUUID,
      received_at: msg.receivedDateTime ? new Date(msg.receivedDateTime) : new Date(),
      attachments,
      meta: { from: [fromAddr], to: toAddrs, cc: ccAddrs, bcc: bccAddrs, subject: msg.subject },
    };
  }

  /**
   * Build a raw RFC 5322 MIME email message as string.
   * Using MIME allows setting In-Reply-To, References, Message-ID for threading.
   * @private
   */
  _buildMIMEMessage(m) {
    let buf = '';

    const writeHeader = (key, val) => {
      if (val) buf += `${key}: ${val}\r\n`;
    };

    const bodyContentType = m.content_type === 'text'
      ? 'text/plain; charset=UTF-8'
      : 'text/html; charset=UTF-8';

    // Reply-To with plus address for conversation matching
    let replyToAddr = '';
    if (this.enablePlusAddr && m.conversation_uuid) {
      replyToAddr = buildPlusAddress(this.cfg.mailbox_email, m.conversation_uuid);
    }

    writeHeader('From', m.from || this.cfg.mailbox_email);
    writeHeader('To', (m.to || []).join(', '));
    if (m.cc && m.cc.length) writeHeader('Cc', m.cc.join(', '));
    if (m.bcc && m.bcc.length) writeHeader('Bcc', m.bcc.join(', '));
    writeHeader('Subject', (m.subject || '').trim());

    if (m.source_id) writeHeader('Message-ID', `<${m.source_id.replace(/^<|>$/g, '')}>`);
    if (m.in_reply_to) writeHeader('In-Reply-To', `<${m.in_reply_to.replace(/^<|>$/g, '')}>`);
    if (m.references && m.references.length) {
      const refs = m.references.map(r => `<${r.replace(/^<|>$/g, '')}>`).join(' ');
      writeHeader('References', refs);
    }

    writeHeader('Reply-To', replyToAddr);
    writeHeader(HEADER_LOOP_PREVENTION, extractEmail(m.from || this.cfg.mailbox_email));
    writeHeader(HEADER_CONVERSATION_ID, m.conversation_uuid || '');

    buf += 'MIME-Version: 1.0\r\n';
    buf += `Content-Type: ${bodyContentType}\r\n`;
    buf += 'Content-Transfer-Encoding: quoted-printable\r\n';
    buf += '\r\n';
    buf += m.content || '';

    return buf;
  }
}

// ─── Static helper: validate Graph credentials ───
async function validateGraphCredentials(clientId, clientSecret, tenantId) {
  const tokenUrl = TOKEN_URL_FMT.replace('%s', encodeURIComponent(tenantId));
  const params = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: GRAPH_SCOPE,
  });

  try {
    const resp = await axios.post(tokenUrl, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 15000,
    });
    return { valid: true, token: resp.data.access_token };
  } catch (err) {
    const errData = err.response?.data || {};
    return {
      valid: false,
      error: errData.error_description || err.message,
    };
  }
}

// ─── Helpers ───

function extractAddrs(recipients) {
  return (recipients || [])
    .map(r => r.emailAddress?.address?.toLowerCase())
    .filter(Boolean);
}

function splitName(fullName) {
  const parts = (fullName || '').trim().split(/\s+/);
  if (parts.length === 0) return ['', ''];
  if (parts.length === 1) return [parts[0], ''];
  return [parts[0], parts.slice(1).join(' ')];
}

function extractConvUUID(text) {
  if (!text) return null;
  const match = text.match(/\+conv-([a-f0-9-]{36})/i);
  return match ? match[1] : null;
}

function extractEmail(from) {
  if (!from) return '';
  const match = from.match(/<(.+?)>/);
  return match ? match[1].toLowerCase() : from.toLowerCase();
}

function buildPlusAddress(email, conversationUUID) {
  const parts = email.split('@');
  if (parts.length !== 2) return email;
  return `${parts[0]}+conv-${conversationUUID}@${parts[1]}`;
}

module.exports = {
  GraphEmailService,
  validateGraphCredentials,
  buildPlusAddress,
  extractConvUUID,
};
