import express from 'express';
import { User, Quiz, Question, Attempt } from '../models/index.js';
import { authenticate, authorizeAdmin } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../middleware/validation.middleware.js';
import { Parser } from 'json2csv';

const router = express.Router();

// All routes require admin authentication
router.use(authenticate, authorizeAdmin);

/**
 * @route   GET /api/admin/dashboard
 * @desc    Get admin dashboard statistics
 * @access  Admin
 */
router.get('/dashboard', asyncHandler(async (req, res) => {
  const [
    totalUsers,
    totalQuizzes,
    totalQuestions,
    totalAttempts,
    activeQuizzes,
    recentUsers,
    recentAttempts
  ] = await Promise.all([
    User.countDocuments({ isDeleted: false, role: 'user' }),
    Quiz.countDocuments({ isDeleted: false }),
    Question.countDocuments({ isDeleted: false }),
    Attempt.countDocuments({ status: { $in: ['completed', 'timed-out'] } }),
    Quiz.countDocuments({ isEnabled: true, isDeleted: false }),
    User.find({ isDeleted: false, role: 'user' })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('firstName lastName email createdAt'),
    Attempt.find({ status: { $in: ['completed', 'timed-out'] } })
      .populate('user', 'firstName lastName email')
      .populate('quiz', 'title')
      .sort({ createdAt: -1 })
      .limit(10)
  ]);
  
  // Get attempts per day for last 7 days
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  
  const attemptsPerDay = await Attempt.aggregate([
    {
      $match: {
        createdAt: { $gte: sevenDaysAgo },
        status: { $in: ['completed', 'timed-out'] }
      }
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        count: { $sum: 1 },
        avgScore: { $avg: '$percentage' }
      }
    },
    { $sort: { _id: 1 } }
  ]);
  
  // Get quiz performance
  const quizPerformance = await Quiz.find({ isDeleted: false })
    .select('title attemptCount averageScore')
    .sort({ attemptCount: -1 })
    .limit(5);
  
  // Get pass/fail ratio
  const passFailStats = await Attempt.aggregate([
    { $match: { status: { $in: ['completed', 'timed-out'] } } },
    {
      $group: {
        _id: '$isPassed',
        count: { $sum: 1 }
      }
    }
  ]);
  
  const passed = passFailStats.find(s => s._id === true)?.count || 0;
  const failed = passFailStats.find(s => s._id === false)?.count || 0;
  
  res.json({
    success: true,
    data: {
      stats: {
        totalUsers,
        totalQuizzes,
        totalQuestions,
        totalAttempts,
        activeQuizzes,
        passRate: totalAttempts > 0 ? Math.round((passed / totalAttempts) * 100) : 0
      },
      recentUsers,
      recentAttempts,
      attemptsPerDay,
      quizPerformance,
      passFailStats: { passed, failed }
    }
  });
}));

/**
 * @route   GET /api/admin/users
 * @desc    Get all users with pagination
 * @access  Admin
 */
router.get('/users', asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const skip = (page - 1) * limit;
  const search = req.query.search || '';
  const role = req.query.role;
  const status = req.query.status;
  
  const query = { isDeleted: false };
  
  if (search) {
    query.$or = [
      { firstName: { $regex: search, $options: 'i' } },
      { lastName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } }
    ];
  }
  
  if (role) query.role = role;
  if (status === 'active') query.isActive = true;
  if (status === 'inactive') query.isActive = false;
  
  const [users, total] = await Promise.all([
    User.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(query)
  ]);
  
  // Get attempt counts for each user
  const userIds = users.map(u => u._id);
  const attemptCounts = await Attempt.aggregate([
    { $match: { user: { $in: userIds }, status: { $in: ['completed', 'timed-out'] } } },
    { $group: { _id: '$user', count: { $sum: 1 } } }
  ]);
  
  const usersWithStats = users.map(user => ({
    ...user.toObject(),
    attemptCount: attemptCounts.find(a => a._id.toString() === user._id.toString())?.count || 0
  }));
  
  res.json({
    success: true,
    data: {
      users: usersWithStats,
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
 * @route   GET /api/admin/users/:id
 * @desc    Get user details with attempts
 * @access  Admin
 */
router.get('/users/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  
  if (!user || user.isDeleted) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }
  
  const attempts = await Attempt.find({
    user: user._id,
    status: { $in: ['completed', 'timed-out'] }
  })
    .populate('quiz', 'title category')
    .sort({ createdAt: -1 });
  
  res.json({
    success: true,
    data: {
      user,
      attempts
    }
  });
}));

/**
 * @route   PUT /api/admin/users/:id/toggle-status
 * @desc    Activate/Deactivate user
 * @access  Admin
 */
router.put('/users/:id/toggle-status', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  
  if (!user || user.isDeleted) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }
  
  if (user._id.toString() === req.user._id.toString()) {
    return res.status(400).json({
      success: false,
      message: 'Cannot modify your own status'
    });
  }
  
  user.isActive = !user.isActive;
  await user.save();
  
  res.json({
    success: true,
    message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
    data: { user }
  });
}));

