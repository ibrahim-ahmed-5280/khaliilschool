DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'TimetableEntry_tenantId_branchId_academicYearId_classRoomId_wee'
  ) THEN
    ALTER INDEX "TimetableEntry_tenantId_branchId_academicYearId_classRoomId_wee"
      RENAME TO "TimetableEntry_tenantId_branchId_academicYearId_classRoomId_key";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'TimetableEntry_tenantId_branchId_academicYearId_teacherId_weekd'
  ) THEN
    ALTER INDEX "TimetableEntry_tenantId_branchId_academicYearId_teacherId_weekd"
      RENAME TO "TimetableEntry_tenantId_branchId_academicYearId_teacherId_w_key";
  END IF;
END $$;
