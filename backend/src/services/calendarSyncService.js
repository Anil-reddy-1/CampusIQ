const crypto = require('crypto');
const pool = require('../config/db');
const google = require('../config/googleCalendar');
const cipher = require('../utils/tokenCipher');
const logger = require('../utils/logger');
const { AppError, BadRequestError, NotFoundError } = require('../utils/error');
const { buildEvent, duplicateKey, eventId, fingerprint } = require('./calendarEvents');

const CALENDAR_NAME = 'CampusIQ Academic';
const MAX_ATTEMPTS = 3;
const REFRESH_MARGIN_MS = 60 * 1000;
const UNREACHABLE = 'Google Calendar could not be reached. We will try again shortly.';
const REJECTED = 'Google Calendar did not accept some events.';

const SOURCES = {
  timetable_entries: `day_of_week, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
    subject_name, location, semester_start_date::text, semester_end_date::text`,
  exam_schedule_entries: `subject_name, exam_date::text, to_char(start_time, 'HH24:MI') AS start_time, location`,
  deadline_records: 'title, due_date, subject_name, description',
};

const query = async (sql, params) => (await pool.query(sql, params)).rows;
const hashState = (state) => crypto.createHash('sha256').update(state).digest('hex');
const gone = (error) => [404, 410].includes(error.status);

/** Google no longer accepts our access: only the student can fix it. */
class ReconnectError extends Error {}

/**
 * Keeps a student's "CampusIQ Academic" calendar equal to their saved schedule, one way.
 * Each run compares the two and sends only the differences, so it is always safe to repeat.
 */
class CalendarSyncService {
  constructor() {
    this.retryDelayMs = 500;
    this.running = new Map(); // userId -> promise of the last queued run
    this.waiting = new Set(); // users with a background run that has not started yet
  }

  // ---------- Connection ----------

  requireConfigured() {
    if (!google.isConfigured()) {
      throw new AppError('Google Calendar is not set up on this server yet.', 503, 'CALENDAR_NOT_CONFIGURED');
    }
  }

  /** The Google consent page, tied to this student by a one-time state. */
  async startConnect(userId, timezone) {
    this.requireConfigured();
    const state = crypto.randomBytes(32).toString('base64url');
    await pool.query('DELETE FROM calendar_oauth_states WHERE expires_at < NOW()');
    await pool.query(
      `INSERT INTO calendar_oauth_states (state_hash, user_id, timezone, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')`,
      [hashState(state), userId, timezone]
    );
    return google.consentUrl(state);
  }

  async finishConnect(userId, { code, state }) {
    this.requireConfigured();
    const [started] = await query(
      `DELETE FROM calendar_oauth_states WHERE state_hash = $1 AND user_id = $2 AND expires_at > NOW() RETURNING timezone`,
      [hashState(state), userId]
    );
    if (!started) throw new BadRequestError('This connection link has expired. Please try again.', 'CALENDAR_LINK_EXPIRED');

    let tokens;
    try {
      tokens = await google.exchangeCode(code);
    } catch (error) {
      throw this.connectFailure(error);
    }
    if (!tokens.refresh_token || !(tokens.scope || '').split(' ').includes(google.SCOPE)) {
      throw new BadRequestError('CampusIQ needs permission to manage its own calendar. Please try again and allow it.', 'CALENDAR_PERMISSION_MISSING');
    }

    const [previous] = await query('SELECT calendar_id FROM calendar_connections WHERE user_id = $1', [userId]);
    let calendarId;
    try {
      calendarId = await this.ensureCalendar(previous?.calendar_id, started.timezone, (action) =>
        this.withRetry(() => action(tokens.access_token)));
    } catch (error) {
      throw this.connectFailure(error);
    }

    await pool.query(
      `INSERT INTO calendar_connections (user_id, access_token_encrypted, refresh_token_encrypted, token_expiry, calendar_id, timezone, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'active')
       ON CONFLICT (user_id) DO UPDATE SET
         access_token_encrypted = EXCLUDED.access_token_encrypted, refresh_token_encrypted = EXCLUDED.refresh_token_encrypted,
         token_expiry = EXCLUDED.token_expiry, calendar_id = EXCLUDED.calendar_id, timezone = EXCLUDED.timezone,
         status = 'active', last_error = NULL, needs_retry = FALSE, connected_at = NOW()`,
      [userId, cipher.encrypt(tokens.access_token), cipher.encrypt(tokens.refresh_token), this.expiry(tokens), calendarId, started.timezone]
    );
    this.schedule(userId);
    return this.status(userId);
  }

