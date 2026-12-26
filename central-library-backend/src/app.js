
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import prisma from './db.js';
import authRoutes from './routes/auth.routes.js';
import booksRoutes from './routes/books.routes.js';

const app = express();

// ======================================
// SECURITY MIDDLEWARE
// ======================================

app.use(helmet());

app.use(cors({
  origin: [
    'http://localhost:4200',
    'http://localhost:64372',
    'http://localhost:60739'
  ],
  methods: [
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS'
  ],
  allowedHeaders: [
    'Content-Type',
    'Authorization'
  ],
  credentials: true
}));

// ======================================
// BODY PARSING & LOGGING
// ======================================

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({
  extended: true,
  limit: '1mb'
}));

app.use(morgan('dev'));

// ======================================
// HOME API
// ======================================

app.get('/', (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Welcome to Central Library API',
    application: 'Central Library Management System'
  });
});

// ======================================
// BACKEND HEALTH CHECK
// ======================================

app.get('/api/health', (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Central Library backend is running',
    status: 'OK'
  });
});

// ======================================
// DATABASE HEALTH CHECK
// ======================================

app.get('/api/db-check', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    return res.status(200).json({
      success: true,
      message: 'Supabase database connected successfully',
      database: 'PostgreSQL',
      status: 'Connected'
    });

  } catch (error) {
    console.error('Database check failed:', error);

    return res.status(500).json({
      success: false,
      message: 'Database connection failed'
    });
  }
});

// ======================================
// AUTHENTICATION ROUTES
// ======================================

app.use('/api/auth', authRoutes);

// ======================================
// BOOK MANAGEMENT ROUTES
// ======================================

app.use('/api/books', booksRoutes);

// ======================================
// 404 - ROUTE NOT FOUND
// ======================================

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: 'API route not found',
    path: req.originalUrl
  });
});

// ======================================
// EXPORT APP
// ======================================

export default app;
