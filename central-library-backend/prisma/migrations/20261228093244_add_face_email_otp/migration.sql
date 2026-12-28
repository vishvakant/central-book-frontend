-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "faceOtpAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "faceOtpExpiresAt" TIMESTAMP(3),
ADD COLUMN     "faceOtpHash" TEXT,
ADD COLUMN     "faceOtpLastSentAt" TIMESTAMP(3);
