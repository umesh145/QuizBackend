import express from 'express';
import { Quiz, Question, Attempt } from '../models/index.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../middleware/validation.middleware.js';

const router = express.Router();

/**
 * Shuffle array using Fisher-Yates algorithm
 */
const shuffleArray = (array) => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

/**
 * @route   POST /api/attempts/start/:quizId
 * @desc    Start a new quiz attempt
 * @access  Private
 */
router.post('/start/:quizId', authenticate, asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  
  // Get quiz
  const quiz = await Quiz.findOne({
    _id: quizId,
    isEnabled: true,
    isDeleted: false
  });
  
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found or not available'
    });
  }
  
  // Check quiz timing
  const now = new Date();
  if (quiz.startTime && now < quiz.startTime) {
    return res.status(400).json({
      success: false,
      message: 'Quiz has not started yet'
    });
  }
  
  if (quiz.endTime && now > quiz.endTime) {
    return res.status(400).json({
      success: false,
      message: 'Quiz has ended'
    });
  }
  
  // Check for existing in-progress attempt
  const existingAttempt = await Attempt.findOne({
    user: req.user._id,
    quiz: quizId,
    status: 'in-progress'
  });
  
  if (existingAttempt) {
    // Resume existing attempt
    const questions = await Question.find({
      _id: { $in: existingAttempt.questionOrder },
      isDeleted: false
    }).select('-options.isCorrect');
    
    // Sort questions by saved order
    const orderedQuestions = existingAttempt.questionOrder.map(id =>
      questions.find(q => q._id.toString() === id.toString())
    ).filter(Boolean);
    
    // Calculate remaining time
    const elapsedMs = Date.now() - existingAttempt.startTime.getTime();
    const remainingSeconds = Math.max(0, (quiz.duration * 60) - Math.floor(elapsedMs / 1000));
    
    return res.json({
      success: true,
      message: 'Resuming existing attempt',
      data: {
        attempt: existingAttempt,
        quiz,
        questions: orderedQuestions,
        remainingSeconds,
        isResume: true
      }
    });
  }
  
  // Check max attempts
  const completedAttempts = await Attempt.countDocuments({
    user: req.user._id,
    quiz: quizId,
    status: { $in: ['completed', 'timed-out'] }
  });
  
  if (completedAttempts >= quiz.maxAttempts) {
    return res.status(400).json({
      success: false,
      message: 'Maximum attempts reached for this quiz'
    });
  }
  
  // Get questions
  let questions = await Question.find({
    quiz: quizId,
    isDeleted: false
  }).sort({ order: 1 });
  
  if (questions.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Quiz has no questions'
    });
  }
  
  // Shuffle questions if enabled
  if (quiz.shuffleQuestions) {
    questions = shuffleArray(questions);
  }
  
  // Shuffle options if enabled
  if (quiz.shuffleOptions) {
    questions = questions.map(q => ({
      ...q.toObject(),
      options: shuffleArray(q.options)
    }));
  }
  
  // Create attempt
  const attempt = await Attempt.create({
    user: req.user._id,
    quiz: quizId,
    questionOrder: questions.map(q => q._id),
    startTime: now,
    totalMarks: quiz.totalMarks
  });
  
  // Remove correct answer indicators for response
  const questionsForUser = questions.map(q => ({
    _id: q._id,
    questionText: q.questionText,
    questionType: q.questionType,
    options: q.options.map(opt => ({
      _id: opt._id,
      text: opt.text
    })),
    marks: q.marks,
    difficulty: q.difficulty
  }));
  
  res.status(201).json({
    success: true,
    message: 'Quiz started',
    data: {
      attempt,
      quiz,
      questions: questionsForUser,
      remainingSeconds: quiz.duration * 60,
      isResume: false
    }
  });
}));

/**
 * @route   POST /api/attempts/:attemptId/answer
 * @desc    Save/update an answer during quiz
 * @access  Private
 */
