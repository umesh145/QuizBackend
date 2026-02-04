import mongoose from 'mongoose';

/**
 * Attempt Schema
 * Stores user quiz attempts with answers and scoring
 */
const answerSchema = new mongoose.Schema({
  question: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Question',
    required: true
  },
  selectedOptions: [{
    type: mongoose.Schema.Types.ObjectId
  }],
  isCorrect: {
    type: Boolean,
    default: false
  },
  marksObtained: {
    type: Number,
    default: 0
  },
  timeTaken: {
    type: Number, // Time in seconds spent on this question
    default: 0
  }
}, { _id: false });

const attemptSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  quiz: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Quiz',
    required: true,
    index: true
  },
  answers: [answerSchema],
  score: {
    type: Number,
    default: 0
  },
  totalMarks: {
    type: Number,
    default: 0
  },
  percentage: {
    type: Number,
    default: 0
  },
  isPassed: {
    type: Boolean,
    default: false
  },
  status: {
    type: String,
    enum: ['in-progress', 'completed', 'abandoned', 'timed-out'],
    default: 'in-progress'
  },
  startTime: {
    type: Date,
    default: Date.now
  },
  endTime: {
    type: Date,
    default: null
  },
  timeTaken: {
    type: Number, // Total time in seconds
    default: 0
  },
  currentQuestionIndex: {
    type: Number,
    default: 0
  },
  questionOrder: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Question'
  }],
  tabSwitchCount: {
    type: Number,
    default: 0
  },
  autoSubmitted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Indexes for efficient queries
attemptSchema.index({ user: 1, quiz: 1 });
attemptSchema.index({ quiz: 1, score: -1 }); // For leaderboard
attemptSchema.index({ status: 1 });

// Calculate results before completing
attemptSchema.methods.calculateResults = async function() {
  const Question = mongoose.model('Question');
  const Quiz = mongoose.model('Quiz');
  
  let totalScore = 0;
  let totalMarks = 0;
  
  for (const answer of this.answers) {
    const question = await Question.findById(answer.question);
    if (!question) continue;
    
    totalMarks += question.marks;
    
    const correctOptionIds = question.options
      .filter(opt => opt.isCorrect)
      .map(opt => opt._id.toString());
    
    const selectedIds = answer.selectedOptions.map(id => id.toString());
    
    // Check if answer is correct
    if (question.questionType === 'single') {
      answer.isCorrect = selectedIds.length === 1 && 
                         correctOptionIds.includes(selectedIds[0]);
    } else {
      // For multiple choice, all correct options must be selected
      answer.isCorrect = correctOptionIds.length === selectedIds.length &&
                         correctOptionIds.every(id => selectedIds.includes(id));
    }
    
    if (answer.isCorrect) {
      answer.marksObtained = question.marks;
      totalScore += question.marks;
    }
  }
  
  this.score = totalScore;
  this.totalMarks = totalMarks;
  this.percentage = totalMarks > 0 ? Math.round((totalScore / totalMarks) * 100) : 0;
  
  const quiz = await Quiz.findById(this.quiz);
  this.isPassed = this.percentage >= (quiz?.passingScore || 50);
  
  return this;
};

const Attempt = mongoose.model('Attempt', attemptSchema);

export default Attempt;
