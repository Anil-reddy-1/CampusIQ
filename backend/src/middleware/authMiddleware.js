const pool = require('../config/db');
const { authenticate, requireEmailVerified, requireRole } = require('./auth');
const { ForbiddenError, UnauthorizedError } = require('../utils/error');

/**
 * Load the Postgres profile for the verified token. The database, not the
 * token, decides the role and whether the account is suspended.
 */
async function loadProfile(req, res, next) {
  try {
    const { rows } = await pool.query(
      'SELECT id, role, is_active FROM users WHERE firebase_uid = $1',
      [req.user.uid]
    );
    if (rows.length === 0) {
      throw new UnauthorizedError('Account is not set up yet. Please sign in again.', 'PROFILE_NOT_FOUND');
    }
    if (!rows[0].is_active) {
      throw new ForbiddenError('Account is suspended.', 'ACCOUNT_SUSPENDED');
    }
    req.user.id = rows[0].id;
    req.user.role = rows[0].role;
    next();
  } catch (error) {
    next(error);
  }
}

/** Guard for all student-content routes. Admins are deliberately excluded. */
const requireStudent = [authenticate, requireEmailVerified, loadProfile, requireRole('student')];

module.exports = { loadProfile, requireStudent };