router.post('/:attemptId/answer', authenticate, asyncHandler(async (req, res) => {
  const { attemptId } = req.params;
  const { questionId, selectedOptions, timeTaken } = req.body;
  
  const attempt = await Attempt.findOne({
    _id: attemptId,
    user: req.user._id,
    status: 'in-progress'
  });
  
  if (!attempt) {
    return res.status(404).json({
      success: false,
      message: 'Active attempt not found'
    });
  }
  
  // Check if time has expired
  const quiz = await Quiz.findById(attempt.quiz);
  const elapsedMs = Date.now() - attempt.startTime.getTime();
  const durationMs = quiz.duration * 60 * 1000;
  
  if (elapsedMs > durationMs + 5000) { // 5 second grace period
    return res.status(400).json({
      success: false,
      message: 'Quiz time has expired'
    });
  }
  
  // Update or add answer
  const existingAnswerIndex = attempt.answers.findIndex(
    a => a.question.toString() === questionId
  );
  
  const answerData = {
    question: questionId,
    selectedOptions: selectedOptions || [],
    timeTaken: timeTaken || 0
  };
  
  if (existingAnswerIndex >= 0) {
    attempt.answers[existingAnswerIndex] = answerData;
  } else {
    attempt.answers.push(answerData);
  }
  
  await attempt.save();
  
  res.json({
    success: true,
    message: 'Answer saved',
    data: {
      answeredCount: attempt.answers.length
    }
  });
}));

/**
 * @route   POST /api/attempts/:attemptId/submit
 * @desc    Submit quiz attempt
 * @access  Private
 */
router.post('/:attemptId/submit', authenticate, asyncHandler(async (req, res) => {
  const { attemptId } = req.params;
  const { autoSubmitted, tabSwitchCount } = req.body;
  
  const attempt = await Attempt.findOne({
    _id: attemptId,
    user: req.user._id,
    status: 'in-progress'
  });
  
  if (!attempt) {
    return res.status(404).json({
      success: false,
      message: 'Active attempt not found'
    });
  }
  
  // Calculate results
  await attempt.calculateResults();
  
  // Update attempt status
  attempt.status = autoSubmitted ? 'timed-out' : 'completed';
  attempt.endTime = new Date();
  attempt.timeTaken = Math.floor((attempt.endTime - attempt.startTime) / 1000);
  attempt.autoSubmitted = autoSubmitted || false;
  attempt.tabSwitchCount = tabSwitchCount || 0;
  
  await attempt.save();
  
  // Update quiz stats
  const quiz = await Quiz.findById(attempt.quiz);
  const allAttempts = await Attempt.find({
    quiz: attempt.quiz,
    status: { $in: ['completed', 'timed-out'] }
  });
  
  quiz.attemptCount = allAttempts.length;
  quiz.averageScore = Math.round(
    allAttempts.reduce((acc, a) => acc + a.percentage, 0) / allAttempts.length
  );
  await quiz.save();
  
  // Update user stats
  req.user.quizzesTaken += 1;
  req.user.totalScore += attempt.score;
  await req.user.save();
  
  res.json({
    success: true,
    message: 'Quiz submitted successfully',
    data: {
      attempt,
      showResults: quiz.showResultsImmediately
    }
  });
}));

/**
 * @route   GET /api/attempts/:attemptId
 * @desc    Get attempt details (for results page)
 * @access  Private
 */
router.get('/:attemptId', authenticate, asyncHandler(async (req, res) => {
  const attempt = await Attempt.findOne({
    _id: req.params.attemptId,
    user: req.user._id
  }).populate('quiz', 'title category duration passingScore showCorrectAnswers');
  
  if (!attempt) {
    return res.status(404).json({
      success: false,
      message: 'Attempt not found'
    });
  }
  
  // Get questions with answers if quiz allows showing correct answers
  let questions = [];
  if (attempt.quiz.showCorrectAnswers && attempt.status !== 'in-progress') {
    questions = await Question.find({
      _id: { $in: attempt.questionOrder }
    });
    
    // Order questions as they appeared in the attempt
    questions = attempt.questionOrder.map(id =>
      questions.find(q => q._id.toString() === id.toString())
    ).filter(Boolean);
  }
  
  res.json({
    success: true,
    data: {
      attempt,
      questions
    }
  });
}));

/**
 * @route   POST /api/attempts/:attemptId/tab-switch
 * @desc    Record tab switch event
 * @access  Private
 */
router.post('/:attemptId/tab-switch', authenticate, asyncHandler(async (req, res) => {
  const attempt = await Attempt.findOne({
    _id: req.params.attemptId,
    user: req.user._id,
    status: 'in-progress'
  });
  
  if (attempt) {
    attempt.tabSwitchCount += 1;
    await attempt.save();
  }
  
  res.json({
    success: true,
    data: {
      tabSwitchCount: attempt?.tabSwitchCount || 0
    }
  });
}));

export default router;
