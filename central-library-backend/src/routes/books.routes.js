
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

        // Detect duplicates inside the uploaded file.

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

        // Validate copies.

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

        // Find existing book.

        const existingBook = await findExistingBook({
          title,
          author,
          isbn
        });

        if (existingBook) {
          // Preserve already-issued copies.
          // Importing the same Excel must not make issued
          // books appear available again.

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

          // Do not erase an existing ISBN if Excel has no ISBN.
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
// UPDATE BOOK
// ======================================

router.put('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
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
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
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
