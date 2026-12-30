
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';

import prisma from '../db.js';
import { extractFaceEmbedding } from '../utils/face-recognition.service.js';
import { encryptFaceDescriptor } from '../utils/face-encryption.js';
import { sendRegistrationOTP } from '../utils/email.service.js';

const router = Router();

console.log('[STUDENT AUTH] Route file loaded:', import.meta.url);

// ======================================
// CONSTANTS
// ======================================

const OTP_EXPIRY_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 60;

// ======================================
// HELPERS
// ======================================

const cleanString = (value) =>
  typeof value === 'string' ? value.trim() : '';

const normalizeEmail = (value) =>
  cleanString(value).toLowerCase();

const normalizeMobile = (value) =>
  cleanString(value).replace(/\s+/g, '');

const getRegistrationDetails = (body) => ({
  studentName: cleanString(body.studentName),
  email: normalizeEmail(body.email),
  mobileNumber: normalizeMobile(body.mobileNumber),
  department: cleanString(body.department),
  studentClass: cleanString(body.studentClass)
});

const validateRegistrationDetails = (details) =>
  Object.values(details).every(Boolean);

const findAuthorizedStudent = async (details) => {
  const student = await prisma.student.findFirst({
    where: {
      studentName: {
        equals: details.studentName,
        mode: 'insensitive'
      },
      email: {
        equals: details.email,
        mode: 'insensitive'
      },
      mobileNumber: details.mobileNumber
    }
  });

  if (!student) return null;

  const departmentMatches =
    cleanString(student.department).toLowerCase() ===
    details.department.toLowerCase();

  const classMatches =
    cleanString(student.studentClass).toLowerCase() ===
    details.studentClass.toLowerCase();

  if (!departmentMatches || !classMatches || !student.isActive) {
    return null;
  }

  return student;
};

// ======================================
// OTP HELPERS
// ======================================

const generateOTP = () =>
  crypto.randomInt(100000, 1000000).toString();

const hashOTP = (otp) => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not configured.');
  }

  return crypto
    .createHmac('sha256', secret)
    .update(String(otp))
    .digest('hex');
};

const getOTPExpiry = () =>
  new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

const getResendWaitSeconds = (lastSentAt) => {
  if (!lastSentAt) return 0;

  const elapsed = Math.floor(
    (Date.now() - new Date(lastSentAt).getTime()) / 1000
  );

  return Math.max(0, OTP_RESEND_SECONDS - elapsed);
};

// ======================================
// MULTER CONFIGURATION
// ======================================

const storage = multer.memoryStorage();

const upload = multer({
  storage,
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

const handleFaceUpload = (req, res, next) => {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          message: 'Image size must not exceed 5 MB.'
        });
      }

      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    return res.status(400).json({
      success: false,
      message: error.message || 'Invalid image upload.'
    });
  });
};

// ======================================
// CHECK STUDENT REGISTRATION
// ======================================

router.post('/registration/check', async (req, res) => {
  try {
    const details = getRegistrationDetails(req.body);

    if (!validateRegistrationDetails(details)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all registration details.'
      });
    }

    const student = await findAuthorizedStudent(details);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student record not found. Please contact the librarian.'
      });
    }

    if (
      student.faceRegistrationStatus === 'APPROVED' &&
      student.faceDescriptor
    ) {
      return res.status(409).json({
        success: false,
        status: 'APPROVED',
        message: 'Face registration is already completed. Please use Student Login.'
      });
    }

    if (student.faceRegistrationStatus === 'PENDING') {
      return res.status(200).json({
        success: true,
        status: 'PENDING',
        message: 'Your face registration is pending. You can verify OTP or request librarian approval.'
      });
    }

    if (student.faceRegistrationStatus === 'REJECTED') {
      return res.status(200).json({
        success: true,
        status: 'REJECTED',
        message: 'Your previous registration was rejected. Please contact the librarian.'
      });
    }

    return res.status(200).json({
      success: true,
      status: 'NOT_REGISTERED',
      message: 'Student record verified. You can proceed with face registration.'
    });

  } catch (error) {
    console.error('Registration check error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to verify student registration.'
    });
  }
});

