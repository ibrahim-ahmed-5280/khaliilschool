-- CreateEnum
CREATE TYPE "ExamSchemeMode" AS ENUM ('FOUR_EXAMS', 'FIVE_EXAMS');

-- CreateEnum
CREATE TYPE "ExamType" AS ENUM (
  'MONTHLY_1',
  'MONTHLY_2',
  'TERM',
  'MONTHLY_3',
  'FINAL',
  'EXAM_1',
  'EXAM_2',
  'EXAM_3',
  'EXAM_4'
);

-- AlterTable
ALTER TABLE "Exam"
ADD COLUMN "schemeId" TEXT,
ADD COLUMN "examType" "ExamType",
ADD COLUMN "weightPercent" INTEGER;

-- CreateTable
CREATE TABLE "ExamScheme" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "mode" "ExamSchemeMode" NOT NULL,
  "weights" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ExamScheme_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Exam_tenantId_academicYearId_examType_key"
ON "Exam"("tenantId", "academicYearId", "examType");

-- CreateIndex
CREATE UNIQUE INDEX "ExamScheme_academicYearId_key" ON "ExamScheme"("academicYearId");

-- CreateIndex
CREATE INDEX "ExamScheme_tenantId_academicYearId_idx" ON "ExamScheme"("tenantId", "academicYearId");

-- AddForeignKey
ALTER TABLE "Exam"
ADD CONSTRAINT "Exam_schemeId_fkey"
FOREIGN KEY ("schemeId") REFERENCES "ExamScheme"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamScheme"
ADD CONSTRAINT "ExamScheme_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamScheme"
ADD CONSTRAINT "ExamScheme_academicYearId_fkey"
FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
