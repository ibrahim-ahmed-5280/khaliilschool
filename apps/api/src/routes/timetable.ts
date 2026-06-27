import { PlatformRole, Prisma, TenantRole, Weekday } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { requireAuth, requireTenantRole, type AuthRequest } from '../middleware/auth.js';

export const timetableRouter = Router();

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

const createPeriodSchema = z.object({
  branchId: z.string().cuid().optional(),
  name: z.string().min(2),
  startsAt: z.string().regex(timePattern),
  endsAt: z.string().regex(timePattern),
  sortOrder: z.number().int().positive().optional(),
});

const createEntrySchema = z.object({
  classRoomId: z.string().cuid(),
  subjectId: z.string().cuid(),
  teacherId: z.string().cuid(),
  periodId: z.string().cuid(),
  weekday: z.nativeEnum(Weekday),
  academicYearId: z.string().cuid(),
});

type BranchScope = {
  branchId?: string;
  isRestricted: boolean;
};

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

function toMinutes(timeValue: string) {
  const [hours, minutes] = timeValue.split(':').map((part) => Number(part));
  return hours * 60 + minutes;
}

function overlaps(startA: string, endA: string, startB: string, endB: string) {
  const aStart = toMinutes(startA);
  const aEnd = toMinutes(endA);
  const bStart = toMinutes(startB);
  const bEnd = toMinutes(endB);
  return aStart < bEnd && bStart < aEnd;
}

function isPrismaUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

timetableRouter.get(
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
    if (!scope.branchId) {
      res.status(400).json({ error: 'branchId required for timetable scope' });
      return;
    }

    const whereBranch = { tenantId, branchId: scope.branchId };
    const [years, classes, subjects, teachers, periods, entries] = await Promise.all([
      prisma.academicYear.findMany({
        where: { tenantId },
        orderBy: [{ isCurrent: 'desc' }, { startsAt: 'desc' }],
      }),
      prisma.classRoom.findMany({
        where: whereBranch,
        include: { level: { select: { id: true, name: true } } },
        orderBy: [{ name: 'asc' }],
      }),
      prisma.subject.findMany({
        where: { tenantId },
        orderBy: [{ name: 'asc' }],
      }),
      prisma.teacher.findMany({
        where: whereBranch,
        select: { id: true, firstName: true, lastName: true, staffNo: true, status: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      prisma.timetablePeriod.findMany({
        where: whereBranch,
        orderBy: [{ sortOrder: 'asc' }, { startsAt: 'asc' }],
      }),
      prisma.timetableEntry.findMany({
        where: whereBranch,
        include: {
          classRoom: { select: { id: true, name: true, roomNumber: true, level: { select: { id: true, name: true } } } },
          subject: { select: { id: true, name: true, code: true } },
          teacher: { select: { id: true, firstName: true, lastName: true, staffNo: true } },
          period: { select: { id: true, name: true, startsAt: true, endsAt: true, sortOrder: true } },
          academicYear: { select: { id: true, name: true, isCurrent: true } },
        },
        orderBy: [{ weekday: 'asc' }, { period: { sortOrder: 'asc' } }],
      }),
    ]);

    res.json({
      branchScopeId: scope.branchId,
      years,
      classes,
      subjects,
      teachers,
      periods,
      entries,
    });
  }
);

timetableRouter.post(
  '/periods',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = createPeriodSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    if (toMinutes(parsed.data.endsAt) <= toMinutes(parsed.data.startsAt)) {
      res.status(400).json({ error: 'Period end time must be after start time' });
      return;
    }

    const scope = resolveBranchScope(req, parsed.data.branchId);
    if (!scope.branchId) {
      res.status(400).json({ error: 'branchId required for timetable period' });
      return;
    }

    const existingPeriods = await prisma.timetablePeriod.findMany({
      where: { tenantId, branchId: scope.branchId },
      select: { id: true, startsAt: true, endsAt: true },
    });

    const overlapping = existingPeriods.some((period) =>
      overlaps(period.startsAt, period.endsAt, parsed.data.startsAt, parsed.data.endsAt)
    );
    if (overlapping) {
      res.status(409).json({ error: 'Period time overlaps with an existing period' });
      return;
    }

    try {
      const period = await prisma.timetablePeriod.create({
        data: {
          tenantId,
          branchId: scope.branchId,
          name: parsed.data.name.trim(),
          startsAt: parsed.data.startsAt,
          endsAt: parsed.data.endsAt,
          sortOrder: parsed.data.sortOrder ?? existingPeriods.length + 1,
        },
      });
      res.status(201).json({ period });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Period name already exists in this branch' });
        return;
      }
      throw error;
    }
  }
);

