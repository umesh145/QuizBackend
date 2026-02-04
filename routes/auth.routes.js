import express from 'express';
import { User } from '../models/index.js';
import { 
  generateAccessToken, 
  generateRefreshToken,
  verifyRefreshToken,
  authenticate 
} from '../middleware/auth.middleware.js';
import { validate, asyncHandler } from '../middleware/validation.middleware.js';
import { registerValidator, loginValidator } from '../validators/index.js';

const router = express.Router();

/**
 * @route   POST /api/auth/register
 * @desc    Register a new user
 * @access  Public
 */
router.post('/register', registerValidator, validate, asyncHandler(async (req, res) => {
  const { email, password, firstName, lastName } = req.body;
  
  // Check if user already exists
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return res.status(400).json({
      success: false,
      message: 'Email already registered'
    });
  }
  
  // Create new user
  const user = await User.create({
    email,
    password,
    firstName,
    lastName
  });
  
  // Generate tokens
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);
  
  // Store refresh token
  user.refreshTokens.push({
    token: refreshToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });
  await user.save();
  
  res.status(201).json({
    success: true,
    message: 'Registration successful',
    data: {
      user,
      accessToken,
      refreshToken
    }
  });
}));

/**
 * @route   POST /api/auth/login
 * @desc    Login user
 * @access  Public
 */
router.post('/login', loginValidator, validate, asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  
  // Find user with password
  const user = await User.findOne({ email, isDeleted: false }).select('+password');
  
  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password'
    });
  }
  
  if (!user.isActive) {
    return res.status(401).json({
      success: false,
      message: 'Account is deactivated. Please contact support.'
    });
  }
  
  // Check password
  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password'
    });
  }
  
  // Generate tokens
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);
  
  // Store refresh token and update last login
  user.refreshTokens.push({
    token: refreshToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });
  user.lastLogin = new Date();
  
  // Clean up old refresh tokens
  user.refreshTokens = user.refreshTokens.filter(
    rt => rt.expiresAt > new Date()
  ).slice(-5); // Keep only last 5 valid tokens
  
  await user.save();
  
  res.json({
    success: true,
    message: 'Login successful',
    data: {
      user,
      accessToken,
      refreshToken
    }
  });
}));

/**
 * @route   POST /api/auth/refresh
 * @desc    Refresh access token
 * @access  Public
 */
router.post('/refresh', asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  
  if (!refreshToken) {
    return res.status(400).json({
      success: false,
      message: 'Refresh token is required'
    });
  }
  
  // Verify refresh token
  const decoded = verifyRefreshToken(refreshToken);
  if (!decoded) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired refresh token'
    });
  }
  
  // Find user and check if refresh token exists
  const user = await User.findById(decoded.userId);
  if (!user || !user.isActive || user.isDeleted) {
    return res.status(401).json({
      success: false,
      message: 'User not found or inactive'
    });
  }
  
  const tokenExists = user.refreshTokens.some(rt => rt.token === refreshToken);
  if (!tokenExists) {
    return res.status(401).json({
      success: false,
      message: 'Refresh token not found'
    });
  }
  
  // Generate new access token
  const newAccessToken = generateAccessToken(user._id);
  
  res.json({
    success: true,
    data: {
      accessToken: newAccessToken
    }
  });
}));

/**
 * @route   POST /api/auth/logout
 * @desc    Logout user (invalidate refresh token)
 * @access  Private
 */
router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  
  // Remove refresh token if provided
  if (refreshToken) {
    req.user.refreshTokens = req.user.refreshTokens.filter(
      rt => rt.token !== refreshToken
    );
    await req.user.save();
  }
  
  res.json({
    success: true,
    message: 'Logged out successfully'
  });
}));

/**
 * @route   GET /api/auth/me
 * @desc    Get current user profile
 * @access  Private
 */
router.get('/me', authenticate, asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      user: req.user
    }
  });
}));

/**
 * @route   PUT /api/auth/me
 * @desc    Update current user profile
 * @access  Private
 */
router.put('/me', authenticate, asyncHandler(async (req, res) => {
  const { firstName, lastName, avatar } = req.body;
  
  if (firstName) req.user.firstName = firstName;
  if (lastName) req.user.lastName = lastName;
  if (avatar !== undefined) req.user.avatar = avatar;
  
  await req.user.save();
  
  res.json({
    success: true,
    message: 'Profile updated successfully',
    data: {
      user: req.user
    }
  });
}));

/**
 * @route   PUT /api/auth/change-password
 * @desc    Change user password
 * @access  Private
 */
router.put('/change-password', authenticate, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  
  if (!currentPassword || !newPassword) {
    return res.status(400).json({
      success: false,
      message: 'Current and new passwords are required'
    });
  }
  
  if (newPassword.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'New password must be at least 6 characters'
    });
  }
  
  // Get user with password
  const user = await User.findById(req.user._id).select('+password');
  
  // Verify current password
  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    return res.status(401).json({
      success: false,
      message: 'Current password is incorrect'
    });
  }
  
  // Update password
  user.password = newPassword;
  user.refreshTokens = []; // Invalidate all refresh tokens
  await user.save();
  
  // Generate new tokens
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);
  
  user.refreshTokens.push({
    token: refreshToken,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });
  await user.save();
  
  res.json({
    success: true,
    message: 'Password changed successfully',
    data: {
      accessToken,
      refreshToken
    }
  });
}));

export default router;
