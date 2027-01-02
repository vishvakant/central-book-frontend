
import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';

import prisma from '../db.js';
import { extractFaceEmbedding } from '../utils/face-recognition.service.js';
import { decryptFaceDescriptor } from '../utils/face-encryption.js';
import generateStudentToken from '../utils/generateStudentToken.js';

import {
  calculateCosineSimilarity,
  isValidEmbedding,
  isFaceMatch
} from '../utils/face-matching.js';

const router = Router();

// ======================================
// LOGIN RATE LIMIT
// ======================================

const faceLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many face login attempts. Please try again after 15 minutes.'
  }
});

// ======================================
// IMAGE UPLOAD
// ======================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },
  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new Error('Only JPG, PNG and WEBP images are allowed.')
      );
    }

    callback(null, true);
  }
});

// ======================================
// HANDLE FACE IMAGE UPLOAD
// ======================================

const handleFaceUpload = (req, res, next) => {
  upload.single('image')(req, res, (error) => {
    if (!error) {
      return next();
    }

    return res.status(400).json({
      success: false,
      message: error.message || 'Invalid image upload.'
    });
  });
};

// ======================================
// STUDENT FACE LOGIN
// ======================================

router.post(
  '/face-login',
  faceLoginLimiter,
  handleFaceUpload,
  async (req, res) => {
    try {
      // ======================================
      // CHECK UPLOADED IMAGE
      // ======================================

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({
          success: false,
          message: 'Please capture and upload your face image.'
        });
      }

      // ======================================
      // EXTRACT LIVE FACE EMBEDDING
      // ======================================

      const liveEmbedding = await extractFaceEmbedding(
        req.file.buffer,
        req.file.originalname || 'student-login.jpg'
      );

      if (!isValidEmbedding(liveEmbedding)) {
        return res.status(422).json({
          success: false,
          message: 'Unable to process face image.'
        });
      }

      // ======================================
      // FETCH APPROVED AND ACTIVE STUDENTS
      // ======================================

      const students = await prisma.student.findMany({
        where: {
          isActive: true,
          faceRegistrationStatus: 'APPROVED',
          faceDescriptor: {
            not: null
          }
        },
        select: {
          id: true,
          studentName: true,
          email: true,
          mobileNumber: true,
          department: true,
          studentClass: true,

          // Registered student profile photo
          photo: true,

          // Encrypted face descriptor
          faceDescriptor: true
        }
      });

      if (students.length === 0) {
        return res.status(401).json({
          success: false,
          message: 'Face not recognized. Please contact the librarian.'
        });
      }

      // ======================================
      // FACE MATCHING
      // ======================================

      const matches = [];

      for (const student of students) {
        try {
          // Decrypt registered face descriptor
          const decryptedDescriptor = decryptFaceDescriptor(
            student.faceDescriptor
          );

          const registeredEmbedding = JSON.parse(
            decryptedDescriptor
          );

          if (!isValidEmbedding(registeredEmbedding)) {
            continue;
          }

          // Calculate face similarity
          const similarity = calculateCosineSimilarity(
            liveEmbedding,
            registeredEmbedding
          );

          // Check face match
          if (isFaceMatch(similarity)) {
            matches.push({
              student,
              similarity
            });
          }

        } catch (error) {
          console.error(
            `Face descriptor processing failed for student ID ${student.id}:`,
            error.message
          );
        }
      }

      // ======================================
      // NO MATCH FOUND
      // ======================================

      if (matches.length === 0) {
        return res.status(401).json({
          success: false,
          message: 'Face not recognized. Please try again.'
        });
      }

      // ======================================
      // AMBIGUOUS FACE MATCH
      // ======================================

      if (matches.length > 1) {
        return res.status(409).json({
          success: false,
          message: 'Face match is ambiguous. Please contact the librarian.'
        });
      }

      // ======================================
      // GET MATCHED STUDENT
      // ======================================

      const matchedStudent = matches[0].student;

      // ======================================
      // GENERATE STUDENT JWT
      // ======================================

      const token = generateStudentToken(matchedStudent);

      // ======================================
      // SUCCESS RESPONSE
      // ======================================

      return res.status(200).json({
        success: true,
        message: 'Student face login successful.',
        token,

        student: {
          id: matchedStudent.id,
          studentName: matchedStudent.studentName,
          email: matchedStudent.email,
          mobileNumber: matchedStudent.mobileNumber,
          department: matchedStudent.department,
          studentClass: matchedStudent.studentClass,

          // Registered profile photo URL
          photo: matchedStudent.photo || null,

          role: 'STUDENT'
        }
      });

    } catch (error) {
      console.error('Student face login error:', error);

      return res.status(500).json({
        success: false,
        message: 'Unable to process student face login. Please try again.'
      });
    }
  }
);

export default router;
