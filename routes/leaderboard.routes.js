import express from 'express';
import { Attempt } from '../models/index.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../middleware/validation.middleware.js';

const router = express.Router();

/**
 * @route   GET /api/leaderboard/global
 * @desc    Get global leaderboard (all users ranked by average score)
 * @access  Private
 */
router.get('/global', authenticate, asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  
  const globalLeaders = await Attempt.aggregate([
    {
      $match: {
        status: { $in: ['completed', 'timed-out'] }
      }
    },
    {
      $group: {
        _id: '$user',
        quizzesTaken: { $sum: 1 },
        averageScore: { $avg: '$percentage' },
        totalScore: { $sum: '$score' },
        bestScore: { $max: '$percentage' }
      }
    },
    {
      $match: {
        quizzesTaken: { $gte: 1 }
      }
    },
    {
      $sort: { averageScore: -1, quizzesTaken: -1 }
    },
    {
      $limit: limit
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'userInfo'
      }
    },
    {
      $unwind: '$userInfo'
    },
    {
      $project: {
        _id: 1,
        quizzesTaken: 1,
        averageScore: { $round: ['$averageScore', 1] },
        totalScore: 1,
        bestScore: { $round: ['$bestScore', 1] },
        firstName: '$userInfo.firstName',
        lastName: '$userInfo.lastName'
      }
    }
  ]);
  
  res.json({
    success: true,
    data: globalLeaders
  });
}));

/**
 * @route   GET /api/leaderboard/quiz/:quizId
 * @desc    Get leaderboard for a specific quiz
 * @access  Private
 */
router.get('/quiz/:quizId', authenticate, asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  const limit = parseInt(req.query.limit) || 20;
  
  const mongoose = (await import('mongoose')).default;
  
  const quizLeaders = await Attempt.aggregate([
    {
      $match: {
        quiz: new mongoose.Types.ObjectId(quizId),
        status: { $in: ['completed', 'timed-out'] }
      }
    },
    {
      $sort: { percentage: -1, timeTaken: 1 }
    },
    {
      $group: {
        _id: '$user',
        bestAttempt: { $first: '$$ROOT' }
      }
    },
    {
      $replaceRoot: { newRoot: '$bestAttempt' }
    },
    {
      $sort: { percentage: -1, timeTaken: 1 }
    },
    {
      $limit: limit
    },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'userInfo'
      }
    },
    {
      $unwind: '$userInfo'
    },
    {
      $project: {
        _id: 1,
        score: {
          score: '$score',
          totalMarks: '$totalMarks',
          percentage: { $round: ['$percentage', 1] }
        },
        timeTaken: 1,
        completedAt: '$endTime',
        user: {
          _id: '$userInfo._id',
          firstName: '$userInfo.firstName',
          lastName: '$userInfo.lastName'
        }
      }
    }
  ]);
  
  res.json({
    success: true,
    data: quizLeaders
  });
}));

/**
 * @route   GET /api/leaderboard/:quizId
 * @desc    Get leaderboard for a specific quiz (legacy route)
 * @access  Private
 */
router.get('/:quizId', authenticate, asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  const limit = parseInt(req.query.limit) || 10;
  
  // Get top scores for this quiz (best attempt per user)
  const leaderboard = await Attempt.aggregate([
    {
      $match: {
        quiz: new (await import('mongoose')).default.Types.ObjectId(quizId),
        status: { $in: ['completed', 'timed-out'] }
      }
    },
    {
      $sort: { percentage: -1, timeTaken: 1 }
    },
    {
      $group: {
        _id: '$user',
        bestAttempt: { $first: '$$ROOT' }
      }
    },
    {
      $replaceRoot: { newRoot: '$bestAttempt' }
    },
    {
      $sort: { percentage: -1, timeTaken: 1 }
    },
    {
      $limit: limit
    },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'userInfo'
      }
    },
    {
      $unwind: '$userInfo'
    },
    {
      $project: {
        _id: 1,
        score: 1,
        percentage: 1,
        timeTaken: 1,
        createdAt: 1,
        'userInfo.firstName': 1,
        'userInfo.lastName': 1,
        'userInfo.avatar': 1
      }
    }
  ]);
  
  // Get current user's rank
  const userBestAttempt = await Attempt.findOne({
    user: req.user._id,
    quiz: quizId,
    status: { $in: ['completed', 'timed-out'] }
  }).sort({ percentage: -1, timeTaken: 1 });
  
  let userRank = null;
  if (userBestAttempt) {
    const betterAttempts = await Attempt.aggregate([
      {
        $match: {
          quiz: new (await import('mongoose')).default.Types.ObjectId(quizId),
          status: { $in: ['completed', 'timed-out'] }
        }
      },
      {
        $sort: { percentage: -1, timeTaken: 1 }
      },
      {
        $group: {
          _id: '$user',
          bestPercentage: { $first: '$percentage' },
          bestTime: { $first: '$timeTaken' }
        }
      },
      {
        $match: {
          $or: [
            { bestPercentage: { $gt: userBestAttempt.percentage } },
            {
              bestPercentage: userBestAttempt.percentage,
              bestTime: { $lt: userBestAttempt.timeTaken }
            }
          ]
        }
      },
      {
        $count: 'betterUsers'
      }
    ]);
    
    userRank = (betterAttempts[0]?.betterUsers || 0) + 1;
  }
  
  res.json({
    success: true,
    data: {
      leaderboard,
      userRank,
      userBestAttempt
    }
  });
}));

/**
 * @route   GET /api/leaderboard/global/top
 * @desc    Get global top performers
 * @access  Private
 */
router.get('/global/top', authenticate, asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit) || 10;
  
  const topPerformers = await Attempt.aggregate([
    {
      $match: {
        status: { $in: ['completed', 'timed-out'] }
      }
    },
    {
      $group: {
        _id: '$user',
        totalAttempts: { $sum: 1 },
        avgPercentage: { $avg: '$percentage' },
        totalScore: { $sum: '$score' }
      }
    },
    {
      $sort: { avgPercentage: -1, totalAttempts: -1 }
    },
    {
      $limit: limit
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'userInfo'
      }
    },
    {
      $unwind: '$userInfo'
    },
    {
      $project: {
        _id: 1,
        totalAttempts: 1,
        avgPercentage: { $round: ['$avgPercentage', 1] },
        totalScore: 1,
        'userInfo.firstName': 1,
        'userInfo.lastName': 1,
        'userInfo.avatar': 1
      }
    }
  ]);
  
  res.json({
    success: true,
    data: {
      topPerformers
    }
  });
}));

export default router;
