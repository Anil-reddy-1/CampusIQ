const express = require('express');
const userController = require('../controller/userController');
const { authenticate, requireRole, requireSelfOrAdmin } = require('../middleware/auth');
const { loadProfile } = require('../middleware/authMiddleware');
const { validateCreateUser, validateUpdateUser, validateQueryUser } = require('../middleware/userValidation');

const router = express.Router();

/**
 * User API Routes
 * Base path: /api/users
 */

// Get current authenticated user profile
router.get('/me', authenticate, userController.getMe);

// Idempotent sync of authenticated Firebase user into Postgres database
router.post('/sync', authenticate, userController.syncUser);

// Get paginated list of users (Admin access only)
router.get('/', authenticate, loadProfile, requireRole('admin'), validateQueryUser, userController.getAllUsers);

// Get user by ID (Self or Admin access)
router.get('/:id', authenticate, loadProfile, requireSelfOrAdmin('id'), userController.getUser);

// Create user (Admin only)
router.post('/', authenticate, loadProfile, requireRole('admin'), validateCreateUser, userController.createUser);

// Update user profile by ID (Self or Admin access)
router.put('/:id', authenticate, loadProfile, requireSelfOrAdmin('id'), validateUpdateUser, userController.updateUser);

// Delete user by ID (Admin only)
router.delete('/:id', authenticate, loadProfile, requireRole('admin'), userController.deleteUser);

module.exports = router;