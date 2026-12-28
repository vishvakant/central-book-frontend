/*
  Warnings:

  - You are about to drop the column `rollNumber` on the `Student` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "FaceRegistrationStatus" AS ENUM ('NOT_REGISTERED', 'PENDING', 'APPROVED', 'REJECTED');

-- DropIndex
DROP INDEX "Student_rollNumber_key";

-- AlterTable
ALTER TABLE "Student" DROP COLUMN "rollNumber",
ADD COLUMN     "faceDescriptor" TEXT,
ADD COLUMN     "faceRegisteredAt" TIMESTAMP(3),
ADD COLUMN     "faceRegistrationStatus" "FaceRegistrationStatus" NOT NULL DEFAULT 'NOT_REGISTERED',
ADD COLUMN     "pendingFaceDescriptor" TEXT;