// ======================================
// FACE REGISTRATION + SEND OTP
// ======================================

router.post(
  '/registration/face',
  handleFaceUpload,
  async (req, res) => {
    try {
      const details = getRegistrationDetails(req.body);

      if (!validateRegistrationDetails(details)) {
        return res.status(400).json({
          success: false,
          message: 'Please provide all registration details.'
        });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({
          success: false,
          message: 'Please upload a face image.'
        });
      }

      const student = await findAuthorizedStudent(details);

      if (!student) {
        return res.status(404).json({
          success: false,
          message: 'Student record not found or details do not match.'
        });
      }

      if (student.faceRegistrationStatus === 'APPROVED') {
        return res.status(409).json({
          success: false,
          message: 'Face registration is already completed. Please use Student Login.'
        });
      }

      if (student.faceRegistrationStatus === 'PENDING') {
        return res.status(409).json({
          success: false,
          message: 'Your face registration is already pending. Please verify OTP or request librarian approval.'
        });
      }

      if (student.faceRegistrationStatus === 'REJECTED') {
        return res.status(409).json({
          success: false,
          message: 'Your previous registration was rejected. Please contact the librarian.'
        });
      }

      // Extract face embedding through Python service.
      const embedding = await extractFaceEmbedding(
        req.file.buffer,
        req.file.originalname || 'student-face.jpg'
      );

      // Encrypt descriptor before database storage.
      const encryptedDescriptor = encryptFaceDescriptor(
        JSON.stringify(embedding)
      );

      // Generate OTP.
      const otp = generateOTP();
      const otpHash = hashOTP(otp);
      const otpExpiry = getOTPExpiry();
      const now = new Date();

      // Save pending face and OTP hash.
      const updated = await prisma.student.updateMany({
        where: {
          id: student.id,
          faceRegistrationStatus: 'NOT_REGISTERED'
        },
        data: {
          pendingFaceDescriptor: encryptedDescriptor,
          faceRegistrationStatus: 'PENDING',
          faceOtpHash: otpHash,
          faceOtpExpiresAt: otpExpiry,
          faceOtpAttempts: 0,
          faceOtpLastSentAt: now
        }
      });

      if (updated.count === 0) {
        return res.status(409).json({
          success: false,
          message: 'Registration status has changed. Please try again.'
        });
      }

      // ======================================
      // SEND OTP EMAIL
      // Preserve face registration if email fails.
      // ======================================

      let emailSent = true;

      try {
        await sendRegistrationOTP(student.email, otp);

      } catch (emailError) {
        console.error('Registration OTP email error:', emailError);

        emailSent = false;

        // Keep pending face descriptor for librarian approval.
        await prisma.student.updateMany({
          where: {
            id: student.id,
            faceRegistrationStatus: 'PENDING',
            pendingFaceDescriptor: encryptedDescriptor,
            faceOtpHash: otpHash
          },
          data: {
            faceOtpHash: null,
            faceOtpExpiresAt: null,
            faceOtpAttempts: 0,
            faceOtpLastSentAt: null
          }
        });
      }

      return res.status(200).json({
        success: true,
        status: 'PENDING',
        emailSent,
        message: emailSent
          ? 'Face captured successfully. A verification OTP has been sent to your registered email.'
          : 'Face captured successfully, but OTP email could not be sent. You can request librarian approval.',
        emailHint: student.email.replace(
          /^(.{2}).*(@.*)$/,
          '$1****$2'
        ),
        otpExpiresIn: emailSent ? OTP_EXPIRY_MINUTES * 60 : 0
      });

    } catch (error) {
      console.error('Face registration error:', error);

      return res.status(500).json({
        success: false,
        message: error.message || 'Face registration failed. Please try again.'
      });
    }
  }
);

// ======================================
// VERIFY EMAIL OTP
// ======================================

