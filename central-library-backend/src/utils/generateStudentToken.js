
import jwt from 'jsonwebtoken';

const generateStudentToken = (student) => {
  const secret = process.env.JWT_SECRET;

  if (!secret || typeof secret !== 'string') {
    throw new Error('JWT_SECRET is missing or invalid.');
  }

  if (!student?.id) {
    throw new Error('Valid student ID is required.');
  }

  return jwt.sign(
    {
      role: 'STUDENT'
    },
    secret,
    {
      algorithm: 'HS256',
      subject: String(student.id),
      expiresIn: '1d'
    }
  );
};

export default generateStudentToken;
