import express from 'express';
import { User, Attempt } from '../models/index.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../middleware/validation.middleware.js';

const router = express.Router();

/**
 * @route   GET /api/users/profile
 * @desc    Get current user profile with stats
 * @access  Private
 */
router.get('/profile', authenticate, asyncHandler(async (req, res) => {
  // Get user stats
  const attempts = await Attempt.find({ 
    user: req.user._id,
    status: 'completed'
  }).populate('quiz', 'title category');
  
  const stats = {
    quizzesTaken: attempts.length,
    averageScore: attempts.length > 0 
      ? Math.round(attempts.reduce((acc, a) => acc + a.percentage, 0) / attempts.length)
      : 0,
    passedQuizzes: attempts.filter(a => a.isPassed).length,
    totalTimeTaken: attempts.reduce((acc, a) => acc + a.timeTaken, 0)
  };
  
  res.json({
    success: true,
    data: {
      user: req.user,
      stats
    }
  });
}));

/**
 * @route   GET /api/users/history
 * @desc    Get user quiz history
 * @access  Private
 */
router.get('/history', authenticate, asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;
  
  const [attempts, total] = await Promise.all([
    Attempt.find({ 
      user: req.user._id,
      status: { $in: ['completed', 'timed-out'] }
    })
      .populate('quiz', 'title category difficulty duration passingScore')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Attempt.countDocuments({ 
      user: req.user._id,
      status: { $in: ['completed', 'timed-out'] }
    })
  ]);
  
  res.json({
    success: true,
    data: {
      attempts,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    }
  });
}));

/**
 * @route   GET /api/users/dashboard
 * @desc    Get user dashboard data
 * @access  Private
 */
router.get('/dashboard', authenticate, asyncHandler(async (req, res) => {
  const [recentAttempts, inProgressAttempts] = await Promise.all([
    Attempt.find({ 
      user: req.user._id,
      status: 'completed'
    })
      .populate('quiz', 'title category')
      .sort({ createdAt: -1 })
      .limit(5),
    Attempt.find({
      user: req.user._id,
      status: 'in-progress'
    })
      .populate('quiz', 'title duration')
  ]);
  
  // Calculate streak (consecutive days with completed quizzes)
  const completedAttempts = await Attempt.find({
    user: req.user._id,
    status: 'completed'
  }).sort({ createdAt: -1 });
  
  let streak = 0;
  let currentDate = new Date();
  currentDate.setHours(0, 0, 0, 0);
  
  for (const attempt of completedAttempts) {
    const attemptDate = new Date(attempt.createdAt);
    attemptDate.setHours(0, 0, 0, 0);
    
    const diffDays = Math.floor((currentDate - attemptDate) / (1000 * 60 * 60 * 24));
    
    if (diffDays === streak) {
      streak++;
    } else if (diffDays > streak) {
      break;
    }
  }
  
  res.json({
    success: true,
    data: {
      recentAttempts,
      inProgressAttempts,
      streak
    }
  });
}));

export default router;
