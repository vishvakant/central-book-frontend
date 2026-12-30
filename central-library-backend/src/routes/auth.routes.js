
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';

import prisma from '../db.js';
import generateToken from '../utils/generateToken.js';
import authenticateLibrarian from '../middleware/auth.middleware.js';

const router = Router();

// ======================================
// LOGIN RATE LIMIT
// ======================================

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.'
  }
});

// ======================================
// LIBRARIAN LOGIN
// ======================================

router.post('/librarian/login', loginLimiter, async (req, res) => {
  try {
    const { identifier, password } = req.body;

    if (
      typeof identifier !== 'string' ||
      typeof password !== 'string' ||
      !identifier.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Email or mobile number and password are required'
      });
    }

    const loginIdentifier = identifier.trim();

    const librarian = await prisma.librarian.findFirst({
      where: {
        OR: [
          { email: loginIdentifier.toLowerCase() },
          { mobileNumber: loginIdentifier }
        ]
      }
    });

    if (!librarian) {
      return res.status(401).json({
        success: false,
        message: 'Invalid login credentials'
      });
    }

    const passwordMatch = await bcrypt.compare(
      password,
      librarian.password
    );

    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid login credentials'
      });
    }

    const token = generateToken(librarian);

    return res.status(200).json({
      success: true,
      message: 'Librarian login successful',
      token,
      librarian: {
        id: librarian.id,
        fullName: librarian.fullName,
        email: librarian.email,
        mobileNumber: librarian.mobileNumber,
        role: 'LIBRARIAN'
      }
    });

  } catch (error) {
    console.error('Librarian login error:', error);

    return res.status(500).json({
      success: false,
      message: 'Something went wrong during login'
    });
  }
});

// ======================================
// GET LOGGED-IN LIBRARIAN PROFILE
// ======================================

router.get('/librarian/me', authenticateLibrarian, async (req, res) => {
  try {
    const librarian = await prisma.librarian.findUnique({
      where: {
        id: req.user.id
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        mobileNumber: true
      }
    });

    if (!librarian) {
      return res.status(404).json({
        success: false,
        message: 'Librarian account not found'
      });
    }

    return res.status(200).json({
      success: true,
      librarian: {
        ...librarian,
        role: 'LIBRARIAN'
      }
    });

  } catch (error) {
    console.error('Librarian profile error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve librarian profile'
    });
  }
});

// ======================================
// GET PENDING FACE REGISTRATIONS
// ======================================

router.get(
  '/librarian/face-registrations/pending',
  authenticateLibrarian,
  async (req, res) => {
    try {
      const students = await prisma.student.findMany({
        where: {
          faceRegistrationStatus: 'PENDING',
          pendingFaceDescriptor: {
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
          createdAt: true,
          faceRegistrationStatus: true
        },
        orderBy: {
          createdAt: 'asc'
        }
      });

      return res.status(200).json({
        success: true,
        count: students.length,
        students
      });

    } catch (error) {
      console.error('Pending face registrations error:', error);

      return res.status(500).json({
        success: false,
        message: 'Unable to retrieve pending registrations.'
      });
    }
  }
);

// ======================================
// APPROVE STUDENT FACE REGISTRATION
// ======================================

router.patch(
  '/librarian/face-registrations/:studentId/approve',
  authenticateLibrarian,
  async (req, res) => {
    try {
      const studentId = Number(req.params.studentId);

      if (!Number.isSafeInteger(studentId) || studentId <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid student ID.'
        });
      }

      const student = await prisma.student.findUnique({
        where: {
          id: studentId
        },
        select: {
          id: true,
          studentName: true,
          faceRegistrationStatus: true,
          pendingFaceDescriptor: true
        }
      });

      if (!student) {
        return res.status(404).json({
          success: false,
          message: 'Student not found.'
        });
      }

      if (
        student.faceRegistrationStatus !== 'PENDING' ||
        !student.pendingFaceDescriptor
      ) {
        return res.status(409).json({
          success: false,
          message: 'No pending face registration is available for approval.'
        });
      }

      // Activate the pending face descriptor.
      const approved = await prisma.student.updateMany({
        where: {
          id: student.id,
          faceRegistrationStatus: 'PENDING',
          pendingFaceDescriptor: student.pendingFaceDescriptor
        },
        data: {
          faceDescriptor: student.pendingFaceDescriptor,
          pendingFaceDescriptor: null,
          faceRegistrationStatus: 'APPROVED',
          faceRegisteredAt: new Date(),

          // Clear OTP verification data.
          faceOtpHash: null,
          faceOtpExpiresAt: null,
          faceOtpAttempts: 0,
          faceOtpLastSentAt: null
        }
      });

      if (approved.count === 0) {
        return res.status(409).json({
          success: false,
          message: 'Registration status changed. Refresh and try again.'
        });
      }

      return res.status(200).json({
        success: true,
        status: 'APPROVED',
        message: 'Student face registration approved successfully.',
        student: {
          id: student.id,
          studentName: student.studentName
        }
      });

    } catch (error) {
      console.error('Librarian approval error:', error);

      return res.status(500).json({
        success: false,
        message: 'Unable to approve student registration.'
      });
    }
  }
);

// ======================================
// REJECT STUDENT FACE REGISTRATION
// ======================================

router.patch(
  '/librarian/face-registrations/:studentId/reject',
  authenticateLibrarian,
  async (req, res) => {
    try {
      const studentId = Number(req.params.studentId);

      if (!Number.isSafeInteger(studentId) || studentId <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid student ID.'
        });
      }

      const student = await prisma.student.findUnique({
        where: {
          id: studentId
        },
        select: {
          id: true,
          studentName: true,
          faceRegistrationStatus: true,
          pendingFaceDescriptor: true
        }
      });

      if (!student) {
        return res.status(404).json({
          success: false,
          message: 'Student not found.'
        });
      }

      if (
        student.faceRegistrationStatus !== 'PENDING' ||
        !student.pendingFaceDescriptor
      ) {
        return res.status(409).json({
          success: false,
          message: 'No pending face registration is available for rejection.'
        });
      }

      const rejected = await prisma.student.updateMany({
        where: {
          id: student.id,
          faceRegistrationStatus: 'PENDING',
          pendingFaceDescriptor: student.pendingFaceDescriptor
        },
        data: {
          pendingFaceDescriptor: null,
          faceRegistrationStatus: 'REJECTED',

          faceOtpHash: null,
          faceOtpExpiresAt: null,
          faceOtpAttempts: 0,
          faceOtpLastSentAt: null
        }
      });

      if (rejected.count === 0) {
        return res.status(409).json({
          success: false,
          message: 'Registration status changed. Refresh and try again.'
        });
      }

      return res.status(200).json({
        success: true,
        status: 'REJECTED',
        message: 'Student face registration rejected successfully.',
        student: {
          id: student.id,
          studentName: student.studentName
        }
      });

    } catch (error) {
      console.error('Librarian rejection error:', error);

      return res.status(500).json({
        success: false,
        message: 'Unable to reject student registration.'
      });
    }
  }
);

export default router;
