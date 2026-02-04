import mongoose from 'mongoose';

/**
 * Quiz Schema
 * Stores quiz metadata and settings
 */
const quizSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Quiz title is required'],
    trim: true,
    maxlength: 200
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: ''
  },
  category: {
    type: String,
    trim: true,
    default: 'General'
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'medium'
  },
  duration: {
    type: Number, // Duration in minutes
    required: [true, 'Quiz duration is required'],
    min: 1,
    max: 300
  },
  startTime: {
    type: Date,
    default: null
  },
  endTime: {
    type: Date,
    default: null
  },
  maxAttempts: {
    type: Number,
    default: 1,
    min: 1,
    max: 100
  },
  passingScore: {
    type: Number, // Percentage
    default: 50,
    min: 0,
    max: 100
  },
  totalMarks: {
    type: Number,
    default: 0
  },
  questionsCount: {
    type: Number,
    default: 0
  },
  shuffleQuestions: {
    type: Boolean,
    default: true
  },
  shuffleOptions: {
    type: Boolean,
    default: true
  },
  showResultsImmediately: {
    type: Boolean,
    default: true
  },
  showCorrectAnswers: {
    type: Boolean,
    default: true
  },
  isEnabled: {
    type: Boolean,
    default: true
  },
  isDeleted: {
    type: Boolean,
    default: false
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  tags: [{
    type: String,
    trim: true
  }],
  instructions: {
    type: String,
    default: ''
  },
  attemptCount: {
    type: Number,
    default: 0
  },
  averageScore: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for quiz status
quizSchema.virtual('status').get(function() {
  const now = new Date();
  
  if (!this.isEnabled) return 'disabled';
  if (this.isDeleted) return 'deleted';
  
  if (this.startTime && this.endTime) {
    if (now < this.startTime) return 'upcoming';
    if (now > this.endTime) return 'ended';
    return 'live';
  }
  
  if (this.startTime && now < this.startTime) return 'upcoming';
  if (this.endTime && now > this.endTime) return 'ended';
  
  return 'live';
});

// Virtual for questions
quizSchema.virtual('questions', {
  ref: 'Question',
  localField: '_id',
  foreignField: 'quiz'
});

// Indexes for efficient queries
quizSchema.index({ isEnabled: 1, isDeleted: 1, startTime: 1, endTime: 1 });
quizSchema.index({ category: 1 });
quizSchema.index({ createdBy: 1 });

const Quiz = mongoose.model('Quiz', quizSchema);

export default Quiz;
