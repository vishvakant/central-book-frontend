
import { Router } from 'express';
import prisma from '../db.js';
import authenticateLibrarian from '../middleware/auth.middleware.js';

const router = Router();

router.use(authenticateLibrarian);

// ======================================
// HELPER FUNCTIONS
// ======================================

const cleanString = (value) => {
  if (value === undefined || value === null) return null;

  const result = String(value).trim();

  return result === '' ? null : result;
};

const normalizeEmail = (value) => {
  const email = cleanString(value);
  return email ? email.toLowerCase() : null;
};

const normalizeMobile = (value) => {
  const mobile = cleanString(value);
  return mobile ? mobile.replace(/\s+/g, '') : null;
};

const getStudentId = (value) => {
  const id = Number(value);

  return Number.isInteger(id) && id > 0 ? id : null;
};

// ======================================
// SAFE STUDENT RESPONSE
// Never expose face descriptors.
// ======================================

const studentSelect = {
  id: true,
  studentName: true,
  mobileNumber: true,
  email: true,
  department: true,
  studentClass: true,
  photo: true,
  isActive: true,
  faceRegistrationStatus: true,
  faceRegisteredAt: true,
  createdAt: true,
  updatedAt: true
};

// ======================================
// FIND MATCHING STUDENT
// ======================================

const findMatchingStudent = async ({
  mobileNumber,
  email
}) => {
  const matches = [];

  if (mobileNumber) {
    const student = await prisma.student.findFirst({
      where: { mobileNumber },
      select: { id: true }
    });

    if (student) matches.push(student);
  }

  if (email) {
    const student = await prisma.student.findFirst({
      where: {
        email: {
          equals: email,
          mode: 'insensitive'
        }
      },
      select: { id: true }
    });

    if (student) matches.push(student);
  }

  const uniqueMatches = [
    ...new Map(
      matches.map(student => [student.id, student])
    ).values()
  ];

  if (uniqueMatches.length > 1) {
    return {
      conflict: true,
      student: null
    };
  }

  return {
    conflict: false,
    student: uniqueMatches[0] || null
  };
};

// ======================================
// GET ALL STUDENTS + SEARCH
// ======================================

router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();

    const students = await prisma.student.findMany({
      where: search
        ? {
            OR: [
              {
                studentName: {
                  contains: search,
                  mode: 'insensitive'
                }
              },
              {
                mobileNumber: {
                  contains: search,
                  mode: 'insensitive'
                }
              },
              {
                email: {
                  contains: search,
                  mode: 'insensitive'
                }
              },
              {
                department: {
                  contains: search,
                  mode: 'insensitive'
                }
              },
              {
                studentClass: {
                  contains: search,
                  mode: 'insensitive'
                }
              }
            ]
          }
        : {},
      select: studentSelect,
      orderBy: {
        id: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      students
    });

  } catch (error) {
    console.error('Get students error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch students'
    });
  }
});

// ======================================
// GET PENDING FACE REGISTRATIONS
// ======================================

router.get('/face-registrations/pending', async (req, res) => {
  try {
    const students = await prisma.student.findMany({
      where: {
        faceRegistrationStatus: 'PENDING',
        pendingFaceDescriptor: {
          not: null
        }
      },
      select: studentSelect,
      orderBy: {
        createdAt: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Pending face registrations fetched successfully',
      students
    });

  } catch (error) {
    console.error('Get pending face registrations error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch pending face registrations'
    });
  }
});

// ======================================
// APPROVE FACE REGISTRATION
// ======================================

