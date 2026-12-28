
const FACE_SERVICE_URL = process.env.FACE_SERVICE_URL;
const FACE_SERVICE_TOKEN = process.env.FACE_SERVICE_TOKEN;

export const extractFaceEmbedding = async (
  imageBuffer,
  filename = 'student-face.jpg'
) => {
  if (!FACE_SERVICE_URL || !FACE_SERVICE_TOKEN) {
    throw new Error('Face recognition service configuration is missing.');
  }

  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    throw new Error('Invalid face image.');
  }

  const formData = new FormData();

  const imageBlob = new Blob([imageBuffer], {
    type: 'image/jpeg'
  });

  formData.append('image', imageBlob, filename);

  const response = await fetch(
    `${FACE_SERVICE_URL}/internal/extract-embedding`,
    {
      method: 'POST',
      headers: {
        'X-Service-Token': FACE_SERVICE_TOKEN
      },
      body: formData,
      signal: AbortSignal.timeout(30000)
    }
  );

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(
      result.message || 'Face extraction failed.'
    );
  }

  if (
    !Array.isArray(result.embedding) ||
    result.embedding.length !== 512 ||
    !result.embedding.every(
      value => Number.isFinite(value)
    )
  ) {
    throw new Error('Invalid face embedding received.');
  }

  return result.embedding;
};