  connectFailure(error) {
    if (!(error instanceof google.GoogleError)) return error;
    logger.warn('Connecting Google Calendar failed', { status: error.status, reason: error.reason || error.message });
    if (error.reason === 'invalid_grant') {
      return new BadRequestError('This connection link has expired. Please try again.', 'CALENDAR_LINK_EXPIRED');
    }
    return new AppError('Google Calendar could not be connected. Please try again later.', 502, 'CALENDAR_CONNECT_FAILED');
  }

  /** Forget the tokens and ask Google to cancel them. Events already in the calendar stay. */
  async disconnect(userId) {
    const [old] = await query(
      `WITH old AS (SELECT user_id, refresh_token_encrypted FROM calendar_connections WHERE user_id = $1 AND status <> 'revoked' FOR UPDATE)
       UPDATE calendar_connections c
       SET status = 'revoked', access_token_encrypted = NULL, refresh_token_encrypted = NULL, token_expiry = NULL,
           last_error = NULL, needs_retry = FALSE
       FROM old WHERE c.user_id = old.user_id RETURNING old.refresh_token_encrypted AS token`,
      [userId]
    );
    if (!old) throw new NotFoundError(undefined, 'Calendar connection');
    try {
      const token = cipher.decrypt(old.token);
      await this.withRetry(() => google.revoke(token));
      return { revoked: true };
    } catch (error) {
      // An already dead token needs no revoking.
      if (error.reason === 'invalid_token') return { revoked: true };
      logger.warn('Revoking Google Calendar access failed', { reason: error.message });
      return { revoked: false };
    }
  }

  async connection(userId) {
    return (await query('SELECT * FROM calendar_connections WHERE user_id = $1', [userId]))[0];
  }

  /** What the dashboard needs. */
  async summary(userId) {
    const connection = await this.connection(userId);
    return {
      configured: google.isConfigured(),
      status: !connection || connection.status === 'revoked' ? 'disconnected' : connection.status,
    };
  }

  async status(userId) {
    const summary = await this.summary(userId);
    if (summary.status === 'disconnected') return summary;
    const connection = await this.connection(userId);
    return {
      ...summary,
      calendarName: CALENDAR_NAME,
      timezone: connection.timezone,
      connectedAt: connection.connected_at,
      lastSyncedAt: connection.last_synced_at,
      lastError: connection.last_error,
      syncing: this.running.has(userId),
      pending: (await this.changes(connection)).length,
    };
  }

  // ---------- Queueing ----------

  /** Sync in the background after a change. Never throws; returns whether a sync was started. */
  async trigger(userId) {
    try {
      if ((await this.connection(userId))?.status !== 'active') return false;
      this.schedule(userId);
      return true;
    } catch (error) {
      logger.error('Could not start a calendar sync', { userId, reason: error.message });
      return false;
    }
  }

  schedule(userId) {
    if (this.waiting.has(userId)) return;
    this.waiting.add(userId);
    this.enqueue(userId, () => {
      this.waiting.delete(userId);
      return this.run(userId);
    }).catch((error) => logger.error('Calendar sync failed', { userId, reason: error.message }));
  }

  /** One run at a time per student. */
  enqueue(userId, task) {
    const next = (this.running.get(userId) || Promise.resolve()).catch(() => {}).then(task);
    this.running.set(userId, next);
    const clear = () => { if (this.running.get(userId) === next) this.running.delete(userId); };
    next.then(clear, clear);
    return next;
  }

  sync(userId, options) {
    return this.enqueue(userId, () => this.run(userId, options));
  }

  async idle(userId) {
    while (this.running.has(userId)) await this.running.get(userId).catch(() => {});
  }

  /** Send everything again, repairing changes made in Google. */
  async resync(userId) {
    this.requireConfigured();
    if ((await this.summary(userId)).status === 'disconnected') throw new NotFoundError(undefined, 'Calendar connection');
    const result = await this.sync(userId, { force: true });
    if ((await this.connection(userId))?.status !== 'active') {
      throw new AppError('Please reconnect Google Calendar.', 409, 'CALENDAR_RECONNECT_REQUIRED');
    }
    return result;
  }

  /** Finish work cut short by a restart, or (onlyFailed) by Google being unreachable. */
  async resumeAll({ onlyFailed = false } = {}) {
    if (!google.isConfigured()) return;
    const users = await query(
      `SELECT user_id FROM calendar_connections WHERE status = 'active' AND (needs_retry OR NOT $1::boolean)`, [onlyFailed]);
    for (const { user_id: userId } of users) {
      await this.sync(userId).catch((error) => logger.error('Calendar sync failed', { userId, reason: error.message }));
    }
  }

