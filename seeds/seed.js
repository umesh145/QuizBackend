import mongoose from 'mongoose';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { User, Quiz, Question } from '../models/index.js';

dotenv.config();

const seedDatabase = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Clear existing data
    await User.deleteMany({});
    await Quiz.deleteMany({});
    await Question.deleteMany({});
    console.log('Cleared existing data');

    // Create admin user
    const adminPassword = await bcrypt.hash('admin123', 12);
    const admin = await User.create({
      email: 'admin@quizplatform.com',
      password: adminPassword,
      firstName: 'Admin',
      lastName: 'User',
      role: 'admin',
      isActive: true
    });
    console.log('Created admin user: admin@quizplatform.com / admin123');

    // Create sample users
    const userPassword = await bcrypt.hash('user123', 12);
    const user1 = await User.create({
      email: 'john@example.com',
      password: userPassword,
      firstName: 'John',
      lastName: 'Doe',
      role: 'user',
      isActive: true
    });

    const user2 = await User.create({
      email: 'jane@example.com',
      password: userPassword,
      firstName: 'Jane',
      lastName: 'Smith',
      role: 'user',
      isActive: true
    });
    console.log('Created sample users');

    // Create sample quizzes
    const quiz1 = await Quiz.create({
      title: 'JavaScript Fundamentals',
      description: 'Test your knowledge of JavaScript basics including variables, functions, and control structures.',
      category: 'Programming',
      difficulty: 'easy',
      duration: 15,
      maxAttempts: 3,
      passingScore: 60,
      shuffleQuestions: true,
      shuffleOptions: true,
      isEnabled: true,
      createdBy: admin._id,
      tags: ['javascript', 'programming', 'web'],
      instructions: 'Read each question carefully. You have 15 minutes to complete this quiz. Good luck!'
    });

    const quiz2 = await Quiz.create({
      title: 'React Advanced Concepts',
      description: 'Challenge yourself with advanced React concepts including hooks, context, and performance optimization.',
      category: 'Programming',
      difficulty: 'hard',
      duration: 30,
      maxAttempts: 2,
      passingScore: 70,
      shuffleQuestions: true,
      shuffleOptions: true,
      isEnabled: true,
      createdBy: admin._id,
      tags: ['react', 'javascript', 'frontend'],
      instructions: 'This is an advanced quiz. Make sure you understand React basics before attempting.'
    });

    const quiz3 = await Quiz.create({
      title: 'General Knowledge',
      description: 'A fun quiz covering various topics from science to history.',
      category: 'General',
      difficulty: 'medium',
      duration: 20,
      maxAttempts: 5,
      passingScore: 50,
      shuffleQuestions: true,
      shuffleOptions: true,
      isEnabled: true,
      createdBy: admin._id,
      tags: ['general', 'trivia', 'fun']
    });

    console.log('Created sample quizzes');

    // Create questions for Quiz 1 (JavaScript Fundamentals)
    const jsQuestions = [
      {
        quiz: quiz1._id,
        questionText: 'What is the correct way to declare a variable in JavaScript?',
        questionType: 'single',
        options: [
          { text: 'var myVar = 5;', isCorrect: true },
          { text: 'variable myVar = 5;', isCorrect: false },
          { text: 'v myVar = 5;', isCorrect: false },
          { text: 'declare myVar = 5;', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'easy',
        order: 0
      },
      {
        quiz: quiz1._id,
        questionText: 'Which of the following is NOT a JavaScript data type?',
        questionType: 'single',
        options: [
          { text: 'String', isCorrect: false },
          { text: 'Boolean', isCorrect: false },
          { text: 'Float', isCorrect: true },
          { text: 'Undefined', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'easy',
        order: 1
      },
      {
        quiz: quiz1._id,
        questionText: 'What will console.log(typeof null) output?',
        questionType: 'single',
        options: [
          { text: '"null"', isCorrect: false },
          { text: '"undefined"', isCorrect: false },
          { text: '"object"', isCorrect: true },
          { text: '"number"', isCorrect: false }
        ],
        marks: 2,
        difficulty: 'medium',
        explanation: 'This is a known quirk in JavaScript. typeof null returns "object" due to a bug in the original implementation.',
        order: 2
      },
      {
        quiz: quiz1._id,
        questionText: 'Which method is used to add an element to the end of an array?',
        questionType: 'single',
        options: [
          { text: 'push()', isCorrect: true },
          { text: 'pop()', isCorrect: false },
          { text: 'shift()', isCorrect: false },
          { text: 'unshift()', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'easy',
        order: 3
      },
      {
        quiz: quiz1._id,
        questionText: 'What is the result of 3 + "3" in JavaScript?',
        questionType: 'single',
        options: [
          { text: '6', isCorrect: false },
          { text: '"33"', isCorrect: true },
          { text: 'Error', isCorrect: false },
          { text: 'NaN', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'easy',
        order: 4
      }
    ];

    await Question.insertMany(jsQuestions);
    await Quiz.findByIdAndUpdate(quiz1._id, {
      questionsCount: jsQuestions.length,
      totalMarks: jsQuestions.reduce((acc, q) => acc + q.marks, 0)
    });

    // Create questions for Quiz 2 (React Advanced)
    const reactQuestions = [
      {
        quiz: quiz2._id,
        questionText: 'Which hook is used to perform side effects in React functional components?',
        questionType: 'single',
        options: [
          { text: 'useState', isCorrect: false },
          { text: 'useEffect', isCorrect: true },
          { text: 'useContext', isCorrect: false },
          { text: 'useReducer', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'medium',
        order: 0
      },
      {
        quiz: quiz2._id,
        questionText: 'What is the purpose of React.memo()?',
        questionType: 'single',
        options: [
          { text: 'To create memoized values', isCorrect: false },
          { text: 'To prevent unnecessary re-renders', isCorrect: true },
          { text: 'To manage component state', isCorrect: false },
          { text: 'To handle side effects', isCorrect: false }
        ],
        marks: 2,
        difficulty: 'hard',
        order: 1
      },
      {
        quiz: quiz2._id,
        questionText: 'Which of the following are valid React hooks? (Select all that apply)',
        questionType: 'multiple',
        options: [
          { text: 'useMemo', isCorrect: true },
          { text: 'useCallback', isCorrect: true },
          { text: 'useWatch', isCorrect: false },
          { text: 'useRef', isCorrect: true }
        ],
        marks: 3,
        difficulty: 'medium',
        order: 2
      },
      {
        quiz: quiz2._id,
        questionText: 'What is the correct way to update state based on previous state?',
        questionType: 'single',
        options: [
          { text: 'setState(state + 1)', isCorrect: false },
          { text: 'setState(prev => prev + 1)', isCorrect: true },
          { text: 'state = state + 1', isCorrect: false },
          { text: 'this.state++', isCorrect: false }
        ],
        marks: 2,
        difficulty: 'medium',
        order: 3
      }
    ];

    await Question.insertMany(reactQuestions);
    await Quiz.findByIdAndUpdate(quiz2._id, {
      questionsCount: reactQuestions.length,
      totalMarks: reactQuestions.reduce((acc, q) => acc + q.marks, 0)
    });

    // Create questions for Quiz 3 (General Knowledge)
    const gkQuestions = [
      {
        quiz: quiz3._id,
        questionText: 'What is the capital of Japan?',
        questionType: 'single',
        options: [
          { text: 'Seoul', isCorrect: false },
          { text: 'Beijing', isCorrect: false },
          { text: 'Tokyo', isCorrect: true },
          { text: 'Bangkok', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'easy',
        order: 0
      },
      {
        quiz: quiz3._id,
        questionText: 'Who painted the Mona Lisa?',
        questionType: 'single',
        options: [
          { text: 'Vincent van Gogh', isCorrect: false },
          { text: 'Leonardo da Vinci', isCorrect: true },
          { text: 'Pablo Picasso', isCorrect: false },
          { text: 'Michelangelo', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'easy',
        order: 1
      },
      {
        quiz: quiz3._id,
        questionText: 'What is the chemical symbol for gold?',
        questionType: 'single',
        options: [
          { text: 'Go', isCorrect: false },
          { text: 'Gd', isCorrect: false },
          { text: 'Au', isCorrect: true },
          { text: 'Ag', isCorrect: false }
        ],
        marks: 1,
        difficulty: 'medium',
        order: 2
      }
    ];

    await Question.insertMany(gkQuestions);
    await Quiz.findByIdAndUpdate(quiz3._id, {
      questionsCount: gkQuestions.length,
      totalMarks: gkQuestions.reduce((acc, q) => acc + q.marks, 0)
    });

    console.log('Created sample questions');
    console.log('\n✅ Database seeded successfully!');
    console.log('\n📧 Admin Login: admin@quizplatform.com');
    console.log('🔑 Admin Password: admin123');
    console.log('\n📧 User Login: john@example.com or jane@example.com');
    console.log('🔑 User Password: user123');

    process.exit(0);
  } catch (error) {
    console.error('Seeding error:', error);
    process.exit(1);
  }
};

seedDatabase();
