
import jwt from 'jsonwebtoken';

const authenticateStudent = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Student authentication token is required.'
      });
    }

    const token = authHeader.slice(7).trim();

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );

    if (decoded.role !== 'STUDENT' || !decoded.sub) {
      return res.status(403).json({
        success: false,
        message: 'Student access denied.'
      });
    }

    const studentId = Number(decoded.sub);

    if (!Number.isSafeInteger(studentId) || studentId <= 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid student identity.'
      });
    }

    req.user = {
      id: studentId,
      role: 'STUDENT'
    };

    next();

  } catch (error) {
    console.error(
      'Student JWT verification failed:',
      error.name,
      error.message
    );

    return res.status(401).json({
      success: false,
      message: 'Invalid or expired student authentication token.'
    });
  }
};

export default authenticateStudent;
