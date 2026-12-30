/** In-memory Google OAuth + Calendar, reached by intercepting fetch, so the real client code runs. */
const crypto = require('crypto');

Object.assign(process.env, {
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:5173/settings/calendar',
  ENCRYPTION_KEY: 'ab'.repeat(32),
});

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
// Not every googleapis.com host: Gemini lives there too.
const HOSTS = ['oauth2.googleapis.com', 'www.googleapis.com'];
const realFetch = globalThis.fetch;

const google = {
  SCOPE,
  reset() {
    google.calendars = new Map();
    google.access = new Set();
    google.refresh = new Set();
    google.calls = [];
    google.grantedScope = SCOPE;
    /** Return {status, reason} or an Error to make a call fail. */
    google.fail = () => undefined;
    /** Awaited before each call. */
    google.before = async () => {};
  },
  /** Every event that is still visible, across calendars. */
  events: () => [...google.calendars.values()].flatMap((c) => [...c.events.values()]).filter((e) => e.status !== 'cancelled'),
  count: (method, part) => google.calls.filter((c) => c.method === method && c.url.includes(part)).length,
};
google.reset();

const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const apiError = (status, reason) => reply(status, { error: { code: status, message: `Google says ${reason}`, errors: [{ reason }] } });

function oauth(url, body) {
  const form = new URLSearchParams(body);
  if (url.pathname === '/revoke') {
    if (!google.refresh.delete(form.get('token'))) return reply(400, { error: 'invalid_token' });
    google.access.clear();
    return reply(200, {});
  }
  const access = `access-${crypto.randomUUID()}`;
  if (form.get('grant_type') === 'authorization_code') {
    if (form.get('code') !== 'good-code') return reply(400, { error: 'invalid_grant' });
    const refresh = `refresh-${crypto.randomUUID()}`;
    google.access.add(access);
    google.refresh.add(refresh);
    return reply(200, { access_token: access, refresh_token: refresh, expires_in: 3600, scope: google.grantedScope });
  }
  if (!google.refresh.has(form.get('refresh_token'))) return reply(400, { error: 'invalid_grant' });
  google.access.add(access);
  return reply(200, { access_token: access, expires_in: 3600, scope: google.grantedScope });
}

function calendarApi(method, url, body) {
  const [, id, , eventId] = url.pathname.replace('/calendar/v3', '').split('/').filter(Boolean).map(decodeURIComponent);
  if (!id) {
    const calendar = { id: `cal-${crypto.randomUUID()}`, ...body, events: new Map() };
    google.calendars.set(calendar.id, calendar);
    return reply(200, { id: calendar.id, summary: calendar.summary });
  }
  const calendar = google.calendars.get(id);
  if (!calendar) return apiError(404, 'notFound');
  if (!url.pathname.includes('/events')) return reply(200, { id });
  if (method === 'POST') {
    if (calendar.events.has(body.id)) return apiError(409, 'duplicate');
    calendar.events.set(body.id, body);
    return reply(200, body);
  }
  const event = calendar.events.get(eventId);
  if (!event) return apiError(404, 'notFound');
  if (method === 'DELETE') {
    if (event.status === 'cancelled') return apiError(410, 'deleted');
    event.status = 'cancelled';
    return new Response(null, { status: 204 });
  }
  calendar.events.set(eventId, { ...body, id: eventId });
  return reply(200, body);
}

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(String(input));
  if (!HOSTS.includes(url.hostname)) return realFetch(input, options);
  const call = { method: options.method || 'GET', url: String(input), body: options.body };
  google.calls.push(call);
  await google.before(call);
  const failure = google.fail(call);
  if (failure instanceof Error) throw failure;
  if (failure) return apiError(failure.status, failure.reason);
  if (url.hostname === 'oauth2.googleapis.com') return oauth(url, options.body);
  if (!google.access.has((options.headers?.Authorization || '').slice(7))) return apiError(401, 'authError');
  return calendarApi(call.method, url, options.body && JSON.parse(options.body));
};

module.exports = google;