router.patch('/face-registrations/:id/approve', async (req, res) => {
  try {
    const id = getStudentId(req.params.id);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Invalid student ID'
      });
    }

    const existingStudent = await prisma.student.findUnique({
      where: { id },
      select: {
        id: true,
        faceRegistrationStatus: true,
        pendingFaceDescriptor: true
      }
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    if (
      existingStudent.faceRegistrationStatus !== 'PENDING' ||
      !existingStudent.pendingFaceDescriptor
    ) {
      return res.status(409).json({
        success: false,
        message: 'No pending face registration is available for approval'
      });
    }

    // Update only if the pending registration has not changed.
    const result = await prisma.student.updateMany({
      where: {
        id,
        faceRegistrationStatus: 'PENDING',
        pendingFaceDescriptor: existingStudent.pendingFaceDescriptor
      },
      data: {
        faceDescriptor: existingStudent.pendingFaceDescriptor,
        pendingFaceDescriptor: null,
        faceRegistrationStatus: 'APPROVED',
        faceRegisteredAt: new Date()
      }
    });

    if (result.count !== 1) {
      return res.status(409).json({
        success: false,
        message: 'Registration was already processed. Please refresh the list.'
      });
    }

    const student = await prisma.student.findUnique({
      where: { id },
      select: studentSelect
    });

    return res.status(200).json({
      success: true,
      message: 'Student face registration approved successfully',
      student
    });

  } catch (error) {
    console.error('Approve face registration error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to approve face registration'
    });
  }
});

// ======================================
// REJECT FACE REGISTRATION
// ======================================

router.patch('/face-registrations/:id/reject', async (req, res) => {
  try {
    const id = getStudentId(req.params.id);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Invalid student ID'
      });
    }

    const existingStudent = await prisma.student.findUnique({
      where: { id },
      select: {
        id: true,
        faceRegistrationStatus: true,
        pendingFaceDescriptor: true
      }
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    if (
      existingStudent.faceRegistrationStatus !== 'PENDING' ||
      !existingStudent.pendingFaceDescriptor
    ) {
      return res.status(409).json({
        success: false,
        message: 'No pending face registration is available for rejection'
      });
    }

    const result = await prisma.student.updateMany({
      where: {
        id,
        faceRegistrationStatus: 'PENDING',
        pendingFaceDescriptor: existingStudent.pendingFaceDescriptor
      },
      data: {
        pendingFaceDescriptor: null,
        faceRegistrationStatus: 'REJECTED'
      }
    });

    if (result.count !== 1) {
      return res.status(409).json({
        success: false,
        message: 'Registration was already processed. Please refresh the list.'
      });
    }

    const student = await prisma.student.findUnique({
      where: { id },
      select: studentSelect
    });

    return res.status(200).json({
      success: true,
      message: 'Student face registration rejected successfully',
      student
    });

  } catch (error) {
    console.error('Reject face registration error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to reject face registration'
    });
  }
});

// ======================================
// BULK IMPORT STUDENTS
// ======================================

router.post('/bulk-import', async (req, res) => {
  try {
    const students = req.body.students;

    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide student records'
      });
    }

    if (students.length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 5000 students can be imported at once'
      });
    }

    const results = {
      total: students.length,
      added: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      errors: []
    };

    for (let i = 0; i < students.length; i++) {
      const row = students[i] || {};

      try {
        const studentName = cleanString(
          row.studentName ??
          row.name ??
          row.student_name
        );

        const mobileNumber = normalizeMobile(
          row.mobileNumber ??
          row.mobile ??
          row.phone
        );

        const email = normalizeEmail(row.email);

        const department = cleanString(row.department);

        const studentClass = cleanString(
          row.studentClass ??
          row.class ??
          row.standard
        );

        if (!studentName) {
          results.skipped++;

          results.errors.push({
            row: i + 2,
            message: 'Student name is missing'
          });

          continue;
        }

        if (!mobileNumber && !email) {
          results.skipped++;

          results.errors.push({
            row: i + 2,
            message: 'Mobile number or email is required for duplicate checking'
          });

          continue;
        }

        const match = await findMatchingStudent({
          mobileNumber,
          email
        });

        if (match.conflict) {
          results.skipped++;

          results.errors.push({
            row: i + 2,
            message: 'Mobile number and email match different existing students. Please check this row.'
          });

          continue;
        }

        const data = {
          studentName,
          mobileNumber,
          email,
          department,
          studentClass
        };

        if (match.student) {
          await prisma.student.update({
            where: {
              id: match.student.id
            },
            data
          });

          results.updated++;

        } else {
          await prisma.student.create({
            data
          });

          results.added++;
        }

      } catch (error) {
        results.failed++;

        results.errors.push({
          row: i + 2,
          message: error.message || 'Unable to import this row'
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Student import completed',
      results
    });

  } catch (error) {
    console.error('Student bulk import error:', error);

    return res.status(500).json({
      success: false,
      message: 'Student import failed'
    });
  }
});

