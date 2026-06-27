import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { requireAuth, requireTenantRole, type AuthRequest } from '../middleware/auth.js';
import { PlatformRole, TenantRole } from '@prisma/client';

export const branchesRouter = Router();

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

const csvEscape = (value: unknown) => {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
};

const toCsv = (headers: string[], rows: Array<Array<unknown>>) => {
  const headerLine = headers.map(csvEscape).join(',');
  const body = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  return `${headerLine}\n${body}`;
};

const createBranchSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
});

branchesRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId || !req.auth) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const scope = resolveBranchScope(req);
  const branches = await prisma.branch.findMany({
    where: {
      tenantId,
      ...(scope.isRestricted && scope.branchId ? { id: scope.branchId } : {}),
    },
  });
  res.json({ branches });
});

branchesRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId || !req.auth) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }

  const scope = resolveBranchScope(req);
  if (!scope.branchId) {
    res.status(400).json({ error: 'No branch selected for current user' });
    return;
  }

  const branch = await prisma.branch.findFirst({
    where: { id: scope.branchId, tenantId },
  });

  if (!branch) {
    res.status(404).json({ error: 'Branch not found' });
    return;
  }

  res.json({ branch });
});

branchesRouter.post('/', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const parsed = createBranchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }
  const branch = await prisma.branch.create({
    data: { tenantId, ...parsed.data },
  });
  res.status(201).json({ branch });
});

const updateBranchSchema = z.object({
  name: z.string().min(2).optional(),
  code: z.string().min(2).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  isActive: z.boolean().optional(),
});

branchesRouter.patch('/:id', requireAuth, async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  const auth = req.auth;
  if (!tenantId || !auth) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }

  const parsed = updateBranchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const isSuperAdmin = auth.platformRoles.includes(PlatformRole.SUPER_ADMIN);
  const isSchoolAdmin = auth.tenantRoles.includes(TenantRole.SCHOOL_ADMIN);
  const isBranchAdmin = auth.tenantRoles.includes(TenantRole.BRANCH_ADMIN) && auth.branchId === req.params.id;

  if (!isSuperAdmin && !isSchoolAdmin && !isBranchAdmin) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const branch = await prisma.branch.update({
    where: { id: req.params.id },
    data: parsed.data,
  });
  res.json({ branch });
});

branchesRouter.get(
  '/reports/summary',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const queryBranchId = parseCuid(req.query.branchId);
    const scope = resolveBranchScope(req, queryBranchId);
    if (!scope.branchId) {
      res.status(400).json({ error: 'branchId required for branch reports' });
      return;
    }

    const branch = await prisma.branch.findFirst({
      where: { id: scope.branchId, tenantId },
      select: { id: true, name: true, code: true, isActive: true },
    });
    if (!branch) {
      res.status(404).json({ error: 'Branch not found' });
      return;
    }

    const [classes, subjects, teachers, assignments, periods, timetableEntries, admissions, exams, invoices, paymentAgg] =
      await Promise.all([
        prisma.classRoom.count({ where: { tenantId, branchId: scope.branchId } }),
        prisma.subject.count({ where: { tenantId } }),
        prisma.teacher.count({ where: { tenantId, branchId: scope.branchId, status: 'ACTIVE' } }),
        prisma.teacherAssignment.count({ where: { classRoom: { tenantId, branchId: scope.branchId } } }),
        prisma.timetablePeriod.count({ where: { tenantId, branchId: scope.branchId } }),
        prisma.timetableEntry.count({ where: { tenantId, branchId: scope.branchId } }),
        prisma.admissionApplication.groupBy({
          by: ['status'],
          where: { tenantId, branchId: scope.branchId },
          _count: { status: true },
        }),
        prisma.exam.groupBy({
          by: ['status'],
          where: { tenantId, branchId: scope.branchId },
          _count: { status: true },
        }),
        prisma.invoice.findMany({
          where: { tenantId, branchId: scope.branchId },
          select: { total: true, status: true, dueDate: true },
        }),
        prisma.payment.aggregate({
          where: { tenantId, branchId: scope.branchId },
          _sum: { amount: true },
          _count: true,
        }),
      ]);

    const admissionsByStatus = {
      APPLIED: 0,
      REVIEWING: 0,
      APPROVED: 0,
      REJECTED: 0,
    };
    admissions.forEach((row) => {
      admissionsByStatus[row.status] = row._count.status;
    });

    const examsByStatus = {
      DRAFT: 0,
      PUBLISHED: 0,
      CLOSED: 0,
    };
    exams.forEach((row) => {
      examsByStatus[row.status] = row._count.status;
    });

    const invoicedTotal = invoices.reduce((sum, item) => sum + Number(item.total), 0);
    const collectedTotal = Number(paymentAgg._sum.amount ?? 0);
    const outstandingTotal = Math.max(0, invoicedTotal - collectedTotal);
    const overdueInvoices = invoices.filter(
      (item) =>
        (item.status === 'ISSUED' || item.status === 'PARTIAL') && item.dueDate.getTime() < Date.now()
    ).length;

    res.json({
      summary: {
        branch,
        academics: {
          classes,
          subjects,
          teachers,
          assignments,
          periods,
          timetableEntries,
        },
        admissions: admissionsByStatus,
        exams: examsByStatus,
        finance: {
          invoicedTotal,
          collectedTotal,
          outstandingTotal,
          paymentsCount: paymentAgg._count,
          overdueInvoices,
        },
      },
    });
  }
);

