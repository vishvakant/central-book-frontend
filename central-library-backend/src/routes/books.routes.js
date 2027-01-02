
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

  const cleaned = String(value).trim();
  return cleaned === '' ? null : cleaned;
};

const normalizeText = (value) => {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
};

const parseCopies = (value, defaultValue = 0) => {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed >= 0
    ? parsed
    : null;
};

const parseId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

// Find existing book using ISBN first.
// If ISBN is unavailable, use title + author.
// If ISBN is supplied but no ISBN match exists,
// only match a legacy book whose ISBN is null.
const findExistingBook = async ({ title, author, isbn }) => {
  if (isbn) {
    const byIsbn = await prisma.book.findUnique({
      where: { isbn }
    });

    if (byIsbn) return byIsbn;
  }

  const authorCondition = author
    ? {
        equals: author,
        mode: 'insensitive'
      }
    : null;

  return prisma.book.findFirst({
    where: {
      title: {
        equals: title,
        mode: 'insensitive'
      },
      author: authorCondition,
      ...(isbn ? { isbn: null } : {})
    },
    orderBy: {
      id: 'asc'
    }
  });
};

// ======================================
// GET ALL BOOKS + SEARCH
// ======================================

router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();

    const books = await prisma.book.findMany({
      where: search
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
        : undefined,
      orderBy: {
        createdAt: 'desc'
      }
    });

    return res.status(200).json({
      success: true,
      count: books.length,
      books
    });
  } catch (error) {
    console.error('Get books error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve books'
    });
  }
});

// ======================================
// ADD SINGLE BOOK
// ======================================

router.post('/', async (req, res) => {
  try {
    const title = cleanString(req.body.title);

    if (!title) {
      return res.status(400).json({
        success: false,
        message: 'Book title is required'
      });
    }

    const totalCopies = parseCopies(req.body.totalCopies, 0);

    const availableCopies = parseCopies(
      req.body.availableCopies,
      totalCopies === null ? 0 : totalCopies
    );

    if (totalCopies === null || availableCopies === null) {
      return res.status(400).json({
        success: false,
        message: 'Copies must be non-negative whole numbers'
      });
    }

    if (availableCopies > totalCopies) {
      return res.status(400).json({
        success: false,
        message: 'Available copies cannot exceed total copies'
      });
    }

    const isbn = cleanString(req.body.isbn);

    const book = await prisma.book.create({
      data: {
        title,
        author: cleanString(req.body.author),
        category: cleanString(req.body.category),
        isbn,
        totalCopies,
        availableCopies,
        cover: cleanString(req.body.cover),
        description: cleanString(req.body.description)
      }
    });

    return res.status(201).json({
      success: true,
      message: 'Book added successfully',
      book
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'A book with this ISBN already exists'
      });
    }

    console.error('Add book error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to add book'
    });
  }
});

// ======================================
// BULK IMPORT BOOKS - DUPLICATE SAFE
// ======================================