router.post('/registration/verify-otp', async (req, res) => {
  try {
    const details = getRegistrationDetails(req.body);
    const otp = cleanString(req.body.otp);

    if (!validateRegistrationDetails(details) || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all registration details and OTP.'
      });
    }

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 6-digit OTP.'
      });
    }

    const student = await findAuthorizedStudent(details);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student record not found.'
      });
    }

    if (
      student.faceRegistrationStatus === 'APPROVED' &&
      student.faceDescriptor
    ) {
      return res.status(409).json({
        success: false,
        status: 'APPROVED',
        message: 'Face registration is already completed.'
      });
    }

    if (
      student.faceRegistrationStatus !== 'PENDING' ||
      !student.pendingFaceDescriptor ||
      !student.faceOtpHash ||
      !student.faceOtpExpiresAt
    ) {
      return res.status(400).json({
        success: false,
        message: 'No pending email verification found. Please register your face first or request librarian approval.'
      });
    }

    if (student.faceOtpExpiresAt.getTime() < Date.now()) {
      return res.status(400).json({
        success: false,
        message: 'OTP has expired. Please request a new OTP.'
      });
    }

    if (student.faceOtpAttempts >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        message: 'Maximum OTP attempts reached. Please contact the librarian.'
      });
    }

    const submittedHash = hashOTP(otp);

    if (submittedHash !== student.faceOtpHash) {
      const attemptUpdate = await prisma.student.updateMany({
        where: {
          id: student.id,
          faceRegistrationStatus: 'PENDING',
          faceOtpHash: student.faceOtpHash,
          faceOtpAttempts: student.faceOtpAttempts
        },
        data: {
          faceOtpAttempts: {
            increment: 1
          }
        }
      });

      if (attemptUpdate.count === 0) {
        return res.status(409).json({
          success: false,
          message: 'OTP verification state changed. Please try again.'
        });
      }

      const attemptsUsed = student.faceOtpAttempts + 1;
      const attemptsLeft = Math.max(
        0,
        OTP_MAX_ATTEMPTS - attemptsUsed
      );

      return res.status(400).json({
        success: false,
        message: attemptsLeft > 0
          ? 'Incorrect OTP. Please try again.'
          : 'Maximum OTP attempts reached. Please contact the librarian.',
        attemptsLeft
      });
    }

    // Promote encrypted pending descriptor after successful OTP.
    const approved = await prisma.student.updateMany({
      where: {
        id: student.id,
        faceRegistrationStatus: 'PENDING',
        faceOtpHash: student.faceOtpHash,
        pendingFaceDescriptor: student.pendingFaceDescriptor
      },
      data: {
        faceDescriptor: student.pendingFaceDescriptor,
        pendingFaceDescriptor: null,
        faceRegistrationStatus: 'APPROVED',
        faceRegisteredAt: new Date(),

        faceOtpHash: null,
        faceOtpExpiresAt: null,
        faceOtpAttempts: 0,
        faceOtpLastSentAt: null
      }
    });

    if (approved.count === 0) {
      return res.status(409).json({
        success: false,
        message: 'Registration status has changed. Please try again.'
      });
    }

    return res.status(200).json({
      success: true,
      status: 'APPROVED',
      message: 'Email verified successfully. Your face registration is now complete. You can use Student Login.'
    });

  } catch (error) {
    console.error('OTP verification error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to verify OTP. Please try again.'
    });
  }
});

// ======================================
// REQUEST LIBRARIAN APPROVAL
// ======================================

