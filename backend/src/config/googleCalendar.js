const config = require('./env');
const { isValidKey } = require('../utils/tokenCipher');

/**
 * Lets the app create its own calendar and manage the events on it, and nothing else in the account.
 * (`calendar.events` would expose every calendar, yet could not create one.)
 */
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3/calendars';
const TIMEOUT_MS = 10000;
const EXCHANGE_TIMEOUT_MS = 5000;
const RATE_LIMITS = ['rateLimitExceeded', 'userRateLimitExceeded'];

class GoogleError extends Error {
  constructor(message, { status = 0, reason = '' } = {}) {
    super(message);
    this.name = 'GoogleError';
    this.status = status;
    this.reason = reason;
    /** Worth trying again: no answer, a server error or a rate limit. */
    this.temporary = status === 0 || status === 429 || status >= 500 || (status === 403 && RATE_LIMITS.includes(reason));
  }
}

async function request(url, options, timeout = TIMEOUT_MS) {
  let response;
  let body;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
    const text = await response.text();
    body = text ? JSON.parse(text) : {};
  } catch (error) {
    if (!response || response.ok) throw new GoogleError(`No usable answer from Google: ${error.message}`);
    body = {};
  }
  if (response.ok) return body;
  // OAuth endpoints answer {error: "code"}; the Calendar API answers {error: {message, errors: [{reason}]}}.
  const { error } = body;
  const reason = typeof error === 'string' ? error : error?.errors?.[0]?.reason || '';
  throw new GoogleError(error?.message || body.error_description || reason || `HTTP ${response.status}`, {
    status: response.status, reason,
  });
}

const oauth = (url, params, timeout) => request(url, { method: 'POST', body: new URLSearchParams(params) }, timeout);

const api = (token, method, path, body) => request(`${API}${path}`, {
  method,
  headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
  body: body && JSON.stringify(body),
});

const at = (...parts) => `/${parts.map((p) => encodeURIComponent(p)).join('/')}`;
const client = () => ({ client_id: config.google.clientId, client_secret: config.google.clientSecret });

module.exports = {
  SCOPE,
  GoogleError,

  isConfigured: () => Boolean(config.google.clientId && config.google.clientSecret && isValidKey(config.encryptionKey)),

  consentUrl: (state) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    response_type: 'code',
    scope: SCOPE,
    // Together these make Google return a refresh token every time.
    access_type: 'offline',
    prompt: 'consent',
    state,
  })}`,

  exchangeCode: (code) => oauth(
    TOKEN_URL,
    { ...client(), code, redirect_uri: config.google.redirectUri, grant_type: 'authorization_code' },
    EXCHANGE_TIMEOUT_MS
  ),
  refresh: (refreshToken) => oauth(TOKEN_URL, { ...client(), refresh_token: refreshToken, grant_type: 'refresh_token' }),
  revoke: (token) => oauth(REVOKE_URL, { token }),

  getCalendar: (token, id) => api(token, 'GET', at(id)),
  createCalendar: (token, body) => api(token, 'POST', '', body),
  insertEvent: (token, calendarId, id, event) => api(token, 'POST', at(calendarId, 'events'), { ...event, id }),
  updateEvent: (token, calendarId, id, event) => api(token, 'PUT', at(calendarId, 'events', id), event),
  deleteEvent: (token, calendarId, id) => api(token, 'DELETE', at(calendarId, 'events', id)),
};