router.post('/bulk-import', async (req, res) => {
  try {
    const rows = req.body.books;

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a non-empty books array'
      });
    }

    if (rows.length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 5000 books can be imported at once'
      });
    }

    const report = {
      total: rows.length,
      added: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      errors: []
    };

    const seenIsbns = new Set();
    const seenTitleAuthors = new Set();

    for (let index = 0; index < rows.length; index++) {
      try {
        const row = rows[index] || {};
        const rowNumber = index + 2;

        const title = cleanString(row.title);
        const author = cleanString(row.author);
        const isbn = cleanString(row.isbn);

        if (!title) {
          report.skipped++;

          report.errors.push({
            row: rowNumber,
            reason: 'Book title is missing'
          });

          continue;
        }

        const normalizedIsbn = isbn
          ? isbn.replace(/[\s-]/g, '').toLowerCase()
          : null;

        const titleAuthorKey =
          `${normalizeText(title)}|${normalizeText(author)}`;

        if (normalizedIsbn && seenIsbns.has(normalizedIsbn)) {
          report.skipped++;

          report.errors.push({
            row: rowNumber,
            reason: 'Duplicate ISBN inside uploaded file'
          });

          continue;
        }

        if (seenTitleAuthors.has(titleAuthorKey)) {
          report.skipped++;

          report.errors.push({
            row: rowNumber,
            reason: 'Duplicate book title and author inside uploaded file'
          });

          continue;
        }

        if (normalizedIsbn) {
          seenIsbns.add(normalizedIsbn);
        }

        seenTitleAuthors.add(titleAuthorKey);

        const totalCopies = parseCopies(row.totalCopies, 0);

        const availableCopies = parseCopies(
          row.availableCopies,
          totalCopies === null ? 0 : totalCopies
        );

        if (
          totalCopies === null ||
          availableCopies === null ||
          availableCopies > totalCopies
        ) {
          report.failed++;

          report.errors.push({
            row: rowNumber,
            reason: 'Invalid total or available copies'
          });

          continue;
        }

        const existingBook = await findExistingBook({
          title,
          author,
          isbn
        });

        if (existingBook) {
          const issuedCopies =
            existingBook.totalCopies -
            existingBook.availableCopies;

          const newAvailableCopies =
            totalCopies - issuedCopies;

          if (newAvailableCopies < 0) {
            report.failed++;

            report.errors.push({
              row: rowNumber,
              reason:
                `Total copies cannot be less than already issued copies (${issuedCopies})`
            });

            continue;
          }

          const updateData = {
            title,
            author,
            category:
              cleanString(row.category) ?? existingBook.category,
            totalCopies,
            availableCopies: newAvailableCopies,
            cover:
              cleanString(row.cover) ?? existingBook.cover,
            description:
              cleanString(row.description) ?? existingBook.description
          };

          if (isbn) {
            updateData.isbn = isbn;
          }

          await prisma.book.update({
            where: {
              id: existingBook.id
            },
            data: updateData
          });

          report.updated++;
        } else {
          await prisma.book.create({
            data: {
              title,
              author,
              category: cleanString(row.category),
              isbn,
              totalCopies,
              availableCopies,
              cover: cleanString(row.cover),
              description: cleanString(row.description)
            }
          });

          report.added++;
        }
      } catch (error) {
        report.failed++;

        report.errors.push({
          row: index + 2,
          reason:
            error.code === 'P2002'
              ? 'Duplicate ISBN or unique field'
              : 'Unable to save this book'
        });

        console.error(
          `Book import error at row ${index + 2}:`,
          error
        );
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Book import completed',
      report
    });
  } catch (error) {
    console.error('Bulk book import error:', error);

    return res.status(500).json({
      success: false,
      message: 'Book import failed'
    });
  }
});

// ======================================
// LIBRARIAN: GET ALL STUDENT BOOK REQUESTS
// ======================================

router.get('/requests', async (req, res) => {
  try {
    const requests = await prisma.bookRequest.findMany({
      include: {
        student: true,
        book: true
      },
      orderBy: [
        {
          requestDate: 'desc'
        },
        {
          id: 'desc'
        }
      ]
    });

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests
    });
  } catch (error) {
    console.error('Get librarian book requests error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve student book requests'
    });
  }
});

// ======================================
// LIBRARIAN: APPROVE AND ISSUE BOOK
// Return period: 10 days
// ======================================