  // ---------- Syncing ----------

  /** Differences between the saved schedule and what was last sent. */
  async changes(connection, force = false) {
    const { user_id: userId, calendar_id: calendarId, timezone } = connection;
    const changes = (await query(
      `SELECT id AS "logId", source_table AS table, source_id AS "rowId", calendar_event_id AS "eventId"
       FROM calendar_sync_log WHERE user_id = $1 AND action = 'deleted' AND status = 'pending' ORDER BY synced_at`,
      [userId]
    )).map((c) => ({ ...c, remove: true }));

    for (const [table, fields] of Object.entries(SOURCES)) {
      const seen = new Set();
      const rows = await query(
        `SELECT id, calendar_event_id, calendar_hash, ${fields} FROM ${table}
         WHERE user_id = $1 ORDER BY calendar_event_id IS NULL, created_at, id`, [userId]);
      for (const row of rows) {
        const key = duplicateKey(table, row);
        const event = seen.has(key) ? null : buildEvent(table, row, timezone);
        seen.add(key);
        const change = { table, rowId: row.id, eventId: row.calendar_event_id };
        if (event) {
          const hash = fingerprint(calendarId, event);
          if (force || !row.calendar_event_id || row.calendar_hash !== hash) changes.push({ ...change, event, hash });
        } else if (row.calendar_event_id) {
          changes.push({ ...change, remove: true });
        }
      }
    }
    return changes;
  }

  async run(userId, { force = false } = {}) {
    const result = { eventsCreated: 0, eventsUpdated: 0, eventsDeleted: 0, eventsFailed: 0 };
    const connection = await this.connection(userId);
    if (connection?.status !== 'active' || !google.isConfigured()) return result;

    let changes = await this.changes(connection, force);
    let failure = null;
    let done = 0;
    try {
      if (changes.length > 0) {
        const call = (action) => this.authorised(connection, action);
        const calendarId = await this.ensureCalendar(connection.calendar_id, connection.timezone, call);
        if (calendarId !== connection.calendar_id) {
          connection.calendar_id = calendarId;
          await pool.query('UPDATE calendar_connections SET calendar_id = $2 WHERE user_id = $1', [userId, calendarId]);
          changes = await this.changes(connection, true);
        }
        for (const change of changes) {
          try {
            const action = await this.apply(connection, change, call);
            result[{ created: 'eventsCreated', updated: 'eventsUpdated', deleted: 'eventsDeleted' }[action]]++;
          } catch (error) {
            if (!(error instanceof google.GoogleError)) throw error;
            await this.logFailure(userId, change, error);
            // Google is down or limiting us: stop here rather than fail every remaining event slowly.
            if (error.temporary) throw error;
            failure = error;
            result.eventsFailed++;
          }
          done++;
        }
      }
    } catch (error) {
      if (error instanceof ReconnectError) {
        logger.warn('Google Calendar needs reconnecting', { userId, reason: error.message });
        // Compare the token so a disconnect or reconnect made meanwhile wins.
        await pool.query(
          `UPDATE calendar_connections SET status = 'expired', needs_retry = FALSE
           WHERE user_id = $1 AND status = 'active' AND refresh_token_encrypted = $2`,
          [userId, connection.refresh_token_encrypted]
        );
        result.eventsFailed += changes.length - done;
        return result;
      }
      if (!(error instanceof google.GoogleError)) throw error;
      failure = error;
      result.eventsFailed += changes.length - done;
      logger.warn('Calendar sync stopped', { userId, status: error.status, reason: error.message });
    }

    await pool.query(
      `UPDATE calendar_connections SET last_error = $2, needs_retry = $3, last_synced_at = CASE WHEN $2::text IS NULL THEN NOW() ELSE last_synced_at END
       WHERE user_id = $1 AND status = 'active'`,
      [userId, failure && (failure.temporary ? UNREACHABLE : REJECTED), Boolean(failure?.temporary)]
    );
    return result;
  }

