import { Router } from 'express';
import { Prisma, PlatformRole, SchoolGrade, TenantRole } from '@prisma/client';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { requireAuth, requireTenantRole, type AuthRequest } from '../middleware/auth.js';

export const academicsRouter = Router();

const createClassLevelSchema = z.object({
  name: z.string().min(2),
  sortOrder: z.number().int().optional(),
});

const updateClassLevelSchema = z.object({
  name: z.string().min(2).optional(),
  sortOrder: z.number().int().nullable().optional(),
});

const gradeCodeSchema = z.enum(['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'F1', 'F2', 'F3', 'F4']);

const createClassSchema = z.object({
  branchId: z.string().cuid().optional(),
  academicYearId: z.string().cuid(),
  gradeCode: gradeCodeSchema,
  section: z.string().max(3).nullable().optional(),
  roomNumber: z.string().max(20).nullable().optional(),
  capacity: z.number().int().positive().optional(),
});

const updateClassSchema = z.object({
  branchId: z.string().cuid().optional(),
  academicYearId: z.string().cuid().optional(),
  gradeCode: gradeCodeSchema.optional(),
  section: z.string().max(3).nullable().optional(),
  roomNumber: z.string().max(20).nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
});

const createSubjectSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
});

const updateSubjectSchema = z.object({
  name: z.string().min(2).optional(),
  code: z.string().min(2).optional(),
});

const createAssignmentSchema = z.object({
  teacherId: z.string().cuid(),
  subjectId: z.string().cuid(),
  classRoomId: z.string().cuid(),
  academicYearId: z.string().cuid().optional(),
});

const promotionPreviewSchema = z.object({
  branchId: z.string().cuid().optional(),
  sourceAcademicYearId: z.string().cuid(),
  targetAcademicYearId: z.string().cuid(),
});

const promotionExecuteSchema = promotionPreviewSchema.extend({
  createMissingClasses: z.boolean().optional(),
});

type BranchScope = {
  branchId?: string;
  isRestricted: boolean;
};

const gradeLevelMap: Record<SchoolGrade, { levelName: string; levelSort: number }> = {
  G1: { levelName: 'Hoose', levelSort: 1 },
  G2: { levelName: 'Hoose', levelSort: 1 },
  G3: { levelName: 'Hoose', levelSort: 1 },
  G4: { levelName: 'Hoose', levelSort: 1 },
  G5: { levelName: 'Dhexe', levelSort: 2 },
  G6: { levelName: 'Dhexe', levelSort: 2 },
  G7: { levelName: 'Dhexe', levelSort: 2 },
  G8: { levelName: 'Dhexe', levelSort: 2 },
  F1: { levelName: 'Sare', levelSort: 3 },
  F2: { levelName: 'Sare', levelSort: 3 },
  F3: { levelName: 'Sare', levelSort: 3 },
  F4: { levelName: 'Sare', levelSort: 3 },
};

const gradePromotionMap: Partial<Record<SchoolGrade, SchoolGrade>> = {
  G1: 'G2',
  G2: 'G3',
  G3: 'G4',
  G4: 'G5',
  G5: 'G6',
  G6: 'G7',
  G7: 'G8',
  G8: 'F1',
  F1: 'F2',
  F2: 'F3',
  F3: 'F4',
};

function gradeLabel(gradeCode: SchoolGrade) {
  if (gradeCode.startsWith('G')) {
    return `Grade ${gradeCode.slice(1)}`;
  }
  return gradeCode;
}