router.post('/requests/:id/approve', async (req, res) => {
  try {
    const requestId = parseId(req.params.id);

    if (!requestId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request ID'
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.bookRequest.findUnique({
        where: {
          id: requestId
        },
        include: {
          student: true,
          book: true
        }
      });

      if (!request) {
        const error = new Error('Book request not found');
        error.statusCode = 404;
        throw error;
      }

      if (request.status !== 'PENDING') {
        const error = new Error(
          'This book request has already been processed'
        );
        error.statusCode = 409;
        throw error;
      }

      if (!request.student || !request.student.isActive) {
        const error = new Error(
          'Student account is inactive or unavailable'
        );
        error.statusCode = 409;
        throw error;
      }

      // Atomically reserve one available copy.
      const stockUpdate = await tx.book.updateMany({
        where: {
          id: request.bookId,
          availableCopies: {
            gt: 0
          }
        },
        data: {
          availableCopies: {
            decrement: 1
          }
        }
      });

      if (stockUpdate.count !== 1) {
        const error = new Error(
          'No available copies of this book'
        );
        error.statusCode = 409;
        throw error;
      }

      const issueDate = new Date();
      const dueDate = new Date(issueDate);

      dueDate.setDate(dueDate.getDate() + 10);

      const issuedBook = await tx.issuedBook.create({
        data: {
          studentId: request.studentId,
          bookId: request.bookId,
          issueDate,
          dueDate,
          status: 'ISSUED'
        },
        include: {
          student: true,
          book: true
        }
      });

      const updatedRequest = await tx.bookRequest.update({
        where: {
          id: requestId
        },
        data: {
          status: 'ISSUED'
        },
        include: {
          student: true,
          book: true
        }
      });

      await tx.libraryHistory.create({
        data: {
          studentId: request.studentId,
          bookId: request.bookId,
          action: 'ISSUED',
          description:
            `Book "${request.book.title}" issued. Due date: ${dueDate.toISOString()}`
        }
      });

      await tx.notification.create({
        data: {
          studentId: request.studentId,
          title: 'Book Request Approved',
          message:
            `"${request.book.title}" has been issued successfully. Please return it within 10 days.`,
          type: 'REQUEST_UPDATE'
        }
      });

      return {
        request: updatedRequest,
        issuedBook
      };
    });

    return res.status(200).json({
      success: true,
      message: 'Book request approved and book issued successfully',
      request: result.request,
      issuedBook: result.issuedBook
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }

    console.error('Approve book request error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to approve book request'
    });
  }
});

// ======================================
// LIBRARIAN: REJECT BOOK REQUEST
// ======================================

router.post('/requests/:id/reject', async (req, res) => {
  try {
    const requestId = parseId(req.params.id);

    if (!requestId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request ID'
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.bookRequest.findUnique({
        where: {
          id: requestId
        },
        include: {
          student: true,
          book: true
        }
      });

      if (!request) {
        const error = new Error('Book request not found');
        error.statusCode = 404;
        throw error;
      }

      if (request.status !== 'PENDING') {
        const error = new Error(
          'This book request has already been processed'
        );
        error.statusCode = 409;
        throw error;
      }

      const updatedRequest = await tx.bookRequest.update({
        where: {
          id: requestId
        },
        data: {
          status: 'REJECTED'
        },
        include: {
          student: true,
          book: true
        }
      });

      await tx.notification.create({
        data: {
          studentId: request.studentId,
          title: 'Book Request Rejected',
          message:
            `Your request for "${request.book.title}" was rejected by the librarian.`,
          type: 'REQUEST_UPDATE'
        }
      });

      return updatedRequest;
    });

    return res.status(200).json({
      success: true,
      message: 'Book request rejected successfully',
      request: result
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }

    console.error('Reject book request error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to reject book request'
    });
  }
});

// ======================================
// UPDATE BOOK
// ======================================

router.put('/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Invalid book ID'
      });
    }

    const existingBook = await prisma.book.findUnique({
      where: { id }
    });

    if (!existingBook) {
      return res.status(404).json({
        success: false,
        message: 'Book not found'
      });
    }

    const data = {};

    for (const field of [
      'title',
      'author',
      'category',
      'isbn',
      'cover',
      'description'
    ]) {
      if (req.body[field] !== undefined) {
        if (field === 'title') {
          const value = cleanString(req.body[field]);

          if (!value) {
            return res.status(400).json({
              success: false,
              message: 'Title cannot be empty'
            });
          }

          data[field] = value;
        } else {
          data[field] = cleanString(req.body[field]);
        }
      }
    }

    if (req.body.totalCopies !== undefined) {
      data.totalCopies = parseCopies(
        req.body.totalCopies,
        0
      );

      if (data.totalCopies === null) {
        return res.status(400).json({
          success: false,
          message: 'Invalid total copies'
        });
      }
    }

    if (req.body.availableCopies !== undefined) {
      data.availableCopies = parseCopies(
        req.body.availableCopies,
        0
      );

      if (data.availableCopies === null) {
        return res.status(400).json({
          success: false,
          message: 'Invalid available copies'
        });
      }
    }

    const finalTotal =
      data.totalCopies ?? existingBook.totalCopies;

    const finalAvailable =
      data.availableCopies ?? existingBook.availableCopies;

    if (finalAvailable > finalTotal) {
      return res.status(400).json({
        success: false,
        message: 'Available copies cannot exceed total copies'
      });
    }

    const book = await prisma.book.update({
      where: { id },
      data
    });

    return res.status(200).json({
      success: true,
      message: 'Book updated successfully',
      book
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'This ISBN is already assigned to another book'
      });
    }

    console.error('Update book error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update book'
    });
  }
});