router.post(
  '/registration/request-librarian-approval',
  async (req, res) => {
    try {
      const details = getRegistrationDetails(req.body);

      if (!validateRegistrationDetails(details)) {
        return res.status(400).json({
          success: false,
          message: 'Please provide all student registration details.'
        });
      }

      const student = await findAuthorizedStudent(details);

      if (!student) {
        return res.status(404).json({
          success: false,
          message: 'Authorized student record not found.'
        });
      }

      if (
        student.faceRegistrationStatus === 'APPROVED' &&
        student.faceDescriptor
      ) {
        return res.status(409).json({
          success: false,
          message: 'Face registration is already approved.'
        });
      }

      if (
        student.faceRegistrationStatus !== 'PENDING' ||
        !student.pendingFaceDescriptor
      ) {
        return res.status(400).json({
          success: false,
          message: 'Please capture your face before requesting librarian approval.'
        });
      }

      // Invalidate OTP when manual approval is requested.
      const updated = await prisma.student.updateMany({
        where: {
          id: student.id,
          faceRegistrationStatus: 'PENDING',
          pendingFaceDescriptor: student.pendingFaceDescriptor
        },
        data: {
          faceOtpHash: null,
          faceOtpExpiresAt: null,
          faceOtpAttempts: 0,
          faceOtpLastSentAt: null
        }
      });

      if (updated.count === 0) {
        return res.status(409).json({
          success: false,
          message: 'Registration status changed. Please try again.'
        });
      }

      return res.status(200).json({
        success: true,
        status: 'PENDING',
        message: 'Your face registration approval request has been sent to the librarian successfully.'
      });

    } catch (error) {
      console.error('Librarian approval request error:', error);

      return res.status(500).json({
        success: false,
        message: 'Unable to send librarian approval request.'
      });
    }
  }
);

// ======================================
// RESEND EMAIL OTP
// ======================================

router.post('/registration/resend-otp', async (req, res) => {
  try {
    const details = getRegistrationDetails(req.body);

    if (!validateRegistrationDetails(details)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all registration details.'
      });
    }

    const student = await findAuthorizedStudent(details);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student record not found.'
      });
    }

    if (
      student.faceRegistrationStatus !== 'PENDING' ||
      !student.pendingFaceDescriptor
    ) {
      return res.status(400).json({
        success: false,
        message: 'No pending face registration found.'
      });
    }

    if (!student.faceOtpHash || !student.faceOtpExpiresAt) {
      return res.status(400).json({
        success: false,
        message: 'OTP verification is not active. You can request librarian approval.'
      });
    }

    const waitSeconds = getResendWaitSeconds(
      student.faceOtpLastSentAt
    );

    if (waitSeconds > 0) {
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSeconds} seconds before requesting another OTP.`,
        retryAfter: waitSeconds
      });
    }

    const otp = generateOTP();
    const otpHash = hashOTP(otp);
    const now = new Date();

    const updated = await prisma.student.updateMany({
      where: {
        id: student.id,
        faceRegistrationStatus: 'PENDING',
        pendingFaceDescriptor: student.pendingFaceDescriptor,
        faceOtpLastSentAt: student.faceOtpLastSentAt
      },
      data: {
        faceOtpHash: otpHash,
        faceOtpExpiresAt: getOTPExpiry(),
        faceOtpAttempts: 0,
        faceOtpLastSentAt: now
      }
    });

    if (updated.count === 0) {
      return res.status(409).json({
        success: false,
        message: 'OTP request state changed. Please try again.'
      });
    }

    try {
      await sendRegistrationOTP(student.email, otp);

    } catch (emailError) {
      console.error('Resend OTP email error:', emailError);

      // Remove unusable OTP but preserve pending face registration.
      await prisma.student.updateMany({
        where: {
          id: student.id,
          faceRegistrationStatus: 'PENDING',
          pendingFaceDescriptor: student.pendingFaceDescriptor,
          faceOtpHash: otpHash
        },
        data: {
          faceOtpHash: null,
          faceOtpExpiresAt: null,
          faceOtpAttempts: 0,
          faceOtpLastSentAt: null
        }
      });

      return res.status(502).json({
        success: false,
        message: 'Unable to send OTP email. Your face registration is preserved. You can request librarian approval.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'A new OTP has been sent to your registered email.',
      otpExpiresIn: OTP_EXPIRY_MINUTES * 60
    });

  } catch (error) {
    console.error('Resend OTP error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to resend OTP. Please try again.'
    });
  }
});

export default router;
