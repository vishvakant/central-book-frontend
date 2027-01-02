
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ======================================
// DIRECTORY CONFIGURATION
// ======================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ======================================
// ROUTE IMPORTS
// ======================================

import authRoutes from './routes/auth.routes.js';
import booksRoutes from './routes/books.routes.js';
import studentsRoutes from './routes/students.routes.js';
import studentAuthRoutes from './routes/student-auth.routes.js';
import studentLoginRoutes from './routes/student-login.routes.js';
import studentLibraryRoutes from './routes/student-library.routes.js';

// ======================================
// EXPRESS APP
// ======================================

const app = express();

// ======================================
// SECURITY MIDDLEWARE
// ======================================

app.use(
  helmet({
    crossOriginResourcePolicy: {
      policy: 'cross-origin'
    }
  })
);

// ======================================
// CORS CONFIGURATION
// ======================================

app.use(
  cors({
    origin: [
      'http://localhost:4200',
      'http://127.0.0.1:4200'
    ],
    credentials: true
  })
);

// ======================================
// STATIC STUDENT PHOTOS
// ======================================

app.use(
  '/uploads',
  express.static(path.join(__dirname, 'uploads'), {
    index: false,
    dotfiles: 'deny'
  })
);

console.log('[STATIC] Student photo uploads directory registered');

// ======================================
// BODY PARSER
// ======================================

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ======================================
// LOGGER
// ======================================

app.use(morgan('dev'));

// ======================================
// HEALTH CHECK
// ======================================

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Central Library backend is running',
    status: 'OK'
  });
});

// ======================================
// DATABASE CHECK
// ======================================

app.get('/api/db-check', async (req, res) => {
  try {
    const prisma = (await import('./db.js')).default;

    await prisma.$queryRawUnsafe('SELECT 1');

    return res.status(200).json({
      success: true,
      message: 'Database connected successfully'
    });
  } catch (error) {
    console.error('Database check error:', error);

    return res.status(500).json({
      success: false,
      message: 'Database connection failed'
    });
  }
});

// ======================================
// API ROUTES
// ======================================

app.use('/api/auth', authRoutes);

app.use('/api/books', booksRoutes);

app.use('/api/students', studentsRoutes);

// ======================================
// STUDENT LIBRARY ROUTES
// ======================================

app.use('/api/student-library', studentLibraryRoutes);

console.log('[ROUTES] Student library routes registered');

// ======================================
// STUDENT AUTHENTICATION ROUTES
// ======================================

app.use('/api/student-auth', studentAuthRoutes);

console.log('[ROUTES] Student authentication routes registered');

// ======================================
// STUDENT FACE LOGIN ROUTES
// ======================================

app.use('/api/student-auth', studentLoginRoutes);

console.log('[ROUTES] Student face login routes registered');

// ======================================
// 404 HANDLER
// ======================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found: ' + req.method + ' ' + req.originalUrl
  });
});

// ======================================
// GLOBAL ERROR HANDLER
// ======================================

app.use((error, req, res, next) => {
  console.error('Global error:', error);

  res.status(error.status || 500).json({
    success: false,
    message:
      error.status && error.status < 500
        ? error.message
        : 'Internal server error'
  });
});

// ======================================
// EXPORT APP
// ======================================

export default app;
