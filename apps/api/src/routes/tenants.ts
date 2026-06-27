import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { hashPassword } from '../lib/password.js';
import { requireAuth, requirePlatformRole, requireTenantRole, type AuthRequest } from '../middleware/auth.js';
import { PlatformRole, TenantRole, UserStatus } from '@prisma/client';

export const tenantsRouter = Router();

const createTenantSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  brand: z
    .object({
      displayName: z.string().optional(),
      logoUrl: z.string().url().optional(),
      faviconUrl: z.string().url().optional(),
      primaryColor: z.string().optional(),
      secondaryColor: z.string().optional(),
      accentColor: z.string().optional(),
      backgroundColor: z.string().optional(),
      textColor: z.string().optional(),
    })
    .optional(),
  branch: z
    .object({
      name: z.string().min(2),
      code: z.string().min(2),
      address: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().email().optional(),
    })
    .optional(),
});

tenantsRouter.get('/brand/:code', async (req, res) => {
  const code = req.params.code?.trim().toLowerCase();
  if (!code) {
    res.status(400).json({ error: 'Invalid tenant code' });
    return;
  }
  const tenant = await prisma.tenant.findUnique({
    where: { code },
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      brand: true,
    },
  });
  if (!tenant) {
    res.status(404).json({ error: 'Tenant not found' });
    return;
  }
  res.json({ tenant });
});

tenantsRouter.get('/', requireAuth, requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF), async (_req, res) => {
  const tenants = await prisma.tenant.findMany({ include: { brand: true } });
  res.json({ tenants });
});

tenantsRouter.post('/', requireAuth, requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF), async (req, res) => {
  const parsed = createTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const { name, code, timezone, currency, brand, branch } = parsed.data;
  const brandData = brand
    ? { ...brand, displayName: brand.displayName ?? name }
    : { displayName: name };

  const tenant = await prisma.$transaction(async (tx) => {
    const createdTenant = await tx.tenant.create({
      data: {
        name,
        code,
        timezone,
        currency,
        brand: { create: brandData },
      },
      include: { brand: true },
    });

    if (branch) {
      await tx.branch.create({
        data: {
          tenantId: createdTenant.id,
          ...branch,
        },
      });
    }

    return createdTenant;
  });

  res.status(201).json({ tenant });
});

tenantsRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { brand: true, branches: true },
  });
  res.json({ tenant });
});

const updateTenantSchema = z.object({
  name: z.string().min(2).optional(),
  code: z.string().min(2).optional(),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

tenantsRouter.patch('/me', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const parsed = updateTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const tenant = await prisma.tenant.update({
    where: { id: tenantId },
    data: parsed.data,
  });
  res.json({ tenant });
});

const updateBrandSchema = z.object({
  displayName: z.string().optional(),
  logoUrl: z.string().url().optional(),
  faviconUrl: z.string().url().optional(),
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional(),
  accentColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  textColor: z.string().optional(),
});

const createAcademicYearSchema = z.object({
  name: z.string().min(4),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  isCurrent: z.boolean().optional(),
});

const updateAcademicYearSchema = z.object({
  name: z.string().min(4).optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  isCurrent: z.boolean().optional(),
});

const schoolStaffRoleSchema = z.enum(['BRANCH_ADMIN', 'ADMISSION', 'ACCOUNTANT', 'TEACHER']);
const manageableStaffRoles: TenantRole[] = [
  TenantRole.BRANCH_ADMIN,
  TenantRole.ADMISSION,
  TenantRole.ACCOUNTANT,
  TenantRole.TEACHER,
];

const createSchoolStaffSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  phone: z.string().optional(),
  role: schoolStaffRoleSchema,
  branchId: z.string().cuid(),
  staffNo: z.string().optional(),
});

const updateSchoolStaffSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  firstName: z.string().min(2).optional(),
  lastName: z.string().min(2).optional(),
  phone: z.string().optional().nullable(),
  status: z.nativeEnum(UserStatus).optional(),
  role: schoolStaffRoleSchema.optional(),
  branchId: z.string().cuid().optional(),
  staffNo: z.string().optional().nullable(),
});

const normalizeOptional = (value?: string | null) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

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

