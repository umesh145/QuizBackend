import express from 'express';
import { Question, Quiz } from '../models/index.js';
import { authenticate, authorizeAdmin } from '../middleware/auth.middleware.js';
import { validate, asyncHandler } from '../middleware/validation.middleware.js';
import { questionValidator } from '../validators/index.js';

const router = express.Router();

/**
 * @route   POST /api/questions
 * @desc    Create a new question
 * @access  Admin
 */
router.post('/', authenticate, authorizeAdmin, questionValidator, validate, asyncHandler(async (req, res) => {
  const { quiz: quizId } = req.body;
  
  // Verify quiz exists
  const quiz = await Quiz.findById(quizId);
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  // Get current question count for order
  const questionCount = await Question.countDocuments({ quiz: quizId, isDeleted: false });
  
  const question = await Question.create({
    ...req.body,
    order: questionCount
  });
  
  // Update quiz stats
  await Quiz.findByIdAndUpdate(quizId, {
    $inc: { 
      questionsCount: 1,
      totalMarks: question.marks
    }
  });
  
  res.status(201).json({
    success: true,
    message: 'Question created successfully',
    data: { question }
  });
}));

/**
 * @route   POST /api/questions/bulk
 * @desc    Create multiple questions at once
 * @access  Admin
 */
router.post('/bulk', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const { quizId, questions } = req.body;
  
  // Verify quiz exists
  const quiz = await Quiz.findById(quizId);
  if (!quiz) {
    return res.status(404).json({
      success: false,
      message: 'Quiz not found'
    });
  }
  
  // Get current question count
  let currentOrder = await Question.countDocuments({ quiz: quizId, isDeleted: false });
  
  // Prepare questions
  const questionsToInsert = questions.map((q, index) => ({
    ...q,
    quiz: quizId,
    order: currentOrder + index
  }));
  
  const createdQuestions = await Question.insertMany(questionsToInsert);
  
  // Update quiz stats
  const totalNewMarks = createdQuestions.reduce((acc, q) => acc + q.marks, 0);
  await Quiz.findByIdAndUpdate(quizId, {
    $inc: {
      questionsCount: createdQuestions.length,
      totalMarks: totalNewMarks
    }
  });
  
  res.status(201).json({
    success: true,
    message: `${createdQuestions.length} questions created successfully`,
    data: { questions: createdQuestions }
  });
}));

/**
 * @route   GET /api/questions/quiz/:quizId
 * @desc    Get all questions for a quiz
 * @access  Admin
 */
router.get('/quiz/:quizId', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const questions = await Question.find({
    quiz: req.params.quizId,
    isDeleted: false
  }).sort({ order: 1 });
  
  res.json({
    success: true,
    data: questions
  });
}));

/**
 * @route   GET /api/questions/:id
 * @desc    Get a question by ID
 * @access  Admin
 */
router.get('/:id', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const question = await Question.findById(req.params.id).populate('quiz', 'title');
  
  if (!question || question.isDeleted) {
    return res.status(404).json({
      success: false,
      message: 'Question not found'
    });
  }
  
  res.json({
    success: true,
    data: { question }
  });
}));

/**
 * @route   PUT /api/questions/:id
 * @desc    Update a question
 * @access  Admin
 */
router.put('/:id', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const question = await Question.findById(req.params.id);
  
  if (!question || question.isDeleted) {
    return res.status(404).json({
      success: false,
      message: 'Question not found'
    });
  }
  
  const oldMarks = question.marks;
  
  // Update question
  Object.assign(question, req.body);
  await question.save();
  
  // Update quiz total marks if marks changed
  if (oldMarks !== question.marks) {
    await Quiz.findByIdAndUpdate(question.quiz, {
      $inc: { totalMarks: question.marks - oldMarks }
    });
  }
  
  res.json({
    success: true,
    message: 'Question updated successfully',
    data: { question }
  });
}));

/**
 * @route   DELETE /api/questions/:id
 * @desc    Soft delete a question
 * @access  Admin
 */
router.delete('/:id', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const question = await Question.findById(req.params.id);
  
  if (!question || question.isDeleted) {
    return res.status(404).json({
      success: false,
      message: 'Question not found'
    });
  }
  
  question.isDeleted = true;
  await question.save();
  
  // Update quiz stats
  await Quiz.findByIdAndUpdate(question.quiz, {
    $inc: {
      questionsCount: -1,
      totalMarks: -question.marks
    }
  });
  
  res.json({
    success: true,
    message: 'Question deleted successfully'
  });
}));

/**
 * @route   PUT /api/questions/reorder
 * @desc    Reorder questions
 * @access  Admin
 */
router.put('/reorder', authenticate, authorizeAdmin, asyncHandler(async (req, res) => {
  const { quizId, questionIds } = req.body;
  
  // Update order for each question
  const updates = questionIds.map((id, index) => ({
    updateOne: {
      filter: { _id: id, quiz: quizId },
      update: { order: index }
    }
  }));
  
  await Question.bulkWrite(updates);
  
  res.json({
    success: true,
    message: 'Questions reordered successfully'
  });
}));

export default router;
