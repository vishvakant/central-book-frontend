
import nodemailer from 'nodemailer';

const createTransporter = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    throw new Error('Email SMTP configuration is missing.');
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
};

export const sendRegistrationOTP = async (email, otp) => {
  const transporter = createTransporter();

  return transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'Central Digital Library - Registration OTP',
    text: `Your OTP for face registration is ${otp}. It is valid for 5 minutes. Do not share this OTP with anyone.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:550px;margin:auto;padding:25px;border:1px solid #ddd;border-radius:10px;">
        <h2 style="color:#4b0d1c;">Central Digital Library</h2>
        <p>Your face registration verification OTP is:</p>
        <h1 style="letter-spacing:8px;color:#d5a000;">${otp}</h1>
        <p>This OTP is valid for <b>5 minutes</b>.</p>
        <p>Please do not share this OTP with anyone.</p>
      </div>
    `,
  });
};
export const verifyEmailConnection = async () => {
  const transporter = createTransporter();
  return await transporter.verify();
};