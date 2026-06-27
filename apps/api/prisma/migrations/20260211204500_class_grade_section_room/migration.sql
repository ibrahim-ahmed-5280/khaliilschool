-- CreateEnum
CREATE TYPE "SchoolGrade" AS ENUM ('G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'F1', 'F2', 'F3', 'F4');

-- Drop old class identity and homeroom relation
DROP INDEX IF EXISTS "ClassRoom_tenantId_branchId_academicYearId_levelId_name_key";
ALTER TABLE "ClassRoom" DROP CONSTRAINT IF EXISTS "ClassRoom_homeroomTeacherId_fkey";
ALTER TABLE "ClassRoom" DROP COLUMN IF EXISTS "homeroomTeacherId";

-- Add Somalia-friendly class structure fields
ALTER TABLE "ClassRoom"
  ADD COLUMN "gradeCode" "SchoolGrade" NOT NULL DEFAULT 'G1',
  ADD COLUMN "section" TEXT,
  ADD COLUMN "roomNumber" TEXT;

ALTER TABLE "ClassRoom" ALTER COLUMN "gradeCode" DROP DEFAULT;

-- Replace branch index with academic-year scoped index
DROP INDEX IF EXISTS "ClassRoom_tenantId_branchId_idx";
CREATE INDEX "ClassRoom_tenantId_branchId_academicYearId_idx"
  ON "ClassRoom"("tenantId", "branchId", "academicYearId");

-- Unique constraints for class identity and room assignment in each academic year
CREATE UNIQUE INDEX "ClassRoom_tenantId_branchId_academicYearId_gradeCode_section_key"
  ON "ClassRoom"("tenantId", "branchId", "academicYearId", "gradeCode", "section");

CREATE UNIQUE INDEX "ClassRoom_tenantId_branchId_academicYearId_roomNumber_key"
  ON "ClassRoom"("tenantId", "branchId", "academicYearId", "roomNumber");