branchesRouter.get(
  '/reports/activity',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const queryBranchId = parseCuid(req.query.branchId);
    const scope = resolveBranchScope(req, queryBranchId);
    if (!scope.branchId) {
      res.status(400).json({ error: 'branchId required for branch reports' });
      return;
    }

    const [admissions, payments, timetableEntries, assignments, exams] = await Promise.all([
      prisma.admissionApplication.findMany({
        where: { tenantId, branchId: scope.branchId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          status: true,
          appliedAt: true,
        },
        orderBy: { appliedAt: 'desc' },
        take: 10,
      }),
      prisma.payment.findMany({
        where: { tenantId, branchId: scope.branchId },
        include: {
          invoice: {
            select: {
              id: true,
              student: { select: { admissionNo: true, firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { paidAt: 'desc' },
        take: 10,
      }),
      prisma.timetableEntry.findMany({
        where: { tenantId, branchId: scope.branchId },
        include: {
          classRoom: { select: { name: true } },
          subject: { select: { name: true, code: true } },
          teacher: { select: { firstName: true, lastName: true } },
          period: { select: { name: true, startsAt: true, endsAt: true } },
          academicYear: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.teacherAssignment.findMany({
        where: { classRoom: { tenantId, branchId: scope.branchId } },
        include: {
          teacher: { select: { firstName: true, lastName: true } },
          subject: { select: { name: true, code: true } },
          classRoom: { select: { name: true } },
          academicYear: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.exam.findMany({
        where: { tenantId, branchId: scope.branchId },
        include: { academicYear: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    res.json({
      activity: {
        admissions,
        payments,
        timetableEntries,
        assignments,
        exams,
      },
    });
  }
);

branchesRouter.get(
  '/reports/export',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const queryBranchId = parseCuid(req.query.branchId);
    const scope = resolveBranchScope(req, queryBranchId);
    if (!scope.branchId) {
      res.status(400).json({ error: 'branchId required for branch reports' });
      return;
    }

    const type = typeof req.query.type === 'string' ? req.query.type.toLowerCase() : 'timetable';
    const dateKey = new Date().toISOString().slice(0, 10);

    if (type === 'timetable') {
      const entries = await prisma.timetableEntry.findMany({
        where: { tenantId, branchId: scope.branchId },
        include: {
          classRoom: { select: { name: true, roomNumber: true } },
          subject: { select: { name: true, code: true } },
          teacher: { select: { firstName: true, lastName: true } },
          period: { select: { name: true, startsAt: true, endsAt: true, sortOrder: true } },
          academicYear: { select: { name: true } },
        },
        orderBy: [{ weekday: 'asc' }, { period: { sortOrder: 'asc' } }],
      });

      const csv = toCsv(
        ['Weekday', 'Period', 'Time', 'Class', 'Room', 'Subject', 'Teacher', 'Academic Year'],
        entries.map((item) => [
          item.weekday,
          item.period.name,
          `${item.period.startsAt}-${item.period.endsAt}`,
          item.classRoom.name,
          item.classRoom.roomNumber ?? '',
          `${item.subject.name} (${item.subject.code})`,
          `${item.teacher.firstName} ${item.teacher.lastName}`,
          item.academicYear.name,
        ])
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="branch-timetable-${dateKey}.csv"`);
      res.status(200).send(csv);
      return;
    }

    if (type === 'admissions') {
      const admissions = await prisma.admissionApplication.findMany({
        where: { tenantId, branchId: scope.branchId },
        orderBy: { appliedAt: 'desc' },
      });

      const csv = toCsv(
        ['First Name', 'Last Name', 'Status', 'Applied At', 'Previous School'],
        admissions.map((item) => [
          item.firstName,
          item.lastName,
          item.status,
          item.appliedAt.toISOString(),
          item.previousSchool ?? '',
        ])
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="branch-admissions-${dateKey}.csv"`);
      res.status(200).send(csv);
      return;
    }

    if (type === 'finance') {
      const [invoices, payments] = await Promise.all([
        prisma.invoice.findMany({
          where: { tenantId, branchId: scope.branchId },
          include: {
            student: { select: { admissionNo: true, firstName: true, lastName: true } },
          },
          orderBy: { issueDate: 'desc' },
        }),
        prisma.payment.findMany({
          where: { tenantId, branchId: scope.branchId },
          include: {
            invoice: {
              select: {
                id: true,
                student: { select: { admissionNo: true, firstName: true, lastName: true } },
              },
            },
          },
          orderBy: { paidAt: 'desc' },
        }),
      ]);

      const csv = toCsv(
        ['Section', 'Invoice ID', 'Student', 'Issue Date', 'Due Date', 'Invoice Status', 'Invoice Total', 'Payment Method', 'Paid At', 'Payment Amount'],
        [
          ...invoices.map((item) => [
            'INVOICE',
            item.id,
            `${item.student.admissionNo} - ${item.student.firstName} ${item.student.lastName}`,
            item.issueDate.toISOString(),
            item.dueDate.toISOString(),
            item.status,
            Number(item.total).toFixed(2),
            '',
            '',
            '',
          ]),
          ...payments.map((item) => [
            'PAYMENT',
            item.invoiceId,
            `${item.invoice.student.admissionNo} - ${item.invoice.student.firstName} ${item.invoice.student.lastName}`,
            '',
            '',
            '',
            '',
            item.method,
            item.paidAt.toISOString(),
            Number(item.amount).toFixed(2),
          ]),
        ]
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="branch-finance-${dateKey}.csv"`);
      res.status(200).send(csv);
      return;
    }

    res.status(400).json({ error: 'Invalid report type' });
  }
);