  /** Make one event match its row; returns what was done. */
  async apply(connection, change, call) {
    const { user_id: userId, calendar_id: calendarId } = connection;
    const { table, rowId } = change;

    if (change.remove) {
      await call((token) => google.deleteEvent(token, calendarId, change.eventId)).catch((error) => {
        if (!gone(error)) throw error;
      });
      if (change.logId) {
        await pool.query(`UPDATE calendar_sync_log SET status = 'success', error_message = NULL, synced_at = NOW() WHERE id = $1`, [change.logId]);
      } else {
        await pool.query(`UPDATE ${table} SET calendar_event_id = NULL, calendar_hash = NULL WHERE id = $1`, [rowId]);
        await this.log(userId, { ...change, action: 'deleted' });
      }
      return 'deleted';
    }

    const id = change.eventId || eventId(rowId);
    const update = () => call((token) => google.updateEvent(token, calendarId, id, change.event));
    const insert = () => call((token) => google.insertEvent(token, calendarId, id, change.event));
    let action = change.eventId ? 'updated' : 'created';
    if (change.eventId) {
      await update().catch((error) => {
        if (!gone(error)) throw error;
        action = 'created';
        return insert();
      });
    } else {
      // Already there when an earlier run was cut off before it could record the event.
      await insert().catch((error) => {
        if (error.status !== 409) throw error;
        return update();
      });
    }

    const { rowCount } = await pool.query(
      `UPDATE ${table} SET calendar_event_id = $2, calendar_hash = $3 WHERE id = $1`, [rowId, id, change.hash]);
    await this.log(userId, { ...change, eventId: id, action });
    if (rowCount === 0) {
      // The student deleted the entry while its event was being written.
      const logId = await this.log(userId, { ...change, eventId: id, action: 'deleted', status: 'pending' });
      return this.apply(connection, { ...change, eventId: id, remove: true, logId }, call);
    }
    return action;
  }

  async log(userId, { table, rowId, eventId: id, action, status = 'success', error = null }) {
    const [row] = await query(
      `INSERT INTO calendar_sync_log (user_id, source_table, source_id, action, calendar_event_id, status, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [userId, table, rowId, action, id, status, error]
    );
    return row.id;
  }

  async logFailure(userId, change, { message }) {
    const error = message.slice(0, 1000);
    if (change.logId) {
      // Stays pending, so the next run tries again.
      await pool.query('UPDATE calendar_sync_log SET error_message = $2, synced_at = NOW() WHERE id = $1', [change.logId, error]);
      return;
    }
    const action = change.remove ? 'deleted' : change.eventId ? 'updated' : 'created';
    await this.log(userId, { ...change, action, status: 'failed', error });
  }

  // ---------- Google access ----------

  /** The app's calendar: the known one if it still exists, otherwise a new one. */
  async ensureCalendar(calendarId, timeZone, call) {
    if (calendarId) {
      try {
        await call((token) => google.getCalendar(token, calendarId));
        return calendarId;
      } catch (error) {
        // "forbidden": it belongs to a different Google account than the one now connected.
        if (!gone(error) && error.reason !== 'forbidden') throw error;
      }
    }
    const { id } = await call((token) => google.createCalendar(token, {
      summary: CALENDAR_NAME, description: 'Classes, exams and deadlines from CampusIQ', timeZone,
    }));
    return id;
  }

  async withRetry(action) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await action();
      } catch (error) {
        if (!error.temporary || attempt === MAX_ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** (attempt - 1)));
      }
    }
  }

  /** Call Google with a valid access token, renewing it when it has expired. */
  async authorised(connection, action) {
    try {
      const stale = !connection.token_expiry || new Date(connection.token_expiry) - Date.now() < REFRESH_MARGIN_MS;
      const token = stale ? await this.renew(connection) : this.decrypt(connection.access_token_encrypted);
      try {
        return await this.withRetry(() => action(token));
      } catch (error) {
        if (error.status !== 401) throw error;
        const renewed = await this.renew(connection);
        return await this.withRetry(() => action(renewed));
      }
    } catch (error) {
      if (error.status === 401 || ['invalid_grant', 'insufficientPermissions'].includes(error.reason)) {
        throw new ReconnectError(error.message);
      }
      throw error;
    }
  }

  async renew(connection) {
    const refreshToken = this.decrypt(connection.refresh_token_encrypted);
    const tokens = await this.withRetry(() => google.refresh(refreshToken));
    connection.access_token_encrypted = cipher.encrypt(tokens.access_token);
    connection.token_expiry = this.expiry(tokens);
    await pool.query(
      `UPDATE calendar_connections SET access_token_encrypted = $2, token_expiry = $3
       WHERE user_id = $1 AND refresh_token_encrypted = $4`,
      [connection.user_id, connection.access_token_encrypted, connection.token_expiry, connection.refresh_token_encrypted]
    );
    return tokens.access_token;
  }

  decrypt(stored) {
    try {
      return cipher.decrypt(stored);
    } catch {
      throw new ReconnectError('Stored tokens cannot be read; ENCRYPTION_KEY may have changed');
    }
  }

  expiry(tokens) {
    return new Date(Date.now() + (Number(tokens.expires_in) || 0) * 1000);
  }
}

module.exports = new CalendarSyncService();