tenantsRouter.put('/me/brand', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const parsed = updateBrandSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const brand = await prisma.tenantBrand.upsert({
    where: { tenantId },
    update: parsed.data,
    create: { tenantId, ...parsed.data },
  });

  res.json({ brand });
});

tenantsRouter.get('/me/academic-years', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const years = await prisma.academicYear.findMany({
    where: { tenantId },
    orderBy: [{ isCurrent: 'desc' }, { startsAt: 'desc' }],
  });
  res.json({ years });
});

tenantsRouter.post('/me/academic-years', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const parsed = createAcademicYearSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const startsAt = new Date(parsed.data.startsAt);
  const endsAt = new Date(parsed.data.endsAt);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
    res.status(400).json({ error: 'Invalid academic year dates' });
    return;
  }

  const year = await prisma.$transaction(async (tx) => {
    if (parsed.data.isCurrent) {
      await tx.academicYear.updateMany({
        where: { tenantId },
        data: { isCurrent: false },
      });
    }

    return tx.academicYear.create({
      data: {
        tenantId,
        name: parsed.data.name,
        startsAt,
        endsAt,
        isCurrent: parsed.data.isCurrent ?? false,
      },
    });
  });

  res.status(201).json({ year });
});

tenantsRouter.patch('/me/academic-years/:id', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const parsed = updateAcademicYearSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const existing = await prisma.academicYear.findFirst({
    where: { id: req.params.id, tenantId },
  });
  if (!existing) {
    res.status(404).json({ error: 'Academic year not found' });
    return;
  }

  const startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : existing.startsAt;
  const endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : existing.endsAt;
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
    res.status(400).json({ error: 'Invalid academic year dates' });
    return;
  }

  const year = await prisma.$transaction(async (tx) => {
    if (parsed.data.isCurrent) {
      await tx.academicYear.updateMany({
        where: { tenantId, id: { not: existing.id } },
        data: { isCurrent: false },
      });
    }

    return tx.academicYear.update({
      where: { id: existing.id },
      data: {
        name: parsed.data.name,
        startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : undefined,
        endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : undefined,
        isCurrent: parsed.data.isCurrent,
      },
    });
  });

  res.json({ year });
});

