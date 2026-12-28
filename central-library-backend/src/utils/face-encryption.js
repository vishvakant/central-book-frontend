
import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';

const getEncryptionKey = () => {
  const key = process.env.FACE_ENCRYPTION_KEY;

  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error(
      'FACE_ENCRYPTION_KEY must be a valid 64-character hexadecimal key.'
    );
  }

  return Buffer.from(key, 'hex');
};

// ======================================
// ENCRYPT FACE DESCRIPTOR
// ======================================

export const encryptFaceDescriptor = (descriptor) => {
  if (typeof descriptor !== 'string' || !descriptor.trim()) {
    throw new Error('Invalid face descriptor.');
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(descriptor, 'utf8'),
    cipher.final()
  ]);

  const authTag = cipher.getAuthTag();

  return [
    'v1',
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64')
  ].join(':');
};

// ======================================
// DECRYPT FACE DESCRIPTOR
// ======================================

export const decryptFaceDescriptor = (encryptedValue) => {
  if (typeof encryptedValue !== 'string') {
    throw new Error('Invalid encrypted descriptor.');
  }

  const parts = encryptedValue.split(':');

  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted descriptor format.');
  }

  const [, ivValue, authTagValue, encryptedData] = parts;

  const key = getEncryptionKey();
  const iv = Buffer.from(ivValue, 'base64');
  const authTag = Buffer.from(authTagValue, 'base64');
  const encrypted = Buffer.from(encryptedData, 'base64');

  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error('Invalid encrypted descriptor data.');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);

  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final()
  ]);

  return decrypted.toString('utf8');
};