function normalizeSection(section?: string | null) {
  if (!section || !section.trim()) {
    return null;
  }
  const normalized = section.trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

function normalizeRoomNumber(roomNumber?: string | null) {
  if (!roomNumber || !roomNumber.trim()) {
    return null;
  }
  return roomNumber.trim().toUpperCase();
}

function buildClassName(gradeCode: SchoolGrade, section?: string | null) {
  const label = gradeLabel(gradeCode);
  return section ? `${label} ${section}` : label;
}

function getPromotedGrade(gradeCode: SchoolGrade) {
  return gradePromotionMap[gradeCode] ?? null;
}

function classCompositeKey(gradeCode: SchoolGrade, section?: string | null) {
  return `${gradeCode}::${section ?? ''}`;
}

function parseCuid(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const result = z.string().cuid().safeParse(value);
  return result.success ? result.data : undefined;
}

function resolveBranchScope(req: AuthRequest, requestedBranchId?: string): BranchScope {
  const auth = req.auth;
  if (!auth) return { branchId: requestedBranchId, isRestricted: false };

  const isSuperAdmin = auth.platformRoles.includes(PlatformRole.SUPER_ADMIN);
  const isSchoolAdmin = auth.tenantRoles.includes(TenantRole.SCHOOL_ADMIN);
  const hasBranchAdminRole = auth.tenantRoles.includes(TenantRole.BRANCH_ADMIN);
  const isRestricted = hasBranchAdminRole && !isSchoolAdmin && !isSuperAdmin;

  if (isRestricted) {
    return { branchId: auth.branchId ?? undefined, isRestricted: true };
  }

  return { branchId: requestedBranchId ?? auth.branchId ?? undefined, isRestricted: false };
}

async function ensureBranchInTenant(tenantId: string, branchId: string) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, tenantId },
    select: { id: true },
  });
  return Boolean(branch);
}

async function ensureAcademicYearInTenant(tenantId: string, academicYearId: string) {
  const year = await prisma.academicYear.findFirst({
    where: { id: academicYearId, tenantId },
    select: { id: true },
  });
  return Boolean(year);
}

async function ensureSomaliLevelInTenant(tenantId: string, gradeCode: SchoolGrade) {
  const mapping = gradeLevelMap[gradeCode];
  return prisma.classLevel.upsert({
    where: {
      tenantId_name: { tenantId, name: mapping.levelName },
    },
    update: { sortOrder: mapping.levelSort },
    create: {
      tenantId,
      name: mapping.levelName,
      sortOrder: mapping.levelSort,
    },
    select: { id: true, name: true, sortOrder: true },
  });
}

async function ensureSubjectInTenant(tenantId: string, subjectId: string) {
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, tenantId },
    select: { id: true },
  });
  return Boolean(subject);
}

async function ensureTeacherInScope(tenantId: string, teacherId: string, branchId?: string) {
  const teacher = await prisma.teacher.findFirst({
    where: {
      id: teacherId,
      tenantId,
      ...(branchId ? { branchId } : {}),
    },
    select: { id: true },
  });
  return Boolean(teacher);
}