// ======================================
// ADD SINGLE STUDENT
// ======================================

router.post('/', async (req, res) => {
  try {
    const studentName = cleanString(req.body.studentName);

    if (!studentName) {
      return res.status(400).json({
        success: false,
        message: 'Student name is required'
      });
    }

    const mobileNumber = normalizeMobile(req.body.mobileNumber);
    const email = normalizeEmail(req.body.email);

    if (!mobileNumber && !email) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number or email is required'
      });
    }

    const match = await findMatchingStudent({
      mobileNumber,
      email
    });

    if (match.conflict || match.student) {
      return res.status(409).json({
        success: false,
        message: 'A student with this mobile number or email already exists.'
      });
    }

    const student = await prisma.student.create({
      data: {
        studentName,
        mobileNumber,
        email,
        department: cleanString(req.body.department),
        studentClass: cleanString(req.body.studentClass),
        photo: cleanString(req.body.photo)
      },
      select: studentSelect
    });

    return res.status(201).json({
      success: true,
      message: 'Student added successfully',
      student
    });

  } catch (error) {
    console.error('Add student error:', error);

    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'A student with these details already exists.'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Unable to add student'
    });
  }
});

// ======================================
// UPDATE STUDENT
// ======================================

router.put('/:id', async (req, res) => {
  try {
    const id = getStudentId(req.params.id);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Invalid student ID'
      });
    }

    const existingStudent = await prisma.student.findUnique({
      where: { id },
      select: { id: true }
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const mobileNumber = normalizeMobile(req.body.mobileNumber);
    const email = normalizeEmail(req.body.email);

    if (!mobileNumber && !email) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number or email is required'
      });
    }

    const match = await findMatchingStudent({
      mobileNumber,
      email
    });

    if (
      match.conflict ||
      (match.student && match.student.id !== id)
    ) {
      return res.status(409).json({
        success: false,
        message: 'These details already belong to another student.'
      });
    }

    const student = await prisma.student.update({
      where: { id },
      data: {
        studentName: cleanString(req.body.studentName),
        mobileNumber,
        email,
        department: cleanString(req.body.department),
        studentClass: cleanString(req.body.studentClass),
        photo: cleanString(req.body.photo)
      },
      select: studentSelect
    });

    return res.status(200).json({
      success: true,
      message: 'Student updated successfully',
      student
    });

  } catch (error) {
    console.error('Update student error:', error);

    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'These details already belong to another student.'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Unable to update student'
    });
  }
});

// ======================================
// DELETE STUDENT
// ======================================

router.delete('/:id', async (req, res) => {
  try {
    const id = getStudentId(req.params.id);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Invalid student ID'
      });
    }

    const existingStudent = await prisma.student.findUnique({
      where: { id },
      select: { id: true }
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    await prisma.student.delete({
      where: { id }
    });

    return res.status(200).json({
      success: true,
      message: 'Student deleted successfully',
      studentId: id
    });

  } catch (error) {
    console.error('Delete student error:', error);

    if (error.code === 'P2003' || error.code === 'P2014') {
      return res.status(409).json({
        success: false,
        message: 'This student has related library records and cannot be deleted.'
      });
    }

    if (error.code === 'P2025') {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Unable to delete student'
    });
  }
});

// ======================================
// EXPORT ROUTER
// ======================================

export default router;