tenantsRouter.get('/me/students', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const students = await prisma.student.findMany({
    where: {
      tenantId,
      ...(branchId ? { branchId } : {}),
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
              { admissionNo: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      branch: { select: { id: true, name: true, code: true, isActive: true } },
      parents: {
        select: {
          relationship: true,
          isPrimary: true,
          parent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
            },
          },
        },
      },
      enrollments: {
        include: {
          classRoom: { select: { id: true, name: true } },
          academicYear: { select: { id: true, name: true, isCurrent: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 3,
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ students });
});

tenantsRouter.get('/me/parents', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const parents = await prisma.parent.findMany({
    where: {
      tenantId,
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      students: {
        select: {
          relationship: true,
          isPrimary: true,
          student: {
            select: {
              id: true,
              admissionNo: true,
              firstName: true,
              lastName: true,
              status: true,
              branch: { select: { id: true, name: true, code: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ parents });
});

tenantsRouter.get('/me/approvals', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
  const now = new Date();

  const [admissions, overdueInvoices, inactiveBranches, invitedStaff] = await Promise.all([
    prisma.admissionApplication.findMany({
      where: {
        tenantId,
        ...(branchId ? { branchId } : {}),
        status: { in: ['APPLIED', 'REVIEWING'] },
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: { appliedAt: 'asc' },
      take: 20,
    }),
    prisma.invoice.findMany({
      where: {
        tenantId,
        ...(branchId ? { branchId } : {}),
        status: { in: ['ISSUED', 'PARTIAL'] },
        dueDate: { lt: now },
      },
      include: {
        student: { select: { id: true, admissionNo: true, firstName: true, lastName: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 20,
    }),
    prisma.branch.findMany({
      where: {
        tenantId,
        isActive: false,
      },
      select: { id: true, name: true, code: true, updatedAt: true },
    }),
    prisma.tenantUserRole.findMany({
      where: {
        tenantId,
        role: { in: manageableStaffRoles },
        user: { status: UserStatus.INVITED },
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  res.json({
    approvals: {
      pendingAdmissions: admissions,
      overdueInvoices,
      inactiveBranches,
      invitedStaff,
      counters: {
        pendingAdmissions: admissions.length,
        overdueInvoices: overdueInvoices.length,
        inactiveBranches: inactiveBranches.length,
        invitedStaff: invitedStaff.length,
      },
    },
  });
});

tenantsRouter.get('/me/reports/summary', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;

  const [
    totalBranches,
    activeBranches,
    totalStudents,
    totalParents,
    admissionsApplied,
    admissionsReviewing,
    admissionsApproved,
    admissionsRejected,
    totalExams,
    publishedExams,
    feeCount,
    invoices,
    paymentsAgg,
    currentYear,
    staffAssignments,
  ] = await Promise.all([
    prisma.branch.count({ where: { tenantId } }),
    prisma.branch.count({ where: { tenantId, isActive: true } }),
    prisma.student.count({ where: { tenantId, ...(branchId ? { branchId } : {}) } }),
    prisma.parent.count({ where: { tenantId } }),
    prisma.admissionApplication.count({ where: { tenantId, ...(branchId ? { branchId } : {}), status: 'APPLIED' } }),
    prisma.admissionApplication.count({ where: { tenantId, ...(branchId ? { branchId } : {}), status: 'REVIEWING' } }),
    prisma.admissionApplication.count({ where: { tenantId, ...(branchId ? { branchId } : {}), status: 'APPROVED' } }),
    prisma.admissionApplication.count({ where: { tenantId, ...(branchId ? { branchId } : {}), status: 'REJECTED' } }),
    prisma.exam.count({ where: { tenantId, ...(branchId ? { branchId } : {}) } }),
    prisma.exam.count({ where: { tenantId, ...(branchId ? { branchId } : {}), status: 'PUBLISHED' } }),
    prisma.feeItem.count({ where: { tenantId } }),
    prisma.invoice.findMany({
      where: { tenantId, ...(branchId ? { branchId } : {}) },
      select: { total: true, status: true },
    }),
    prisma.payment.aggregate({
      where: { tenantId, ...(branchId ? { branchId } : {}) },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.academicYear.findFirst({
      where: { tenantId, isCurrent: true },
      select: { id: true, name: true, startsAt: true, endsAt: true },
    }),
    prisma.tenantUserRole.findMany({
      where: {
        tenantId,
        role: { in: manageableStaffRoles },
        ...(branchId ? { branchId } : {}),
      },
      select: {
        role: true,
        user: { select: { status: true } },
      },
    }),
  ]);

  const invoicedTotal = invoices.reduce((sum, invoice) => sum + Number(invoice.total), 0);
  const collectedTotal = Number(paymentsAgg._sum.amount ?? 0);
  const outstandingTotal = Math.max(0, invoicedTotal - collectedTotal);
  const activeStaff = staffAssignments.filter((item) => item.user.status === UserStatus.ACTIVE).length;
  const staffByRole = manageableStaffRoles.reduce<Record<string, number>>((acc, role) => {
    acc[role] = staffAssignments.filter((item) => item.role === role).length;
    return acc;
  }, {});

  res.json({
    summary: {
      branches: { total: totalBranches, active: activeBranches },
      staff: { total: staffAssignments.length, active: activeStaff, byRole: staffByRole },
      students: { total: totalStudents },
      parents: { total: totalParents },
      admissions: {
        applied: admissionsApplied,
        reviewing: admissionsReviewing,
        approved: admissionsApproved,
        rejected: admissionsRejected,
      },
      finance: {
        feeItems: feeCount,
        invoicedTotal,
        collectedTotal,
        outstandingTotal,
        paymentsCount: paymentsAgg._count,
      },
      exams: { total: totalExams, published: publishedExams },
      academicYear: currentYear,
    },
  });
});

tenantsRouter.get('/me/reports/export', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }
  const type = typeof req.query.type === 'string' ? req.query.type.toLowerCase() : 'students';
  const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;

  const dateKey = new Date().toISOString().slice(0, 10);

  if (type === 'students') {
    const students = await prisma.student.findMany({
      where: { tenantId, ...(branchId ? { branchId } : {}) },
      include: {
        branch: { select: { name: true, code: true } },
        parents: {
          include: {
            parent: { select: { firstName: true, lastName: true, phone: true } },
          },
          orderBy: { isPrimary: 'desc' },
          take: 2,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const csv = toCsv(
      ['Admission No', 'First Name', 'Last Name', 'Status', 'Branch', 'Parent Names', 'Parent Phones'],
      students.map((item) => [
        item.admissionNo,
        item.firstName,
        item.lastName,
        item.status,
        item.branch.name,
        item.parents.map((p) => `${p.parent.firstName} ${p.parent.lastName}`).join(' | '),
        item.parents.map((p) => p.parent.phone ?? '').join(' | '),
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="students-${dateKey}.csv"`);
    res.status(200).send(csv);
    return;
  }

  if (type === 'parents') {
    const parents = await prisma.parent.findMany({
      where: { tenantId },
      include: {
        students: {
          include: {
            student: {
              select: { admissionNo: true, firstName: true, lastName: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const csv = toCsv(
      ['Parent Name', 'Phone', 'Email', 'Children'],
      parents.map((item) => [
        `${item.firstName} ${item.lastName}`,
        item.phone ?? '',
        item.email ?? '',
        item.students
          .map((link) => `${link.student.admissionNo} - ${link.student.firstName} ${link.student.lastName}`)
          .join(' | '),
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="parents-${dateKey}.csv"`);
    res.status(200).send(csv);
    return;
  }

  if (type === 'admissions') {
    const admissions = await prisma.admissionApplication.findMany({
      where: { tenantId, ...(branchId ? { branchId } : {}) },
      include: {
        branch: { select: { name: true, code: true } },
      },
      orderBy: { appliedAt: 'desc' },
    });

    const csv = toCsv(
      ['Student Name', 'Status', 'Branch', 'Applied At', 'Previous School'],
      admissions.map((item) => [
        `${item.firstName} ${item.lastName}`,
        item.status,
        item.branch.name,
        item.appliedAt.toISOString(),
        item.previousSchool ?? '',
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="admissions-${dateKey}.csv"`);
    res.status(200).send(csv);
    return;
  }

  if (type === 'finance') {
    const [invoices, payments] = await Promise.all([
      prisma.invoice.findMany({
        where: { tenantId, ...(branchId ? { branchId } : {}) },
        include: {
          student: { select: { admissionNo: true, firstName: true, lastName: true } },
          branch: { select: { name: true, code: true } },
        },
        orderBy: { issueDate: 'desc' },
      }),
      prisma.payment.findMany({
        where: { tenantId, ...(branchId ? { branchId } : {}) },
        include: {
          invoice: {
            include: {
              student: { select: { admissionNo: true, firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { paidAt: 'desc' },
      }),
    ]);

    const invoiceCsv = toCsv(
      ['Section', 'Invoice ID', 'Student', 'Branch', 'Issue Date', 'Due Date', 'Status', 'Total', 'Method', 'Paid At', 'Amount'],
      [
        ...invoices.map((item) => [
          'INVOICE',
          item.id,
          `${item.student.admissionNo} - ${item.student.firstName} ${item.student.lastName}`,
          item.branch.name,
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
          item.invoice.status,
          '',
          item.method,
          item.paidAt.toISOString(),
          Number(item.amount).toFixed(2),
        ]),
      ]
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="finance-${dateKey}.csv"`);
    res.status(200).send(invoiceCsv);
    return;
  }

  res.status(400).json({ error: 'Invalid report type' });
});

tenantsRouter.get('/me/staff', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }

  const staff = await prisma.tenantUserRole.findMany({
    where: {
      tenantId,
      role: { in: manageableStaffRoles },
    },
    include: {
      branch: { select: { id: true, name: true, code: true, isActive: true } },
      user: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          status: true,
          createdAt: true,
          teacherProfile: { select: { id: true, staffNo: true, status: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({
    staff: staff.map((assignment) => ({
      assignmentId: assignment.id,
      role: assignment.role,
      branch: assignment.branch,
      createdAt: assignment.createdAt,
      user: assignment.user,
    })),
  });
});

tenantsRouter.post('/me/staff', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }

  const parsed = createSchoolStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const payload = parsed.data;
  const branch = await prisma.branch.findFirst({
    where: { id: payload.branchId, tenantId },
    select: { id: true, isActive: true },
  });
  if (!branch) {
    res.status(400).json({ error: 'Invalid branch for tenant' });
    return;
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: payload.email },
    include: {
      platformRoles: true,
      tenantRoles: { select: { tenantId: true } },
    },
  });

  if (existingUser?.platformRoles.length) {
    res.status(400).json({ error: 'This email is already used by a platform account' });
    return;
  }
  if (existingUser?.tenantRoles.some((item) => item.tenantId !== tenantId)) {
    res.status(400).json({ error: 'This email is already linked to another school' });
    return;
  }

  const created = await prisma.$transaction(async (tx) => {
    const user =
      existingUser ??
      (await tx.user.create({
        data: {
          email: payload.email,
          passwordHash: await hashPassword(payload.password),
          firstName: payload.firstName,
          lastName: payload.lastName,
          phone: payload.phone,
          status: UserStatus.ACTIVE,
        },
      }));

    if (existingUser) {
      await tx.user.update({
        where: { id: user.id },
        data: {
          firstName: payload.firstName,
          lastName: payload.lastName,
          phone: normalizeOptional(payload.phone),
          passwordHash: await hashPassword(payload.password),
          status: UserStatus.ACTIVE,
        },
      });
    }

    const duplicate = await tx.tenantUserRole.findFirst({
      where: {
        userId: user.id,
        tenantId,
        role: payload.role,
        branchId: payload.branchId,
      },
    });
    if (duplicate) {
      throw new Error('DUPLICATE_ASSIGNMENT');
    }

    const assignment = await tx.tenantUserRole.create({
      data: {
        userId: user.id,
        tenantId,
        role: payload.role as TenantRole,
        branchId: payload.branchId,
      },
    });

    if (payload.role === 'TEACHER') {
      await tx.teacher.upsert({
        where: { userId: user.id },
        update: {
          tenantId,
          branchId: payload.branchId,
          firstName: payload.firstName,
          lastName: payload.lastName,
          email: payload.email,
          phone: normalizeOptional(payload.phone) ?? undefined,
          staffNo: normalizeOptional(payload.staffNo) ?? undefined,
          status: 'ACTIVE',
        },
        create: {
          tenantId,
          branchId: payload.branchId,
          userId: user.id,
          firstName: payload.firstName,
          lastName: payload.lastName,
          email: payload.email,
          phone: normalizeOptional(payload.phone) ?? undefined,
          staffNo: normalizeOptional(payload.staffNo) ?? undefined,
          status: 'ACTIVE',
        },
      });
    }

    return assignment.id;
  }).catch((error) => {
    if (error instanceof Error && error.message === 'DUPLICATE_ASSIGNMENT') {
      return null;
    }
    throw error;
  });

  if (!created) {
    res.status(409).json({ error: 'Staff assignment already exists for this role and branch' });
    return;
  }

  const assignment = await prisma.tenantUserRole.findUnique({
    where: { id: created },
    include: {
      branch: { select: { id: true, name: true, code: true, isActive: true } },
      user: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          status: true,
          createdAt: true,
          teacherProfile: { select: { id: true, staffNo: true, status: true } },
        },
      },
    },
  });

  res.status(201).json({
    staff: assignment
      ? {
          assignmentId: assignment.id,
          role: assignment.role,
          branch: assignment.branch,
          createdAt: assignment.createdAt,
          user: assignment.user,
        }
      : null,
  });
});

tenantsRouter.patch('/me/staff/:id', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }

  const parsed = updateSchoolStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const assignment = await prisma.tenantUserRole.findFirst({
    where: {
      id: req.params.id,
      tenantId,
      role: { in: manageableStaffRoles },
    },
    include: {
      user: true,
    },
  });
  if (!assignment) {
    res.status(404).json({ error: 'Staff assignment not found' });
    return;
  }

  const nextRole = (parsed.data.role ?? assignment.role) as TenantRole;
  const nextBranchId = parsed.data.branchId ?? assignment.branchId;

  if (!nextBranchId) {
    res.status(400).json({ error: 'branchId is required' });
    return;
  }

  const branch = await prisma.branch.findFirst({
    where: { id: nextBranchId, tenantId },
    select: { id: true },
  });
  if (!branch) {
    res.status(400).json({ error: 'Invalid branch for tenant' });
    return;
  }

  if (parsed.data.email && parsed.data.email !== assignment.user.email) {
    const existingEmail = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existingEmail && existingEmail.id !== assignment.userId) {
      res.status(409).json({ error: 'Email already in use' });
      return;
    }
  }

  await prisma.$transaction(async (tx) => {
    const userData: Record<string, unknown> = {};
    if (parsed.data.email !== undefined) userData.email = parsed.data.email;
    if (parsed.data.firstName !== undefined) userData.firstName = parsed.data.firstName;
    if (parsed.data.lastName !== undefined) userData.lastName = parsed.data.lastName;
    if (parsed.data.phone !== undefined) userData.phone = normalizeOptional(parsed.data.phone);
    if (parsed.data.status !== undefined) userData.status = parsed.data.status;
    if (parsed.data.password !== undefined) userData.passwordHash = await hashPassword(parsed.data.password);
    if (Object.keys(userData).length > 0) {
      await tx.user.update({
        where: { id: assignment.userId },
        data: userData,
      });
    }

    await tx.tenantUserRole.update({
      where: { id: assignment.id },
      data: {
        role: nextRole,
        branchId: nextBranchId,
      },
    });

    const firstName = parsed.data.firstName ?? assignment.user.firstName;
    const lastName = parsed.data.lastName ?? assignment.user.lastName;
    const email = parsed.data.email ?? assignment.user.email;
    const phone = parsed.data.phone !== undefined ? normalizeOptional(parsed.data.phone) : assignment.user.phone;

    if (nextRole === TenantRole.TEACHER) {
      await tx.teacher.upsert({
        where: { userId: assignment.userId },
        update: {
          tenantId,
          branchId: nextBranchId,
          firstName,
          lastName,
          email,
          phone: phone ?? undefined,
          staffNo: normalizeOptional(parsed.data.staffNo) ?? undefined,
          status: parsed.data.status === UserStatus.DISABLED ? 'INACTIVE' : 'ACTIVE',
        },
        create: {
          tenantId,
          branchId: nextBranchId,
          userId: assignment.userId,
          firstName,
          lastName,
          email,
          phone: phone ?? undefined,
          staffNo: normalizeOptional(parsed.data.staffNo) ?? undefined,
          status: parsed.data.status === UserStatus.DISABLED ? 'INACTIVE' : 'ACTIVE',
        },
      });
    }

    if (assignment.role === TenantRole.TEACHER && nextRole !== TenantRole.TEACHER) {
      await tx.teacher.updateMany({
        where: { userId: assignment.userId, tenantId },
        data: { status: 'INACTIVE' },
      });
    }
  });

  const updated = await prisma.tenantUserRole.findUnique({
    where: { id: assignment.id },
    include: {
      branch: { select: { id: true, name: true, code: true, isActive: true } },
      user: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          status: true,
          createdAt: true,
          teacherProfile: { select: { id: true, staffNo: true, status: true } },
        },
      },
    },
  });

  res.json({
    staff: updated
      ? {
          assignmentId: updated.id,
          role: updated.role,
          branch: updated.branch,
          createdAt: updated.createdAt,
          user: updated.user,
        }
      : null,
  });
});

tenantsRouter.delete('/me/staff/:id', requireAuth, requireTenantRole(TenantRole.SCHOOL_ADMIN), async (req: AuthRequest, res) => {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(400).json({ error: 'No tenant selected' });
    return;
  }

  const assignment = await prisma.tenantUserRole.findFirst({
    where: {
      id: req.params.id,
      tenantId,
      role: { in: manageableStaffRoles },
    },
  });
  if (!assignment) {
    res.status(404).json({ error: 'Staff assignment not found' });
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.tenantUserRole.delete({ where: { id: assignment.id } });

    if (assignment.role === TenantRole.TEACHER) {
      await tx.teacher.updateMany({
        where: { userId: assignment.userId, tenantId },
        data: { status: 'INACTIVE' },
      });
    }

    const [remainingTenantRoles, remainingPlatformRoles] = await Promise.all([
      tx.tenantUserRole.count({ where: { userId: assignment.userId } }),
      tx.platformRoleAssignment.count({ where: { userId: assignment.userId } }),
    ]);

    if (remainingTenantRoles === 0 && remainingPlatformRoles === 0) {
      await tx.user.update({
        where: { id: assignment.userId },
        data: { status: UserStatus.DISABLED },
      });
    }
  });

  res.json({ ok: true });
});