async function buildPromotionPlan({
  tenantId,
  branchId,
  sourceAcademicYearId,
  targetAcademicYearId,
}: {
  tenantId: string;
  branchId: string;
  sourceAcademicYearId: string;
  targetAcademicYearId: string;
}) {
  const [sourceClasses, targetClasses, sourceEnrollments] = await Promise.all([
    prisma.classRoom.findMany({
      where: {
        tenantId,
        branchId,
        academicYearId: sourceAcademicYearId,
      },
      select: {
        id: true,
        name: true,
        gradeCode: true,
        section: true,
        roomNumber: true,
        capacity: true,
      },
      orderBy: [{ gradeCode: 'asc' }, { section: 'asc' }],
    }),
    prisma.classRoom.findMany({
      where: {
        tenantId,
        branchId,
        academicYearId: targetAcademicYearId,
      },
      select: {
        id: true,
        name: true,
        gradeCode: true,
        section: true,
      },
      orderBy: [{ gradeCode: 'asc' }, { section: 'asc' }],
    }),
    prisma.enrollment.findMany({
      where: {
        academicYearId: sourceAcademicYearId,
        status: 'ACTIVE',
        classRoom: {
          tenantId,
          branchId,
          academicYearId: sourceAcademicYearId,
        },
      },
      include: {
        student: { select: { id: true, admissionNo: true, firstName: true, lastName: true } },
        classRoom: { select: { id: true, name: true, gradeCode: true, section: true } },
      },
    }),
  ]);

  const sourceClassById = new Map(sourceClasses.map((item) => [item.id, item]));
  const targetClassByKey = new Map(
    targetClasses.map((item) => [classCompositeKey(item.gradeCode, item.section), item])
  );

  const classPlans = sourceClasses.map((sourceClass) => {
    const promotedGrade = getPromotedGrade(sourceClass.gradeCode);
    if (!promotedGrade) {
      return {
        sourceClass,
        action: 'GRADUATE' as const,
        targetGradeCode: null,
        targetSection: null,
        existingTargetClass: null,
        createNeeded: false,
      };
    }

    const targetSection = sourceClass.section ?? null;
    const targetKey = classCompositeKey(promotedGrade, targetSection);
    const existingTargetClass = targetClassByKey.get(targetKey) ?? null;

    return {
      sourceClass,
      action: 'PROMOTE' as const,
      targetGradeCode: promotedGrade,
      targetSection,
      existingTargetClass,
      createNeeded: !existingTargetClass,
    };
  });

  const sourceStudentIds = Array.from(new Set(sourceEnrollments.map((item) => item.studentId)));
  const alreadyInTargetYear = sourceStudentIds.length
    ? await prisma.enrollment.findMany({
        where: {
          academicYearId: targetAcademicYearId,
          studentId: { in: sourceStudentIds },
        },
        select: { studentId: true },
      })
    : [];
  const targetStudentSet = new Set(alreadyInTargetYear.map((item) => item.studentId));

  const classPlanBySourceClassId = new Map(classPlans.map((item) => [item.sourceClass.id, item]));

  const studentPlans = sourceEnrollments.map((enrollment) => {
    const classPlan = classPlanBySourceClassId.get(enrollment.classRoomId);
    if (!classPlan || classPlan.action === 'GRADUATE') {
      return {
        enrollmentId: enrollment.id,
        student: enrollment.student,
        sourceClass: enrollment.classRoom,
        action: 'GRADUATE' as const,
        targetGradeCode: null,
        targetSection: null,
        targetClassId: null,
      };
    }

    const targetKey = classCompositeKey(classPlan.targetGradeCode as SchoolGrade, classPlan.targetSection);
    const existingTargetClass = targetClassByKey.get(targetKey) ?? classPlan.existingTargetClass;

    if (targetStudentSet.has(enrollment.studentId)) {
      return {
        enrollmentId: enrollment.id,
        student: enrollment.student,
        sourceClass: enrollment.classRoom,
        action: 'SKIP_ALREADY_ENROLLED' as const,
        targetGradeCode: classPlan.targetGradeCode,
        targetSection: classPlan.targetSection,
        targetClassId: existingTargetClass?.id ?? null,
      };
    }

    return {
      enrollmentId: enrollment.id,
      student: enrollment.student,
      sourceClass: enrollment.classRoom,
      action: 'PROMOTE' as const,
      targetGradeCode: classPlan.targetGradeCode,
      targetSection: classPlan.targetSection,
      targetClassId: existingTargetClass?.id ?? null,
    };
  });

  return {
    sourceClasses,
    targetClasses,
    sourceEnrollments,
    classPlans,
    studentPlans,
    summary: {
      sourceClasses: sourceClasses.length,
      targetClasses: targetClasses.length,
      missingTargetClasses: classPlans.filter((item) => item.action === 'PROMOTE' && item.createNeeded).length,
      totalStudents: studentPlans.length,
      promotableStudents: studentPlans.filter((item) => item.action === 'PROMOTE').length,
      graduatingStudents: studentPlans.filter((item) => item.action === 'GRADUATE').length,
      skippedAlreadyEnrolled: studentPlans.filter((item) => item.action === 'SKIP_ALREADY_ENROLLED').length,
    },
  };
}

function isPrismaUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function getPrismaUniqueTarget(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return [];
  }
  const target = (error.meta as { target?: string[] } | undefined)?.target;
  return Array.isArray(target) ? target : [];
}