// ======================================
// DELETE BOOK
// ======================================

router.delete('/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'Invalid book ID'
      });
    }

    await prisma.book.delete({
      where: { id }
    });

    return res.status(200).json({
      success: true,
      message: 'Book deleted successfully'
    });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({
        success: false,
        message: 'Book not found'
      });
    }

    if (error.code === 'P2003') {
      return res.status(409).json({
        success: false,
        message:
          'This book has associated requests or history and cannot be deleted'
      });
    }

    console.error('Delete book error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to delete book'
    });
  }
});

export default router;

 // ======================================
 // LIBRARIAN: GET ALL ISSUED BOOKS
 // ======================================

router.get('/issued-books', async (req, res) => {
  try {
    const issuedBooks = await prisma.issuedBook.findMany({
      include: {
        student: true,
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
    console.error('Get librarian issued books error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve issued books'
    });
  }
});

// ======================================
// LIBRARIAN: APPROVE BOOK RETURN
// ======================================

router.patch('/issued-books/:id/return-approve', async (req, res) => {
  try {
    const issuedBookId = parseId(req.params.id);

    if (!issuedBookId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid issued book ID'
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const issuedBook = await tx.issuedBook.findUnique({
        where: {
          id: issuedBookId
        },
        include: {
          student: true,
          book: true
        }
      });

      if (!issuedBook) {
        const error = new Error('Issued book not found');
        error.statusCode = 404;
        throw error;
      }

      if (issuedBook.status !== 'RETURN_REQUESTED') {
        const error = new Error(
          'This book does not have a pending return request'
        );
        error.statusCode = 409;
        throw error;
      }

      const now = new Date();

      // Atomically update the issue status.
      const updatedIssue = await tx.issuedBook.updateMany({
        where: {
          id: issuedBookId,
          status: 'RETURN_REQUESTED'
        },
        data: {
          status: 'RETURNED',
          returnDate: now
        }
      });

      if (updatedIssue.count !== 1) {
        const error = new Error(
          'This return request has already been processed'
        );
        error.statusCode = 409;
        throw error;
      }

      // Restore one available book copy.
      await tx.book.update({
        where: {
          id: issuedBook.bookId
        },
        data: {
          availableCopies: {
            increment: 1
          }
        }
      });

      await tx.libraryHistory.create({
        data: {
          studentId: issuedBook.studentId,
          bookId: issuedBook.bookId,
          action: 'RETURNED',
          description:
            `Book "${issuedBook.book.title}" returned successfully.`
        }
      });

      await tx.notification.create({
        data: {
          studentId: issuedBook.studentId,
          title: 'Book Return Approved',
          message:
            `Your return of "${issuedBook.book.title}" has been approved by the librarian.`,
          type: 'RETURN_UPDATE'
        }
      });

      return tx.issuedBook.findUnique({
        where: {
          id: issuedBookId
        },
        include: {
          student: true,
          book: true
        }
      });
    });

    return res.status(200).json({
      success: true,
      message: 'Book return approved successfully',
      issuedBook: result
    });

  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }

    console.error('Approve book return error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to approve book return'
    });
  }
});
