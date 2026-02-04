import express from 'express';
import { Quiz, Question, Attempt } from '../models/index.js';
import { authenticate, authorizeAdmin } from '../middleware/auth.middleware.js';
import { validate, asyncHandler } from '../middleware/validation.middleware.js';
import { quizValidator } from '../validators/index.js';

const router = express.Router();

/**
 * @route   GET /api/quizzes
 * @desc    Get all available quizzes for users
 * @access  Private
 */
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const { category, difficulty, status, search } = req.query;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 12;
  const skip = (page - 1) * limit;
  
  // Build query
  const query = {
    isEnabled: true,
    isDeleted: false
  };
  
  if (category) query.category = category;
  if (difficulty) query.difficulty = difficulty;
  if (search) {
    query.$or = [
      { title: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } }
    ];
  }
  
  const [quizzes, total] = await Promise.all([
    Quiz.find(query)
      .select('-__v')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Quiz.countDocuments(query)
  ]);
  
  // Get user's attempts for these quizzes
  const quizIds = quizzes.map(q => q._id);
  const userAttempts = await Attempt.find({
    user: req.user._id,
    quiz: { $in: quizIds }
  }).select('quiz status score percentage');
  
  // Map attempts to quizzes
  const quizzesWithAttempts = quizzes.map(quiz => {
    const attempts = userAttempts.filter(
      a => a.quiz.toString() === quiz._id.toString()
    );
    return {
      ...quiz.toObject(),
      userAttempts: attempts.length,
      canAttempt: attempts.filter(a => a.status === 'completed').length < quiz.maxAttempts,
      inProgress: attempts.some(a => a.status === 'in-progress'),
      bestScore: attempts.length > 0 
        ? Math.max(...attempts.filter(a => a.status === 'completed').map(a => a.percentage))
        : null
    };
  });
  
  // Filter by status if specified
  let filteredQuizzes = quizzesWithAttempts;
  const now = new Date();
  
  if (status === 'upcoming') {
    filteredQuizzes = quizzesWithAttempts.filter(q => q.startTime && new Date(q.startTime) > now);
  } else if (status === 'live') {
    filteredQuizzes = quizzesWithAttempts.filter(q => {
      if (!q.startTime && !q.endTime) return true;
      const start = q.startTime ? new Date(q.startTime) : new Date(0);
      const end = q.endTime ? new Date(q.endTime) : new Date('2099-12-31');
      return now >= start && now <= end;
    });
  } else if (status === 'ended') {
    filteredQuizzes = quizzesWithAttempts.filter(q => q.endTime && new Date(q.endTime) < now);
  }
  
  res.json({
    success: true,
    data: {
      quizzes: filteredQuizzes,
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
 * @route   GET /api/quizzes/categories
 * @desc    Get all quiz categories
 * @access  Private
 */
router.get('/categories', authenticate, asyncHandler(async (req, res) => {
  const categories = await Quiz.distinct('category', {
    isEnabled: true,
    isDeleted: false
  });
  
  res.json({
    success: true,
    data: { categories }
  });
}));

/**
 * @route   GET /api/quizzes/:id
 * @desc    Get quiz details
 * @access  Private
 */
router.get('/:id', authenticate, asyncHandler(async (req, res) => {
  const quiz = await Quiz.findOne({
    _id: req.params.id,
    isDeleted: false
  });
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  // Get user's attempts
  const attempts = await Attempt.find({
    user: req.user._id,
    quiz: quiz._id
  }).select('status score percentage startTime endTime');
  
  res.json({
    success: true,
    data: {
      quiz,
      userAttempts: attempts,
      canAttempt: attempts.filter(a => a.status === 'completed').length < quiz.maxAttempts
    }
  });
}));

// ==========================================
// ADMIN ROUTES
// ==========================================

/**
 * @route   POST /api/quizzes
 * @desc    Create a new quiz
 * @access  Admin
 */
router.post('/', authenticate, authorizeAdmin, quizValidator, validate, asyncHandler(async (req, res) => {
  const quiz = await Quiz.create({
    ...req.body,
    createdBy: req.user._id
  });
  
  res.status(201).json({
    success: true,
    message: 'Quiz created successfully',
    data: { quiz }
  });
}));

/**
 * @route   PUT /api/quizzes/:id
 * @desc    Update a quiz
 * @access  Admin
 */
router.put('/:id', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const quiz = await Quiz.findByIdAndUpdate(
    req.params.id,
    { ...req.body },
    { new: true, runValidators: true }
  );
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  res.json({
    success: true,
    message: 'Quiz updated successfully',
    data: { quiz }
  });
}));

/**
 * @route   DELETE /api/quizzes/:id
 * @desc    Soft delete a quiz
 * @access  Admin
 */
router.delete('/:id', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const quiz = await Quiz.findByIdAndUpdate(
    req.params.id,
    { isDeleted: true },
    { new: true }
  );
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  res.json({
    success: true,
    message: 'Quiz deleted successfully'
  });
}));

/**
 * @route   PUT /api/quizzes/:id/toggle
 * @desc    Enable/Disable a quiz
 * @access  Admin
 */
router.put('/:id/toggle', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  quiz.isEnabled = !quiz.isEnabled;
  await quiz.save();
  
  res.json({
    success: true,
    message: `Quiz ${quiz.isEnabled ? 'enabled' : 'disabled'} successfully`,
    data: { quiz }
  });
}));

/**
 * @route   GET /api/quizzes/:id/questions
 * @desc    Get all questions for a quiz (Admin view)
 * @access  Admin
 */
router.get('/:id/questions', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const questions = await Question.find({
    quiz: req.params.id,
    isDeleted: false
  }).sort({ order: 1 });
  
  res.json({
    success: true,
    data: { questions }
  });
}));

export default router;