timetableRouter.delete(
  '/periods/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const scope = resolveBranchScope(req);
    const period = await prisma.timetablePeriod.findFirst({
      where: {
        id: req.params.id,
        tenantId,
        ...(scope.isRestricted && scope.branchId ? { branchId: scope.branchId } : {}),
      },
      select: { id: true },
    });
    if (!period) {
      res.status(404).json({ error: 'Period not found' });
      return;
    }

    await prisma.timetablePeriod.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

timetableRouter.post(
  '/entries',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = createEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const scope = resolveBranchScope(req);
    const classRoom = await prisma.classRoom.findFirst({
      where: {
        id: parsed.data.classRoomId,
        tenantId,
        ...(scope.isRestricted && scope.branchId ? { branchId: scope.branchId } : {}),
      },
      select: { id: true, branchId: true, academicYearId: true, roomNumber: true },
    });
    if (!classRoom) {
      res.status(404).json({ error: 'Class not found in scope' });
      return;
    }

    const period = await prisma.timetablePeriod.findFirst({
      where: { id: parsed.data.periodId, tenantId, branchId: classRoom.branchId },
      select: { id: true },
    });
    if (!period) {
      res.status(400).json({ error: 'Invalid period for this branch' });
      return;
    }

    const teacher = await prisma.teacher.findFirst({
      where: { id: parsed.data.teacherId, tenantId, branchId: classRoom.branchId },
      select: { id: true },
    });
    if (!teacher) {
      res.status(400).json({ error: 'Invalid teacher for this branch' });
      return;
    }

    const subject = await prisma.subject.findFirst({
      where: { id: parsed.data.subjectId, tenantId },
      select: { id: true },
    });
    if (!subject) {
      res.status(400).json({ error: 'Invalid subject' });
      return;
    }

    const year = await prisma.academicYear.findFirst({
      where: { id: parsed.data.academicYearId, tenantId },
      select: { id: true },
    });
    if (!year) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }

    const classConflict = await prisma.timetableEntry.findFirst({
      where: {
        tenantId,
        branchId: classRoom.branchId,
        academicYearId: parsed.data.academicYearId,
        classRoomId: parsed.data.classRoomId,
        weekday: parsed.data.weekday,
        periodId: parsed.data.periodId,
      },
      select: { id: true },
    });
    if (classConflict) {
      res.status(409).json({ error: 'Class already has a lesson in this weekday and period' });
      return;
    }

    const teacherConflict = await prisma.timetableEntry.findFirst({
      where: {
        tenantId,
        branchId: classRoom.branchId,
        academicYearId: parsed.data.academicYearId,
        teacherId: parsed.data.teacherId,
        weekday: parsed.data.weekday,
        periodId: parsed.data.periodId,
      },
      select: { id: true },
    });
    if (teacherConflict) {
      res.status(409).json({ error: 'Teacher already has a lesson in this weekday and period' });
      return;
    }

    if (classRoom.roomNumber) {
      const roomConflict = await prisma.timetableEntry.findFirst({
        where: {
          tenantId,
          branchId: classRoom.branchId,
          academicYearId: parsed.data.academicYearId,
          weekday: parsed.data.weekday,
          periodId: parsed.data.periodId,
          classRoom: {
            roomNumber: classRoom.roomNumber,
          },
          classRoomId: { not: classRoom.id },
        },
        include: {
          classRoom: { select: { name: true } },
        },
      });
      if (roomConflict) {
        res.status(409).json({
          error: `Room ${classRoom.roomNumber} is already used by ${roomConflict.classRoom.name} in this period`,
        });
        return;
      }
    }

    try {
      const entry = await prisma.timetableEntry.create({
        data: {
          tenantId,
          branchId: classRoom.branchId,
          academicYearId: parsed.data.academicYearId,
          classRoomId: parsed.data.classRoomId,
          subjectId: parsed.data.subjectId,
          teacherId: parsed.data.teacherId,
          periodId: parsed.data.periodId,
          weekday: parsed.data.weekday,
        },
      });
      res.status(201).json({ entry });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Timetable conflict detected for class or teacher' });
        return;
      }
      throw error;
    }
  }
);

timetableRouter.delete(
  '/entries/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const scope = resolveBranchScope(req);
    const entry = await prisma.timetableEntry.findFirst({
      where: {
        id: req.params.id,
        tenantId,
        ...(scope.isRestricted && scope.branchId ? { branchId: scope.branchId } : {}),
      },
      select: { id: true },
    });
    if (!entry) {
      res.status(404).json({ error: 'Timetable entry not found' });
      return;
    }

    await prisma.timetableEntry.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);
