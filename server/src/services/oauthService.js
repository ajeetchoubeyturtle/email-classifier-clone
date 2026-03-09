/**
 * OAuth 2.0 Service for Email Channels
 *
 * Supports Microsoft and Google OAuth providers for IMAP/SMTP authentication.
 * Handles authorization URL generation, code exchange, and token refresh.
 */

const MICROSOFT_SCOPES = [
  'https://outlook.office.com/IMAP.AccessAsUser.All',
  'https://outlook.office.com/SMTP.Send',
  'offline_access',
  'openid',
  'email',
];

const GOOGLE_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/userinfo.email',
];

const MICROSOFT_AUTH_URL = 'https://login.microsoftonline.com/%TENANT%/oauth2/v2.0/authorize';
const MICROSOFT_TOKEN_URL = 'https://login.microsoftonline.com/%TENANT%/oauth2/v2.0/token';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

const axios = require('axios');

/**
 * Build the authorization URL for the user to consent.
 * @param {string} provider - 'microsoft' or 'google'
 * @param {string} clientId
 * @param {string} redirectUri
 * @param {string} state - CSRF state token
 * @param {string} [tenantId] - Azure AD tenant ID (default 'common')
 * @returns {string} authorization URL
 */
function buildAuthorizationURL(provider, clientId, redirectUri, state, tenantId) {
  if (provider === 'microsoft') {
    const tenant = tenantId || 'common';
    const url = new URL(MICROSOFT_AUTH_URL.replace('%TENANT%', encodeURIComponent(tenant)));
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', MICROSOFT_SCOPES.join(' '));
    url.searchParams.set('state', state);
    url.searchParams.set('response_mode', 'query');
    url.searchParams.set('prompt', 'select_account');
    url.searchParams.set('access_type', 'offline');
    return url.toString();
  }

  if (provider === 'google') {
    const url = new URL(GOOGLE_AUTH_URL);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', GOOGLE_SCOPES.join(' '));
    url.searchParams.set('state', state);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    return url.toString();
  }

  throw new Error(`Unsupported OAuth provider: ${provider}`);
}

/**
 * Exchange an authorization code for access and refresh tokens.
 * @param {string} provider - 'microsoft' or 'google'
 * @param {object} opts
 * @param {string} opts.clientId
 * @param {string} opts.clientSecret
 * @param {string} opts.code
 * @param {string} opts.redirectUri
 * @param {string} [opts.tenantId]
 * @returns {Promise<object>} { access_token, refresh_token, expires_in, expires_at }
 */
async function exchangeCodeForToken(provider, opts) {
  let tokenUrl;
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    code: opts.code,
    redirect_uri: opts.redirectUri,
  });

  if (provider === 'microsoft') {
    const tenant = opts.tenantId || 'common';
    tokenUrl = MICROSOFT_TOKEN_URL.replace('%TENANT%', encodeURIComponent(tenant));
    params.set('scope', MICROSOFT_SCOPES.join(' '));
  } else if (provider === 'google') {
    tokenUrl = GOOGLE_TOKEN_URL;
  } else {
    throw new Error(`Unsupported OAuth provider: ${provider}`);
  }

  const resp = await axios.post(tokenUrl, params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000,
  });

  const data = resp.data;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in,
    expires_at: new Date(Date.now() + data.expires_in * 1000),
  };
}

/**
 * Refresh an access token using a refresh token.
 * @param {string} provider - 'microsoft' or 'google'
 * @param {object} opts
 * @param {string} opts.clientId
 * @param {string} opts.clientSecret
 * @param {string} opts.refreshToken
 * @param {string} [opts.tenantId]
 * @returns {Promise<object>} { access_token, refresh_token, expires_in, expires_at }
 */
async function refreshToken(provider, opts) {
  let tokenUrl;
  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    refresh_token: opts.refreshToken,
  });

  if (provider === 'microsoft') {
    const tenant = opts.tenantId || 'common';
    tokenUrl = MICROSOFT_TOKEN_URL.replace('%TENANT%', encodeURIComponent(tenant));
    params.set('scope', MICROSOFT_SCOPES.join(' '));
  } else if (provider === 'google') {
    tokenUrl = GOOGLE_TOKEN_URL;
  } else {
    throw new Error(`Unsupported OAuth provider: ${provider}`);
  }

  const resp = await axios.post(tokenUrl, params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000,
  });

  const data = resp.data;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || opts.refreshToken, // Google may not return new refresh token
    expires_in: data.expires_in,
    expires_at: new Date(Date.now() + data.expires_in * 1000),
  };
}

/**
 * Check if a token is expired or about to expire (5-minute buffer).
 */
function isTokenExpired(expiresAt) {
  if (!expiresAt) return true;
  const exp = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
  return Date.now() + 5 * 60 * 1000 >= exp;
}

/**
 * Build XOAUTH2 SASL string for IMAP/SMTP authentication.
 * @param {string} username - email address
 * @param {string} accessToken
 * @returns {string} base64 encoded XOAUTH2 string
 */
function buildXOAuth2String(username, accessToken) {
  const authString = `user=${username}\x01auth=Bearer ${accessToken}\x01\x01`;
  return Buffer.from(authString).toString('base64');
}

module.exports = {
  buildAuthorizationURL,
  exchangeCodeForToken,
  refreshToken,
  isTokenExpired,
  buildXOAuth2String,
  MICROSOFT_SCOPES,
  GOOGLE_SCOPES,
};