academicsRouter.get(
  '/meta',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const queryBranchId = parseCuid(req.query.branchId);
    const scope = resolveBranchScope(req, queryBranchId);
    if (scope.isRestricted && !scope.branchId) {
      res.status(400).json({ error: 'No branch selected for current user' });
      return;
    }
    const { branchId } = scope;

    const whereClass = {
      tenantId,
      ...(branchId ? { branchId } : {}),
    };

    const whereTeacher = {
      tenantId,
      ...(branchId ? { branchId } : {}),
    };

    const [years, levels, classes, subjects, teachers, assignments] = await Promise.all([
      prisma.academicYear.findMany({
        where: { tenantId },
        orderBy: [{ isCurrent: 'desc' }, { startsAt: 'desc' }],
      }),
      prisma.classLevel.findMany({
        where: { tenantId },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      prisma.classRoom.findMany({
        where: whereClass,
        include: {
          level: { select: { id: true, name: true } },
          academicYear: { select: { id: true, name: true, isCurrent: true } },
        },
        orderBy: [{ academicYear: { startsAt: 'desc' } }, { gradeCode: 'asc' }, { section: 'asc' }],
      }),
      prisma.subject.findMany({
        where: { tenantId },
        include: { level: { select: { id: true, name: true } } },
        orderBy: [{ name: 'asc' }],
      }),
      prisma.teacher.findMany({
        where: whereTeacher,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          staffNo: true,
          branchId: true,
          status: true,
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      prisma.teacherAssignment.findMany({
        where: {
          classRoom: whereClass,
        },
        include: {
          teacher: { select: { id: true, firstName: true, lastName: true, staffNo: true } },
          subject: { select: { id: true, name: true, code: true } },
          classRoom: { select: { id: true, name: true, branchId: true } },
          academicYear: { select: { id: true, name: true, isCurrent: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
      }),
    ]);

    res.json({
      branchScopeId: branchId ?? null,
      years,
      levels,
      classes,
      subjects,
      teachers,
      assignments,
    });
  }
);

academicsRouter.post(
  '/class-levels',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = createClassLevelSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    try {
      const level = await prisma.classLevel.create({
        data: {
          tenantId,
          name: parsed.data.name.trim(),
          sortOrder: parsed.data.sortOrder,
        },
      });
      res.status(201).json({ level });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Class level with this name already exists' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.patch(
  '/class-levels/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = updateClassLevelSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const existing = await prisma.classLevel.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Class level not found' });
      return;
    }

    try {
      const level = await prisma.classLevel.update({
        where: { id: req.params.id },
        data: {
          ...(parsed.data.name ? { name: parsed.data.name.trim() } : {}),
          ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
        },
      });
      res.json({ level });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Class level with this name already exists' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.delete(
  '/class-levels/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const existing = await prisma.classLevel.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Class level not found' });
      return;
    }

    await prisma.classLevel.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

academicsRouter.post(
  '/classes',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = createClassSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const { branchId } = resolveBranchScope(req, parsed.data.branchId);
    if (!branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const normalizedSection = normalizeSection(parsed.data.section);
    if (parsed.data.section && !normalizedSection) {
      res.status(400).json({ error: 'Section must be letters A-Z (max 3 characters)' });
      return;
    }
    const normalizedRoomNumber = normalizeRoomNumber(parsed.data.roomNumber);

    const [branchExists, yearExists, level] = await Promise.all([
      ensureBranchInTenant(tenantId, branchId),
      ensureAcademicYearInTenant(tenantId, parsed.data.academicYearId),
      ensureSomaliLevelInTenant(tenantId, parsed.data.gradeCode),
    ]);

    if (!branchExists) {
      res.status(400).json({ error: 'Invalid branch' });
      return;
    }
    if (!yearExists) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }

    try {
      const classRoom = await prisma.classRoom.create({
        data: {
          tenantId,
          branchId,
          academicYearId: parsed.data.academicYearId,
          levelId: level.id,
          gradeCode: parsed.data.gradeCode,
          section: normalizedSection,
          roomNumber: normalizedRoomNumber,
          name: buildClassName(parsed.data.gradeCode, normalizedSection),
          capacity: parsed.data.capacity,
        },
      });
      res.status(201).json({ classRoom });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const target = getPrismaUniqueTarget(error);
        if (target.includes('roomNumber')) {
          res.status(409).json({ error: 'Room number already assigned in this branch and academic year' });
          return;
        }
        if (target.includes('gradeCode')) {
          res
            .status(409)
            .json({ error: 'Class already exists for this grade and section in this branch and academic year' });
          return;
        }
        res.status(409).json({ error: 'Class already exists for this branch and academic year' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.patch(
  '/classes/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = updateClassSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const requestedBranchId = parsed.data.branchId;
    const branchScope = resolveBranchScope(req, requestedBranchId);
    if (branchScope.isRestricted && !branchScope.branchId) {
      res.status(400).json({ error: 'No branch selected for current user' });
      return;
    }
    const existing = await prisma.classRoom.findFirst({
      where: {
        id: req.params.id,
        tenantId,
        ...(branchScope.isRestricted && branchScope.branchId ? { branchId: branchScope.branchId } : {}),
      },
      select: { id: true, branchId: true, academicYearId: true, gradeCode: true, section: true, roomNumber: true },
    });

    if (!existing) {
      res.status(404).json({ error: 'Class not found' });
      return;
    }

    const nextBranchId = branchScope.isRestricted ? branchScope.branchId : requestedBranchId ?? existing.branchId;
    if (!nextBranchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const nextAcademicYearId = parsed.data.academicYearId ?? existing.academicYearId;
    const nextGradeCode = parsed.data.gradeCode ?? existing.gradeCode;
    const nextSection =
      parsed.data.section === undefined ? existing.section : normalizeSection(parsed.data.section);
    const nextRoomNumber =
      parsed.data.roomNumber === undefined ? existing.roomNumber : normalizeRoomNumber(parsed.data.roomNumber);

    if (parsed.data.section !== undefined && parsed.data.section && !nextSection) {
      res.status(400).json({ error: 'Section must be letters A-Z (max 3 characters)' });
      return;
    }

    if (parsed.data.academicYearId && parsed.data.academicYearId !== existing.academicYearId) {
      const [hasEnrollment, hasAssignment, hasTimetable] = await Promise.all([
        prisma.enrollment.findFirst({ where: { classRoomId: existing.id }, select: { id: true } }),
        prisma.teacherAssignment.findFirst({ where: { classRoomId: existing.id }, select: { id: true } }),
        prisma.timetableEntry.findFirst({ where: { classRoomId: existing.id }, select: { id: true } }),
      ]);
      if (hasEnrollment || hasAssignment || hasTimetable) {
        res.status(409).json({
          error:
            'This class already has historical records. Create a new class for the new academic year instead of moving this one.',
        });
        return;
      }
    }

    const [branchExists, yearExists, level] = await Promise.all([
      ensureBranchInTenant(tenantId, nextBranchId),
      ensureAcademicYearInTenant(tenantId, nextAcademicYearId),
      ensureSomaliLevelInTenant(tenantId, nextGradeCode),
    ]);

    if (!branchExists) {
      res.status(400).json({ error: 'Invalid branch' });
      return;
    }
    if (!yearExists) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }

    try {
      const classRoom = await prisma.classRoom.update({
        where: { id: req.params.id },
        data: {
          branchId: nextBranchId,
          academicYearId: nextAcademicYearId,
          levelId: level.id,
          gradeCode: nextGradeCode,
          section: nextSection,
          roomNumber: nextRoomNumber,
          name: buildClassName(nextGradeCode, nextSection),
          ...(parsed.data.capacity !== undefined ? { capacity: parsed.data.capacity } : {}),
        },
      });
      res.json({ classRoom });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const target = getPrismaUniqueTarget(error);
        if (target.includes('roomNumber')) {
          res.status(409).json({ error: 'Room number already assigned in this branch and academic year' });
          return;
        }
        if (target.includes('gradeCode')) {
          res
            .status(409)
            .json({ error: 'Class already exists for this grade and section in this branch and academic year' });
          return;
        }
        res.status(409).json({ error: 'Class already exists for this branch and academic year' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.delete(
  '/classes/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const branchScope = resolveBranchScope(req);
    if (branchScope.isRestricted && !branchScope.branchId) {
      res.status(400).json({ error: 'No branch selected for current user' });
      return;
    }
    const existing = await prisma.classRoom.findFirst({
      where: {
        id: req.params.id,
        tenantId,
        ...(branchScope.isRestricted && branchScope.branchId ? { branchId: branchScope.branchId } : {}),
      },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Class not found' });
      return;
    }

    await prisma.classRoom.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

academicsRouter.post(
  '/subjects',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = createSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const normalizedName = parsed.data.name.trim();
    const normalizedCode = parsed.data.code.trim().toUpperCase();
    const existingSubject = await prisma.subject.findFirst({
      where: {
        tenantId,
        name: { equals: normalizedName, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existingSubject) {
      res.status(409).json({ error: 'Subject already exists. Reuse the existing subject.' });
      return;
    }

    try {
      const subject = await prisma.subject.create({
        data: {
          tenantId,
          name: normalizedName,
          code: normalizedCode,
          levelId: null,
        },
      });
      res.status(201).json({ subject });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Subject code already exists' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.patch(
  '/subjects/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = updateSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const existing = await prisma.subject.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }

    const normalizedName = parsed.data.name?.trim();
    if (normalizedName) {
      const duplicateByName = await prisma.subject.findFirst({
        where: {
          tenantId,
          id: { not: req.params.id },
          name: { equals: normalizedName, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicateByName) {
        res.status(409).json({ error: 'Subject already exists. Reuse the existing subject.' });
        return;
      }
    }

    try {
      const subject = await prisma.subject.update({
        where: { id: req.params.id },
        data: {
          ...(normalizedName ? { name: normalizedName } : {}),
          ...(parsed.data.code ? { code: parsed.data.code.trim().toUpperCase() } : {}),
          levelId: null,
        },
      });
      res.json({ subject });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Subject code already exists' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.delete(
  '/subjects/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const existing = await prisma.subject.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }

    await prisma.subject.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

academicsRouter.post(
  '/assignments',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = createAssignmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const branchScope = resolveBranchScope(req);
    if (branchScope.isRestricted && !branchScope.branchId) {
      res.status(400).json({ error: 'No branch selected for current user' });
      return;
    }
    const classRoom = await prisma.classRoom.findFirst({
      where: {
        id: parsed.data.classRoomId,
        tenantId,
        ...(branchScope.isRestricted && branchScope.branchId ? { branchId: branchScope.branchId } : {}),
      },
      select: { id: true, branchId: true, academicYearId: true },
    });

    if (!classRoom) {
      res.status(404).json({ error: 'Class not found in current scope' });
      return;
    }

    const assignmentYearId = parsed.data.academicYearId ?? classRoom.academicYearId;
    const [teacherExists, subjectExists, yearExists] = await Promise.all([
      ensureTeacherInScope(tenantId, parsed.data.teacherId, classRoom.branchId),
      ensureSubjectInTenant(tenantId, parsed.data.subjectId),
      ensureAcademicYearInTenant(tenantId, assignmentYearId),
    ]);

    if (!teacherExists) {
      res.status(400).json({ error: 'Invalid teacher for this branch' });
      return;
    }
    if (!subjectExists) {
      res.status(400).json({ error: 'Invalid subject' });
      return;
    }
    if (!yearExists) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }

    try {
      const assignment = await prisma.teacherAssignment.create({
        data: {
          teacherId: parsed.data.teacherId,
          subjectId: parsed.data.subjectId,
          classRoomId: parsed.data.classRoomId,
          academicYearId: assignmentYearId,
        },
      });
      res.status(201).json({ assignment });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'This assignment already exists' });
        return;
      }
      throw error;
    }
  }
);

academicsRouter.delete(
  '/assignments/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const branchScope = resolveBranchScope(req);
    if (branchScope.isRestricted && !branchScope.branchId) {
      res.status(400).json({ error: 'No branch selected for current user' });
      return;
    }
    const existing = await prisma.teacherAssignment.findFirst({
      where: {
        id: req.params.id,
        classRoom: {
          tenantId,
          ...(branchScope.isRestricted && branchScope.branchId ? { branchId: branchScope.branchId } : {}),
        },
      },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Assignment not found' });
      return;
    }

    await prisma.teacherAssignment.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

academicsRouter.post(
  '/promotions/preview',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = promotionPreviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    if (parsed.data.sourceAcademicYearId === parsed.data.targetAcademicYearId) {
      res.status(400).json({ error: 'Source and target academic year cannot be the same' });
      return;
    }

    const { branchId } = resolveBranchScope(req, parsed.data.branchId);
    if (!branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const [branchExists, sourceYearExists, targetYearExists] = await Promise.all([
      ensureBranchInTenant(tenantId, branchId),
      ensureAcademicYearInTenant(tenantId, parsed.data.sourceAcademicYearId),
      ensureAcademicYearInTenant(tenantId, parsed.data.targetAcademicYearId),
    ]);

    if (!branchExists) {
      res.status(400).json({ error: 'Invalid branch' });
      return;
    }
    if (!sourceYearExists || !targetYearExists) {
      res.status(400).json({ error: 'Invalid source or target academic year' });
      return;
    }

    const plan = await buildPromotionPlan({
      tenantId,
      branchId,
      sourceAcademicYearId: parsed.data.sourceAcademicYearId,
      targetAcademicYearId: parsed.data.targetAcademicYearId,
    });

    res.json({
      branchId,
      summary: plan.summary,
      classPlans: plan.classPlans.map((item) => ({
        sourceClassId: item.sourceClass.id,
        sourceClassName: item.sourceClass.name,
        sourceGradeCode: item.sourceClass.gradeCode,
        sourceSection: item.sourceClass.section,
        action: item.action,
        targetGradeCode: item.targetGradeCode,
        targetSection: item.targetSection,
        targetClassId: item.existingTargetClass?.id ?? null,
        targetClassName: item.existingTargetClass?.name ?? null,
        createNeeded: item.createNeeded,
      })),
      studentPlans: plan.studentPlans.slice(0, 100).map((item) => ({
        enrollmentId: item.enrollmentId,
        studentId: item.student.id,
        admissionNo: item.student.admissionNo,
        studentName: `${item.student.firstName} ${item.student.lastName}`,
        sourceClassName: item.sourceClass.name,
        action: item.action,
        targetGradeCode: item.targetGradeCode,
        targetSection: item.targetSection,
        targetClassId: item.targetClassId,
      })),
      truncatedStudents: plan.studentPlans.length > 100,
    });
  }
);

academicsRouter.post(
  '/promotions/execute',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = promotionExecuteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    if (parsed.data.sourceAcademicYearId === parsed.data.targetAcademicYearId) {
      res.status(400).json({ error: 'Source and target academic year cannot be the same' });
      return;
    }

    const { branchId } = resolveBranchScope(req, parsed.data.branchId);
    if (!branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const [branchExists, sourceYearExists, targetYearExists] = await Promise.all([
      ensureBranchInTenant(tenantId, branchId),
      ensureAcademicYearInTenant(tenantId, parsed.data.sourceAcademicYearId),
      ensureAcademicYearInTenant(tenantId, parsed.data.targetAcademicYearId),
    ]);

    if (!branchExists) {
      res.status(400).json({ error: 'Invalid branch' });
      return;
    }
    if (!sourceYearExists || !targetYearExists) {
      res.status(400).json({ error: 'Invalid source or target academic year' });
      return;
    }

    const plan = await buildPromotionPlan({
      tenantId,
      branchId,
      sourceAcademicYearId: parsed.data.sourceAcademicYearId,
      targetAcademicYearId: parsed.data.targetAcademicYearId,
    });

    const createMissingClasses = parsed.data.createMissingClasses ?? true;

    const result = await prisma.$transaction(async (tx) => {
      const targetClassIdByKey = new Map<string, string>();
      for (const item of plan.classPlans) {
        if (item.action !== 'PROMOTE') continue;
        const key = classCompositeKey(item.targetGradeCode as SchoolGrade, item.targetSection);
        if (item.existingTargetClass) {
          targetClassIdByKey.set(key, item.existingTargetClass.id);
        }
      }

      let createdClasses = 0;

      if (createMissingClasses) {
        for (const item of plan.classPlans) {
          if (item.action !== 'PROMOTE' || !item.createNeeded) continue;
          const promotedGrade = item.targetGradeCode as SchoolGrade;
          const key = classCompositeKey(promotedGrade, item.targetSection);
          if (targetClassIdByKey.has(key)) continue;

          const levelMeta = gradeLevelMap[promotedGrade];
          const level = await tx.classLevel.upsert({
            where: {
              tenantId_name: { tenantId, name: levelMeta.levelName },
            },
            update: { sortOrder: levelMeta.levelSort },
            create: {
              tenantId,
              name: levelMeta.levelName,
              sortOrder: levelMeta.levelSort,
            },
            select: { id: true },
          });

          const existingTarget = await tx.classRoom.findFirst({
            where: {
              tenantId,
              branchId,
              academicYearId: parsed.data.targetAcademicYearId,
              gradeCode: promotedGrade,
              section: item.targetSection,
            },
            select: { id: true },
          });

          const createdClass =
            existingTarget ??
            (await tx.classRoom.create({
              data: {
                tenantId,
                branchId,
                academicYearId: parsed.data.targetAcademicYearId,
                levelId: level.id,
                gradeCode: promotedGrade,
                section: item.targetSection,
                roomNumber: null,
                name: buildClassName(promotedGrade, item.targetSection),
                capacity: item.sourceClass.capacity ?? null,
              },
              select: { id: true },
            }));

          targetClassIdByKey.set(key, createdClass.id);
          if (!existingTarget) {
            createdClasses += 1;
          }
        }
      }

      const promoteRows = plan.studentPlans.filter((item) => item.action === 'PROMOTE');
      const enrollmentCreates = promoteRows
        .map((item) => {
          const key = classCompositeKey(item.targetGradeCode as SchoolGrade, item.targetSection);
          const targetClassId = item.targetClassId ?? targetClassIdByKey.get(key);
          if (!targetClassId) return null;
          return {
            studentId: item.student.id,
            classRoomId: targetClassId,
            academicYearId: parsed.data.targetAcademicYearId,
            status: 'ACTIVE' as const,
            startDate: new Date(),
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (enrollmentCreates.length > 0) {
        await tx.enrollment.createMany({
          data: enrollmentCreates,
          skipDuplicates: true,
        });
      }

      const sourceEnrollmentIds = plan.studentPlans.map((item) => item.enrollmentId);
      if (sourceEnrollmentIds.length > 0) {
        await tx.enrollment.updateMany({
          where: { id: { in: sourceEnrollmentIds }, status: 'ACTIVE' },
          data: { status: 'COMPLETED', endDate: new Date() },
        });
      }

      return {
        createdClasses,
        promotedStudents: enrollmentCreates.length,
        graduatingStudents: plan.studentPlans.filter((item) => item.action === 'GRADUATE').length,
        skippedAlreadyEnrolled: plan.studentPlans.filter((item) => item.action === 'SKIP_ALREADY_ENROLLED').length,
      };
    });

    res.json({
      ok: true,
      summary: {
        ...plan.summary,
        ...result,
      },
    });
  }
);
