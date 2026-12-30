const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

const getBrevoConfig = () => {
  const {
    BREVO_API_KEY,
    BREVO_SENDER_EMAIL,
    BREVO_SENDER_NAME
  } = process.env;

  if (!BREVO_API_KEY) {
    throw new Error('BREVO_API_KEY is missing in environment variables.');
  }

  if (!BREVO_SENDER_EMAIL) {
    throw new Error('BREVO_SENDER_EMAIL is missing in environment variables.');
  }

  return {
    apiKey: BREVO_API_KEY,
    senderEmail: BREVO_SENDER_EMAIL,
    senderName: BREVO_SENDER_NAME || 'Central Digital Library'
  };
};

// ======================================
// SEND EMAIL USING BREVO API
// ======================================

const sendBrevoEmail = async ({ to, subject, textContent, htmlContent }) => {
  const config = getBrevoConfig();

  const response = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      'accept': 'application/json',
      'api-key': config.apiKey,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      sender: {
        name: config.senderName,
        email: config.senderEmail
      },
      to: [
        {
          email: to
        }
      ],
      subject,
      textContent,
      htmlContent
    })
  });

  const responseData = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error('Brevo API email error:', responseData);

    throw new Error(
      responseData.message ||
      `Brevo email failed with status ${response.status}`
    );
  }

  console.log('Brevo email sent successfully:', responseData.messageId);

  return responseData;
};

// ======================================
// STUDENT REGISTRATION OTP
// ======================================

export const sendRegistrationOTP = async (email, otp) => {

  if (!email || !otp) {
    throw new Error('Email and OTP are required.');
  }

  const htmlContent = `
    <div style="
      font-family:Arial,sans-serif;
      max-width:550px;
      margin:auto;
      padding:25px;
      border:1px solid #ddd;
      border-radius:10px;
    ">

      <h2 style="color:#4b0d1c;">
        Central Digital Library
      </h2>

      <p>
        Your face registration verification OTP is:
      </p>

      <h1 style="
        letter-spacing:8px;
        color:#d5a000;
      ">
        ${otp}
      </h1>

      <p>
        This OTP is valid for <b>5 minutes</b>.
      </p>

      <p>
        Please do not share this OTP with anyone.
      </p>

      <hr style="border:0;border-top:1px solid #eee;">

      <p style="color:#777;font-size:12px;">
        This is an automated email from Central Digital Library.
      </p>

    </div>
  `;

  return sendBrevoEmail({
    to: email,
    subject: 'Central Digital Library - Registration OTP',
    textContent: `Your OTP for face registration is ${otp}. It is valid for 5 minutes. Do not share this OTP with anyone.`,
    htmlContent
  });
};

// ======================================
// VERIFY BREVO API CONNECTION
// ======================================

export const verifyEmailConnection = async () => {

  const config = getBrevoConfig();

  const response = await fetch('https://api.brevo.com/v3/account', {
    method: 'GET',
    headers: {
      'accept': 'application/json',
      'api-key': config.apiKey
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message || `Brevo API verification failed: ${response.status}`
    );
  }

  console.log('Brevo API connection verified successfully.');

  return true;
};