
const FACE_MATCH_THRESHOLD = 0.50;

export const isValidEmbedding = (embedding) => {
  return (
    Array.isArray(embedding) &&
    embedding.length === 512 &&
    embedding.every(
      value => Number.isFinite(value)
    )
  );
};

export const calculateCosineSimilarity = (first, second) => {
  if (!isValidEmbedding(first) || !isValidEmbedding(second)) {
    throw new Error('Invalid face embedding.');
  }

  let dotProduct = 0;
  let firstMagnitude = 0;
  let secondMagnitude = 0;

  for (let i = 0; i < first.length; i++) {
    dotProduct += first[i] * second[i];
    firstMagnitude += first[i] * first[i];
    secondMagnitude += second[i] * second[i];
  }

  if (firstMagnitude === 0 || secondMagnitude === 0) {
    throw new Error('Invalid zero face embedding.');
  }

  return dotProduct / (
    Math.sqrt(firstMagnitude) *
    Math.sqrt(secondMagnitude)
  );
};

export const isFaceMatch = (similarity) => {
  return (
    Number.isFinite(similarity) &&
    similarity >= FACE_MATCH_THRESHOLD
  );
};