/**
 * @route   DELETE /api/admin/users/:id
 * @desc    Soft delete user
 * @access  Admin
 */
router.delete('/users/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  
  if (!user || user.isDeleted) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }
  
  if (user._id.toString() === req.user._id.toString()) {
    return res.status(400).json({
      success: false,
      message: 'Cannot delete your own account'
    });
  }
  
  user.isDeleted = true;
  user.isActive = false;
  await user.save();
  
  res.json({
    success: true,
    message: 'User deleted successfully'
  });
}));

/**
 * @route   GET /api/admin/quizzes
 * @desc    Get all quizzes for admin
 * @access  Admin
 */
router.get('/quizzes', asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const skip = (page - 1) * limit;
  const search = req.query.search || '';
  const status = req.query.status;
  
  const query = { isDeleted: false };
  
  if (search) {
    query.$or = [
      { title: { $regex: search, $options: 'i' } },
      { category: { $regex: search, $options: 'i' } }
    ];
  }
  
  if (status === 'enabled') query.isEnabled = true;
  if (status === 'disabled') query.isEnabled = false;
  
  const [quizzes, total] = await Promise.all([
    Quiz.find(query)
      .populate('createdBy', 'firstName lastName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Quiz.countDocuments(query)
  ]);
  
  res.json({
    success: true,
    data: {
      quizzes,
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
 * @route   GET /api/admin/quizzes/:id
 * @desc    Get a single quiz for admin editing
 * @access  Admin
 */
router.get('/quizzes/:id', asyncHandler(async (req, res) => {
  const quiz = await Quiz.findOne({
    _id: req.params.id,
    isDeleted: false
  }).populate('createdBy', 'firstName lastName');
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  res.json({
    success: true,
    data: { quiz }
  });
}));

/**
 * @route   GET /api/admin/quizzes/:id/attempts
 * @desc    Get all attempts for a quiz
 * @access  Admin
 */
router.get('/quizzes/:id/attempts', asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const skip = (page - 1) * limit;
  
  const [attempts, total] = await Promise.all([
    Attempt.find({
      quiz: req.params.id,
      status: { $in: ['completed', 'timed-out'] }
    })
      .populate('user', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Attempt.countDocuments({
      quiz: req.params.id,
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
 * @route   GET /api/admin/quizzes/:id/export
 * @desc    Export quiz results as CSV
 * @access  Admin
 */
router.get('/quizzes/:id/export', asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  const attempts = await Attempt.find({
    quiz: req.params.id,
    status: { $in: ['completed', 'timed-out'] }
  }).populate('user', 'firstName lastName email');
  
  const data = attempts.map(attempt => ({
    'User Name': `${attempt.user.firstName} ${attempt.user.lastName}`,
    'Email': attempt.user.email,
    'Score': attempt.score,
    'Total Marks': attempt.totalMarks,
    'Percentage': `${attempt.percentage}%`,
    'Status': attempt.isPassed ? 'Passed' : 'Failed',
    'Time Taken (seconds)': attempt.timeTaken,
    'Submitted At': attempt.endTime?.toISOString() || '',
    'Auto Submitted': attempt.autoSubmitted ? 'Yes' : 'No',
    'Tab Switches': attempt.tabSwitchCount
  }));
  
  const parser = new Parser();
  const csv = parser.parse(data);
  
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${quiz.title}-results.csv"`);
  res.send(csv);
}));

/**
 * @route   GET /api/admin/analytics
 * @desc    Get detailed analytics
 * @access  Admin
 */
router.get('/analytics', asyncHandler(async (req, res) => {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  
  // User registration trend
  const userTrend = await User.aggregate([
    { $match: { createdAt: { $gte: thirtyDaysAgo }, isDeleted: false } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);
  
  // Quiz attempt trend
  const attemptTrend = await Attempt.aggregate([
    {
      $match: {
        createdAt: { $gte: thirtyDaysAgo },
        status: { $in: ['completed', 'timed-out'] }
      }
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        count: { $sum: 1 },
        avgScore: { $avg: '$percentage' }
      }
    },
    { $sort: { _id: 1 } }
  ]);
  
  // Category performance
  const categoryPerformance = await Attempt.aggregate([
    { $match: { status: { $in: ['completed', 'timed-out'] } } },
    {
      $lookup: {
        from: 'quizzes',
        localField: 'quiz',
        foreignField: '_id',
        as: 'quizData'
      }
    },
    { $unwind: '$quizData' },
    {
      $group: {
        _id: '$quizData.category',
        attempts: { $sum: 1 },
        avgScore: { $avg: '$percentage' }
      }
    },
    { $sort: { attempts: -1 } }
  ]);
  
  // Difficulty distribution
  const difficultyStats = await Question.aggregate([
    { $match: { isDeleted: false } },
    { $group: { _id: '$difficulty', count: { $sum: 1 } } }
  ]);
  
  res.json({
    success: true,
    data: {
      userTrend,
      attemptTrend,
      categoryPerformance,
      difficultyStats
    }
  });
}));

export default router;
