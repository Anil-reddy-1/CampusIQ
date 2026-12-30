/**
 * HTTP request/response logging, with timing.
 *   --> GET /api/users
 *   <-- GET /api/users 200 12ms
 *
 * Bodies, query strings and credentials are never logged: they hold sign-in
 * tokens, one-time OAuth codes and students' personal data.
 */

const logger = require('../utils/logger');

const LOGGED_REQ_HEADERS = ['host', 'user-agent', 'content-type', 'content-length', 'origin', 'x-forwarded-for', 'x-request-id'];

const pickHeaders = (headers) =>
  Object.fromEntries(LOGGED_REQ_HEADERS.filter((key) => headers[key]).map((key) => [key, headers[key]]));

function levelForStatus(status) {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

/** Mount before the routes. */
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  // Correlates the request and response lines.
  const reqId = Math.random().toString(36).substring(2, 8);
  req.reqId = reqId;
  const url = (req.originalUrl || req.url).split('?')[0];

  logger.info(`--> ${req.method} ${url}`, {
    reqId,
    method: req.method,
    url,
    ip: req.ip || req.socket?.remoteAddress,
    headers: pickHeaders(req.headers),
  });

  const originalEnd = res.end;
  res.end = function (chunk, encoding) {
    // Restore the original so this runs once.
    res.end = originalEnd;
    res.end(chunk, encoding);

    const durationMs = Number((process.hrtime.bigint() - start) / 1_000_000n);
    const status = res.statusCode;
    logger[levelForStatus(status)](`<-- ${req.method} ${url} ${status} ${durationMs}ms`, {
      reqId,
      method: req.method,
      url,
      status,
      durationMs,
      contentLength: res.getHeader('content-length') || '-',
      ...(req.user?.uid && { userId: req.user.uid }),
    });
  };

  next();
}

module.exports = { requestLogger };
