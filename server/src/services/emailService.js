const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { getDB } = require('../database/connection');
const { decrypt } = require('../utils/crypto');
const logger = require('../config/logger');

class EmailService {
  constructor() {
    this.transporters = new Map(); // inbox_id -> transporter
  }

  /**
   * Get or create SMTP transporter for an inbox
   */
  async getTransporter(inboxId) {
    if (this.transporters.has(inboxId)) {
      return this.transporters.get(inboxId);
    }

    const db = getDB();
    const inbox = await db('inboxes').where('id', inboxId).first();
    if (!inbox || inbox.channel !== 'email') {
      throw new Error(`Inbox ${inboxId} is not an email inbox`);
    }

    const config = inbox.config || {};
    const smtp = config.smtp || {};

    const transportConfig = {
      host: smtp.host,
      port: parseInt(smtp.port) || 587,
      secure: smtp.security === 'ssl',
      auth: {},
    };

    // Handle auth type
    if (smtp.auth_type === 'plain' || smtp.auth_type === 'login') {
      transportConfig.auth = {
        user: smtp.username,
        pass: smtp.password ? decrypt(smtp.password) : '',
      };
    } else if (smtp.auth_type === 'oauth2') {
      transportConfig.auth = {
        type: 'OAuth2',
        user: smtp.username,
        accessToken: smtp.oauth_access_token ? decrypt(smtp.oauth_access_token) : '',
      };
    }

    if (smtp.security === 'starttls') {
      transportConfig.requireTLS = true;
    }

    // Custom HELO hostname
    if (smtp.helo_host) {
      transportConfig.name = smtp.helo_host;
    }

    const transporter = nodemailer.createTransport(transportConfig);
    this.transporters.set(inboxId, transporter);

    return transporter;
  }

  /**
   * Send an email through an inbox
   */
  async sendEmail(inboxId, { to, cc, bcc, subject, html, text, inReplyTo, references, attachments, headers }) {
    const db = getDB();
    const inbox = await db('inboxes').where('id', inboxId).first();
    if (!inbox) throw new Error(`Inbox ${inboxId} not found`);

    const config = inbox.config || {};
    const smtp = config.smtp || {};

    const transporter = await this.getTransporter(inboxId);

    const mailOptions = {
      from: `"${inbox.name}" <${smtp.from_address || smtp.username}>`,
      to: Array.isArray(to) ? to.join(', ') : to,
      subject,
      html,
      text,
      headers: headers || {},
    };

    if (cc) mailOptions.cc = Array.isArray(cc) ? cc.join(', ') : cc;
    if (bcc) mailOptions.bcc = Array.isArray(bcc) ? bcc.join(', ') : bcc;
    if (inReplyTo) mailOptions.inReplyTo = inReplyTo;
    if (references) mailOptions.references = Array.isArray(references) ? references.join(' ') : references;

    if (attachments && attachments.length > 0) {
      mailOptions.attachments = attachments.map((att) => ({
        filename: att.filename || att.name,
        path: att.path || att.url,
        contentType: att.content_type,
      }));
    }

    try {
      const info = await transporter.sendMail(mailOptions);
      logger.info(`Email sent via inbox ${inboxId}: ${info.messageId}`);
      return { messageId: info.messageId, response: info.response };
    } catch (err) {
      logger.error(`Email send failed for inbox ${inboxId}:`, err);
      throw err;
    }
  }

  /**
   * Send a conversation reply email
   */
  async sendConversationReply(messageId) {
    const db = getDB();

    const message = await db('conversation_messages')
      .where('id', messageId)
      .first();

    if (!message) throw new Error(`Message ${messageId} not found`);

    const conversation = await db('conversations')
      .where('id', message.conversation_id)
      .first();

    if (!conversation) throw new Error(`Conversation for message ${messageId} not found`);

    const inbox = await db('inboxes')
      .where('id', conversation.inbox_id)
      .first();

    if (!inbox) throw new Error(`Inbox ${conversation.inbox_id} not found`);

    // Get the contact's email
    const contact = await db('users').where('id', conversation.contact_id).first();
    if (!contact) throw new Error('Contact not found');

    const contactChannel = await db('contact_channels')
      .where({ user_id: contact.id })
      .first();

    const toEmail = contactChannel ? contactChannel.value : contact.email;
    if (!toEmail) throw new Error('Contact has no email address');

    // Build references chain
    const previousMessages = await db('conversation_messages')
      .where('conversation_id', conversation.id)
      .whereNotNull('meta')
      .orderBy('created_at', 'asc')
      .select('meta');

    const references = previousMessages
      .map((m) => m.meta?.email_message_id)
      .filter(Boolean);

    // Get attachments
    let attachments = [];
    if (message.meta?.attachment_ids) {
      attachments = await db('media')
        .whereIn('id', message.meta.attachment_ids);
    }

    try {
      const result = await this.sendEmail(conversation.inbox_id, {
        to: toEmail,
        cc: message.meta?.cc,
        bcc: message.meta?.bcc,
        subject: `Re: ${conversation.subject}`,
        html: message.content,
        text: message.content_text,
        inReplyTo: references.length > 0 ? references[references.length - 1] : undefined,
        references,
        attachments,
        headers: {
          'X-LibreDesk-Conversation': conversation.uuid,
          'X-LibreDesk-Message': message.id.toString(),
        },
      });

      // Update message with email info
      await db('conversation_messages')
        .where('id', messageId)
        .update({
          status: 'sent',
          meta: db.raw(`meta || ?::jsonb`, [
            JSON.stringify({ email_message_id: result.messageId }),
          ]),
          updated_at: db.fn.now(),
        });

      return result;
    } catch (err) {
      // Mark message as failed
      await db('conversation_messages')
        .where('id', messageId)
        .update({
          status: 'failed',
          meta: db.raw(`meta || ?::jsonb`, [
            JSON.stringify({ error: err.message }),
          ]),
          updated_at: db.fn.now(),
        });

      throw err;
    }
  }

