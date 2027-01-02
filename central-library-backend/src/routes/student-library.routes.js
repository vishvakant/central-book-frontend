
import { Router } from 'express';
import prisma from '../db.js';
import authenticateStudent from '../middleware/student-auth.middleware.js';

const router = Router();

router.use(authenticateStudent);

// ======================================
// GET AVAILABLE BOOKS + SEARCH
// ======================================

router.get('/books', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();

    const books = await prisma.book.findMany({
      where: {
        availableCopies: {
          gt: 0
        },
        ...(search
          ? {
              OR: [
                {
                  title: {
                    contains: search,
                    mode: 'insensitive'
                  }
                },
                {
                  author: {
                    contains: search,
                    mode: 'insensitive'
                  }
                },
                {
                  category: {
                    contains: search,
                    mode: 'insensitive'
                  }
                },
                {
                  isbn: {
                    contains: search,
                    mode: 'insensitive'
                  }
                }
              ]
            }
          : {}),
        ...(category
          ? {
              category: {
                equals: category,
                mode: 'insensitive'
              }
            }
          : {})
      },
      orderBy: {
        title: 'asc'
      }
    });

    return res.status(200).json({
      success: true,
      count: books.length,
      books
    });

  } catch (error) {
    console.error('Student available books error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch available books.'
    });
  }
});

// ======================================
// SEND BOOK REQUEST
// ======================================

router.post('/requests', async (req, res) => {
  try {
    const studentId = req.user.id;
    const bookId = Number(req.body.bookId);

    if (!Number.isSafeInteger(bookId) || bookId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Valid book ID is required.'
      });
    }

    const student = await prisma.student.findUnique({
      where: {
        id: studentId
      },
      select: {
        id: true,
        isActive: true
      }
    });

    if (!student || !student.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Student account is inactive or unavailable.'
      });
    }

    const book = await prisma.book.findUnique({
      where: {
        id: bookId
      }
    });

    if (!book) {
      return res.status(404).json({
        success: false,
        message: 'Book not found.'
      });
    }

    if (book.availableCopies <= 0) {
      return res.status(400).json({
        success: false,
        message: 'This book is currently unavailable.'
      });
    }

    const existingRequest = await prisma.bookRequest.findFirst({
      where: {
        studentId,
        bookId,
        status: {
          in: ['PENDING', 'APPROVED']
        }
      }
    });

    if (existingRequest) {
      return res.status(409).json({
        success: false,
        message: 'You already have an active request for this book.'
      });
    }

    const activeIssue = await prisma.issuedBook.findFirst({
      where: {
        studentId,
        bookId,
        status: {
          in: ['ISSUED', 'RETURN_REQUESTED', 'OVERDUE']
        }
      }
    });

    if (activeIssue) {
      return res.status(409).json({
        success: false,
        message: 'You already have this book issued.'
      });
    }

    const request = await prisma.$transaction(async (tx) => {

      const savedRequest = await tx.bookRequest.create({
        data: {
          studentId,
          bookId,
          status: 'PENDING'
        },
        include: {
          book: true
        }
      });

      await tx.notification.create({
        data: {
          studentId,
          title: 'Book Request Submitted',
          message: `Your request for "${book.title}" has been submitted.`,
          type: 'REQUEST_UPDATE'
        }
      });

      return savedRequest;
    });

    return res.status(201).json({
      success: true,
      message: 'Book request submitted successfully.',
      request
    });

  } catch (error) {
    console.error('Student book request error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to submit book request.'
    });
  }
});

// ======================================
// GET MY BOOK REQUESTS
// ======================================

router.get('/requests', async (req, res) => {
  try {
    const requests = await prisma.bookRequest.findMany({
      where: {
        studentId: req.user.id
      },
      include: {
        book: true
      },
      orderBy: {
        requestDate: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests
    });

  } catch (error) {
    console.error('Student requests error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch book requests.'
    });
  }
});

// ======================================
// GET MY ISSUED BOOKS
// ======================================

router.get('/issued-books', async (req, res) => {
  try {
    const issuedBooks = await prisma.issuedBook.findMany({
      where: {
        studentId: req.user.id
      },
      include: {
        book: true
      },
      orderBy: {
        issueDate: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      count: issuedBooks.length,
      issuedBooks
    });

  } catch (error) {
    console.error('Student issued books error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch issued books.'
    });
  }
});

// ======================================
// REQUEST BOOK RETURN
// ======================================

router.patch('/issued-books/:id/return-request', async (req, res) => {
  try {
    const studentId = req.user.id;
    const issuedBookId = Number(req.params.id);

    if (!Number.isSafeInteger(issuedBookId) || issuedBookId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid issued book ID.'
      });
    }

    const issuedBook = await prisma.issuedBook.findFirst({
      where: {
        id: issuedBookId,
        studentId
      },
      include: {
        book: true
      }
    });

    if (!issuedBook) {
      return res.status(404).json({
        success: false,
        message: 'Issued book not found.'
      });
    }

    if (!['ISSUED', 'OVERDUE'].includes(issuedBook.status)) {
      return res.status(400).json({
        success: false,
        message: 'Return request cannot be submitted for this book.'
      });
    }

    const updated = await prisma.$transaction(async (tx) => {

      const result = await tx.issuedBook.update({
        where: {
          id: issuedBookId
        },
        data: {
          status: 'RETURN_REQUESTED'
        },
        include: {
          book: true
        }
      });

      await tx.notification.create({
        data: {
          studentId,
          title: 'Return Request Submitted',
          message: `Your return request for "${issuedBook.book.title}" has been submitted.`,
          type: 'RETURN_UPDATE'
        }
      });

      return result;
    });

    return res.status(200).json({
      success: true,
      message: 'Book return request submitted successfully.',
      issuedBook: updated
    });

  } catch (error) {
    console.error('Student return request error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to submit return request.'
    });
  }
});

// ======================================
// GET MY ISSUE / RETURN HISTORY
// ======================================

router.get('/history', async (req, res) => {
  try {
    const history = await prisma.libraryHistory.findMany({
      where: {
        studentId: req.user.id
      },
      include: {
        book: true
      },
      orderBy: {
        actionDate: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      count: history.length,
      history
    });

  } catch (error) {
    console.error('Student history error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch library history.'
    });
  }
});

// ======================================
// GET MY NOTIFICATIONS
// ======================================

router.get('/notifications', async (req, res) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: {
        studentId: req.user.id
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      count: notifications.length,
      notifications
    });

  } catch (error) {
    console.error('Student notifications error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch notifications.'
    });
  }
});

// ======================================
// MARK NOTIFICATION AS READ
// ======================================

router.patch('/notifications/:id/read', async (req, res) => {
  try {
    const notificationId = Number(req.params.id);

    if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid notification ID.'
      });
    }

    const result = await prisma.notification.updateMany({
      where: {
        id: notificationId,
        studentId: req.user.id
      },
      data: {
        isRead: true
      }
    });

    if (result.count === 0) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Notification marked as read.'
    });

  } catch (error) {
    console.error('Mark notification read error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update notification.'
    });
  }
});

export default router;
