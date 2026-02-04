import { body } from 'express-validator';

export const registerValidator = [
  body('email')
    .isEmail()
    .withMessage('Please enter a valid email')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters'),
  body('firstName')
    .trim()
    .notEmpty()
    .withMessage('First name is required')
    .isLength({ max: 50 })
    .withMessage('First name cannot exceed 50 characters'),
  body('lastName')
    .trim()
    .notEmpty()
    .withMessage('Last name is required')
    .isLength({ max: 50 })
    .withMessage('Last name cannot exceed 50 characters')
];

export const loginValidator = [
  body('email')
    .isEmail()
    .withMessage('Please enter a valid email')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

export const quizValidator = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Quiz title is required')
    .isLength({ max: 200 })
    .withMessage('Title cannot exceed 200 characters'),
  body('duration')
    .isInt({ min: 1, max: 300 })
    .withMessage('Duration must be between 1 and 300 minutes'),
  body('maxAttempts')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Max attempts must be between 1 and 100'),
  body('passingScore')
    .optional()
    .isInt({ min: 0, max: 100 })
    .withMessage('Passing score must be between 0 and 100')
];

export const questionValidator = [
  body('questionText')
    .trim()
    .notEmpty()
    .withMessage('Question text is required'),
  body('questionType')
    .isIn(['single', 'multiple'])
    .withMessage('Question type must be single or multiple'),
  body('options')
    .isArray({ min: 2, max: 6 })
    .withMessage('Question must have between 2 and 6 options'),
  body('options.*.text')
    .trim()
    .notEmpty()
    .withMessage('Option text is required'),
  body('options.*.isCorrect')
    .isBoolean()
    .withMessage('isCorrect must be a boolean'),
  body('marks')
    .optional()
    .isInt({ min: 0 })
    .withMessage('Marks must be a positive number')
];

export const submitAnswerValidator = [
  body('questionId')
    .isMongoId()
    .withMessage('Valid question ID is required'),
  body('selectedOptions')
    .isArray()
    .withMessage('Selected options must be an array')
];