  /**
   * Create an IMAP connection for an inbox
   */
  async createImapConnection(inboxId) {
    const db = getDB();
    const inbox = await db('inboxes').where('id', inboxId).first();
    if (!inbox || inbox.channel !== 'email') {
      throw new Error(`Inbox ${inboxId} is not an email inbox`);
    }

    const config = inbox.config || {};
    const imap = config.imap || {};

    const imapConfig = {
      host: imap.host,
      port: parseInt(imap.port) || 993,
      secure: imap.security !== 'none',
      auth: {},
      logger: false,
    };

    if (imap.auth_type === 'plain' || imap.auth_type === 'login') {
      imapConfig.auth = {
        user: imap.username,
        pass: imap.password ? decrypt(imap.password) : '',
      };
    } else if (imap.auth_type === 'oauth2') {
      imapConfig.auth = {
        user: imap.username,
        accessToken: imap.oauth_access_token ? decrypt(imap.oauth_access_token) : '',
      };
    }

    if (imap.tls_skip_verify) {
      imapConfig.tls = { rejectUnauthorized: false };
    }

    return new ImapFlow(imapConfig);
  }

  /**
   * Poll an inbox for new emails
   */
  async pollInbox(inboxId) {
    const db = getDB();
    const inbox = await db('inboxes').where('id', inboxId).first();
    if (!inbox || !inbox.is_active || inbox.channel !== 'email') return;

    const config = inbox.config || {};
    const imap = config.imap || {};
    const mailbox = imap.mailbox || 'INBOX';

    let client;
    try {
      client = await this.createImapConnection(inboxId);
      await client.connect();

      const lock = await client.getMailboxLock(mailbox);
      try {
        // Fetch unseen messages
        const messages = [];
        for await (const msg of client.fetch({ seen: false }, { source: true, flags: true, uid: true })) {
          messages.push(msg);
        }

        for (const msg of messages) {
          try {
            await this.processIncomingEmail(inboxId, msg);
            // Mark as seen
            await client.messageFlagsAdd({ uid: msg.uid }, ['\\Seen'], { uid: true });
          } catch (err) {
            logger.error(`Error processing email UID ${msg.uid} for inbox ${inboxId}:`, err);
          }
        }

        logger.info(`Polled inbox ${inboxId}: ${messages.length} new messages`);
      } finally {
        lock.release();
      }
    } catch (err) {
      logger.error(`IMAP poll error for inbox ${inboxId}:`, err);
    } finally {
      if (client) {
        await client.logout().catch(() => {});
      }
    }
  }

