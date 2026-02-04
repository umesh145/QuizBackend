import mongoose from 'mongoose';

/**
 * Question Schema
 * Stores individual questions with options
 */
const optionSchema = new mongoose.Schema({
  text: {
    type: String,
    required: [true, 'Option text is required'],
    trim: true
  },
  isCorrect: {
    type: Boolean,
    default: false
  }
}, { _id: true });

const questionSchema = new mongoose.Schema({
  quiz: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Quiz',
    required: true,
    index: true
  },
  questionText: {
    type: String,
    required: [true, 'Question text is required'],
    trim: true
  },
  questionType: {
    type: String,
    enum: ['single', 'multiple'],
    default: 'single'
  },
  options: {
    type: [optionSchema],
    validate: {
      validator: function(v) {
        return v && v.length >= 2 && v.length <= 6;
      },
      message: 'Question must have between 2 and 6 options'
    }
  },
  marks: {
    type: Number,
    default: 1,
    min: 0
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'medium'
  },
  explanation: {
    type: String,
    default: '',
    trim: true
  },
  order: {
    type: Number,
    default: 0
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Validate at least one correct answer
questionSchema.pre('save', function(next) {
  const hasCorrect = this.options.some(opt => opt.isCorrect);
  if (!hasCorrect) {
    next(new Error('Question must have at least one correct answer'));
  }
  next();
});

// Indexes
questionSchema.index({ quiz: 1, order: 1 });

const Question = mongoose.model('Question', questionSchema);

export default Question;