  /**
   * Process an incoming email and create/update conversation
   */
  async processIncomingEmail(inboxId, rawMessage) {
    const db = getDB();
    const parsed = await simpleParser(rawMessage.source);

    const fromAddress = parsed.from?.value?.[0]?.address;
    const fromName = parsed.from?.value?.[0]?.name || '';
    if (!fromAddress) {
      logger.warn('Skipping email with no from address');
      return;
    }

    // Check if contact is blocked
    const existingContact = await db('users')
      .where('email', fromAddress)
      .where('type', 'contact')
      .first();

    if (existingContact?.status === 'blocked') {
      logger.info(`Skipping email from blocked contact: ${fromAddress}`);
      return;
    }

    // Find or create contact
    let contact;
    if (existingContact) {
      contact = existingContact;
    } else {
      const nameParts = fromName.split(' ');
      const [insertedContact] = await db('users').insert({
        email: fromAddress,
        first_name: nameParts[0] || fromAddress.split('@')[0],
        last_name: nameParts.slice(1).join(' ') || '',
        type: 'contact',
        status: 'active',
      }).returning('*');
      contact = insertedContact;

      // Add email as contact channel
      await db('contact_channels').insert({
        user_id: contact.id,
        type: 'email',
        value: fromAddress,
      });
    }

    // Check if this is a reply to an existing conversation
    let conversation = null;
    const emailReferences = parsed.references || [];
    const inReplyTo = parsed.inReplyTo;

    if (inReplyTo) {
      // Look for a message with this email_message_id
      const existingMessage = await db('conversation_messages')
        .whereRaw(`meta->>'email_message_id' = ?`, [inReplyTo])
        .first();

      if (existingMessage) {
        conversation = await db('conversations')
          .where('id', existingMessage.conversation_id)
          .first();
      }
    }

    // Also check X-LibreDesk-Conversation header
    if (!conversation && parsed.headers?.has('x-libredesk-conversation')) {
      const convUuid = parsed.headers.get('x-libredesk-conversation');
      conversation = await db('conversations').where('uuid', convUuid).first();
    }

    // Process attachments
    const attachmentIds = [];
    if (parsed.attachments && parsed.attachments.length > 0) {
      const fs = require('fs');
      const path = require('path');
      const uploadDir = process.env.UPLOAD_DIR || './uploads';

      for (const att of parsed.attachments) {
        const filename = `${Date.now()}-${att.filename || 'attachment'}`;
        const filepath = path.join(uploadDir, filename);

        await fs.promises.mkdir(uploadDir, { recursive: true });
        await fs.promises.writeFile(filepath, att.content);

        const [media] = await db('media').insert({
          filename: att.filename || 'attachment',
          content_type: att.contentType || 'application/octet-stream',
          size: att.size || att.content.length,
          provider: 'filesystem',
          storage_key: filename,
          meta: {},
        }).returning('*');

        attachmentIds.push(media.id);
      }
    }

    const htmlContent = parsed.html || `<p>${parsed.text || ''}</p>`;
    const textContent = parsed.text || '';

    if (conversation) {
      // Add message to existing conversation
      await db('conversation_messages').insert({
        conversation_id: conversation.id,
        type: 'incoming',
        sender_type: 'contact',
        sender_id: contact.id,
        content: htmlContent,
        content_text: textContent,
        status: 'received',
        meta: {
          email_message_id: parsed.messageId,
          cc: parsed.cc?.value?.map((c) => c.address) || [],
          attachment_ids: attachmentIds,
        },
      });

      // Reopen conversation if it was closed/resolved
      const closedStatuses = await db('conversation_statuses')
        .whereIn('name', ['Closed', 'Resolved'])
        .pluck('id');

      if (closedStatuses.includes(conversation.status_id)) {
        const openStatus = await db('conversation_statuses')
          .where('name', 'Open')
          .first();

        if (openStatus) {
          await db('conversations')
            .where('id', conversation.id)
            .update({ status_id: openStatus.id, updated_at: db.fn.now() });
        }
      } else {
        await db('conversations')
          .where('id', conversation.id)
          .update({ updated_at: db.fn.now() });
      }

      logger.info(`Added reply to conversation ${conversation.uuid} from ${fromAddress}`);
    } else {
      // Create new conversation
      const { v4: uuidv4 } = require('uuid');

      const defaultStatus = await db('conversation_statuses').where('is_default', true).first();
      const defaultPriority = await db('conversation_priorities').orderBy('sort_order', 'asc').first();

      const lastConv = await db('conversations').orderBy('id', 'desc').first();
      const nextRef = (lastConv?.reference_number || 0) + 1;

      const [newConversation] = await db('conversations').insert({
        uuid: uuidv4(),
        reference_number: nextRef,
        inbox_id: inboxId,
        contact_id: contact.id,
        subject: parsed.subject || '(No Subject)',
        status_id: defaultStatus?.id,
        priority_id: defaultPriority?.id,
        meta: {
          source: 'email',
          original_to: parsed.to?.value?.map((t) => t.address) || [],
          cc: parsed.cc?.value?.map((c) => c.address) || [],
        },
      }).returning('*');

      // Create the first message
      await db('conversation_messages').insert({
        conversation_id: newConversation.id,
        type: 'incoming',
        sender_type: 'contact',
        sender_id: contact.id,
        content: htmlContent,
        content_text: textContent,
        status: 'received',
        meta: {
          email_message_id: parsed.messageId,
          cc: parsed.cc?.value?.map((c) => c.address) || [],
          attachment_ids: attachmentIds,
        },
      });

      logger.info(`Created new conversation ${newConversation.uuid} from ${fromAddress}`);
    }
  }

  /**
   * Test SMTP connection
   */
  async testSmtp(config) {
    const transportConfig = {
      host: config.host,
      port: parseInt(config.port) || 587,
      secure: config.security === 'ssl',
      auth: {
        user: config.username,
        pass: config.password,
      },
    };

    if (config.security === 'starttls') {
      transportConfig.requireTLS = true;
    }

    const transporter = nodemailer.createTransport(transportConfig);
    await transporter.verify();
    return true;
  }

  /**
   * Test IMAP connection
   */
  async testImap(config) {
    const client = new ImapFlow({
      host: config.host,
      port: parseInt(config.port) || 993,
      secure: config.security !== 'none',
      auth: {
        user: config.username,
        pass: config.password,
      },
      logger: false,
    });

    await client.connect();
    await client.logout();
    return true;
  }

  /**
   * Clear cached transporter for an inbox (e.g., after config change)
   */
  clearTransporter(inboxId) {
    this.transporters.delete(inboxId);
  }
}

module.exports = new EmailService();
