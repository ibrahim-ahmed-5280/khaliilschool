import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { hashPassword } from '../lib/password.js';
import { requireAuth, requirePlatformRole, type AuthRequest } from '../middleware/auth.js';
import { PlatformRole, TenantRole } from '@prisma/client';

export const platformRouter = Router();

const planSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  price: z.number().nonnegative(),
  currency: z.string().min(2).optional(),
  interval: z.enum(['MONTHLY', 'YEARLY']).optional(),
  trialDays: z.number().int().min(0).optional(),
  maxBranches: z.number().int().positive().optional(),
  maxStudents: z.number().int().positive().optional(),
  maxStaff: z.number().int().positive().optional(),
  isActive: z.boolean().optional(),
});

const platformStaffSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  role: z.nativeEnum(PlatformRole),
});

const updatePlatformStaffSchema = z.object({
  role: z.nativeEnum(PlatformRole),
});

const tenantAdminCreateSchema = z.object({
  tenantId: z.string().cuid(),
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  phone: z.string().optional(),
});

const tenantAdminUpdateSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  firstName: z.string().min(2).optional(),
  lastName: z.string().min(2).optional(),
  phone: z.string().optional().nullable(),
  status: z.enum(['ACTIVE', 'DISABLED', 'INVITED']).optional(),
});

const brandSchema = z.object({
  displayName: z.string().optional(),
  logoUrl: z.string().url().optional(),
  faviconUrl: z.string().url().optional(),
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional(),
  accentColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  textColor: z.string().optional(),
});

const avatarUrlSchema = z.string().refine((value) => {
  if (value.startsWith('data:image/')) return true;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}, { message: 'Avatar must be a valid URL or image data' });

const profileUpdateSchema = z.object({
  firstName: z.string().min(2).optional(),
  lastName: z.string().min(2).optional(),
  phone: z.string().min(5).optional().nullable(),
  avatarUrl: avatarUrlSchema.optional().nullable(),
});

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

const addMonths = (date: Date, months: number) => {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
};

const intervalToMonths = (interval: 'MONTHLY' | 'YEARLY') => (interval === 'YEARLY' ? 12 : 1);

const computeNextRenewalAt = (startsAt: Date, interval: 'MONTHLY' | 'YEARLY', now: Date) => {
  const step = intervalToMonths(interval);
  let next = new Date(startsAt);
  let guard = 0;
  while (next <= now && guard < 240) {
    next = addMonths(next, step);
    guard += 1;
  }
  return next;
};

platformRouter.get(
  '/plans',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (_req, res) => {
    const plans = await prisma.subscriptionPlan.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ plans });
  }
);

platformRouter.post(
  '/plans',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = planSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
    const plan = await prisma.subscriptionPlan.create({
      data: {
        name: parsed.data.name,
        code: parsed.data.code,
        price: parsed.data.price,
        currency: parsed.data.currency ?? 'USD',
        interval: parsed.data.interval ?? 'MONTHLY',
        trialDays: parsed.data.trialDays ?? 0,
        maxBranches: parsed.data.maxBranches,
        maxStudents: parsed.data.maxStudents,
        maxStaff: parsed.data.maxStaff,
        isActive: parsed.data.isActive ?? true,
      },
    });
    res.status(201).json({ plan });
  }
);

platformRouter.patch(
  '/plans/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = planSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
    const plan = await prisma.subscriptionPlan.update({
      where: { id: req.params.id },
      data: parsed.data,
    });
    res.json({ plan });
  }
);

platformRouter.delete(
  '/plans/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const plan = await prisma.subscriptionPlan.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });
    res.json({ plan });
  }
);

platformRouter.get(
  '/staff',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (_req, res) => {
    const users = await prisma.user.findMany({
      where: { platformRoles: { some: {} } },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
        platformRoles: { select: { role: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const staff = users.map((user) => ({
      ...user,
      roles: user.platformRoles.map((assignment) => assignment.role),
    }));

    res.json({ staff });
  }
);

platformRouter.post(
  '/staff',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = platformStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const { email, password, firstName, lastName, role } = parsed.data;
    const existingUser = await prisma.user.findUnique({ where: { email } });
    const user =
      existingUser ??
      (await prisma.user.create({
        data: {
          email,
          passwordHash: await hashPassword(password),
          firstName,
          lastName,
        },
      }));

    await prisma.platformRoleAssignment.upsert({
      where: { userId_role: { userId: user.id, role } },
      create: { userId: user.id, role },
      update: {},
    });

    res.status(201).json({ userId: user.id });
  }
);

platformRouter.patch(
  '/staff/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = updatePlatformStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const userId = req.params.id;
    await prisma.platformRoleAssignment.deleteMany({ where: { userId } });
    await prisma.platformRoleAssignment.create({
      data: { userId, role: parsed.data.role },
    });

    res.json({ ok: true });
  }
);

platformRouter.delete(
  '/staff/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const userId = req.params.id;
    await prisma.platformRoleAssignment.deleteMany({ where: { userId } });
    res.json({ ok: true });
  }
);

platformRouter.get(
  '/tenant-admins',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (req, res) => {
    const tenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const admins = await prisma.tenantUserRole.findMany({
      where: {
        role: TenantRole.SCHOOL_ADMIN,
        branchId: null,
        ...(tenantId ? { tenantId } : {}),
      },
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      admins: admins.map((item) => ({
        assignmentId: item.id,
        tenant: item.tenant,
        user: item.user,
        createdAt: item.createdAt,
      })),
    });
  }
);

platformRouter.post(
  '/tenant-admins',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = tenantAdminCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const payload = parsed.data;

    const tenant = await prisma.tenant.findUnique({
      where: { id: payload.tenantId },
      select: { id: true },
    });
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({ where: { email: payload.email } });

      const user =
        existingUser ??
        (await tx.user.create({
          data: {
            email: payload.email,
            passwordHash: await hashPassword(payload.password),
            firstName: payload.firstName,
            lastName: payload.lastName,
            phone: payload.phone,
          },
        }));

      if (existingUser) {
        await tx.user.update({
          where: { id: user.id },
          data: {
            firstName: payload.firstName,
            lastName: payload.lastName,
            phone: payload.phone,
            passwordHash: await hashPassword(payload.password),
          },
        });
      }

      const existingAssignment = await tx.tenantUserRole.findFirst({
        where: {
          userId: user.id,
          tenantId: payload.tenantId,
          role: TenantRole.SCHOOL_ADMIN,
          branchId: null,
        },
      });

      const assignment =
        existingAssignment ??
        (await tx.tenantUserRole.create({
          data: {
            userId: user.id,
            tenantId: payload.tenantId,
            role: TenantRole.SCHOOL_ADMIN,
          },
        }));

      return assignment;
    });

    const assignment = await prisma.tenantUserRole.findUnique({
      where: { id: result.id },
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    res.status(201).json({
      admin: assignment
        ? {
            assignmentId: assignment.id,
            tenant: assignment.tenant,
            user: assignment.user,
            createdAt: assignment.createdAt,
          }
        : null,
    });
  }
);

platformRouter.patch(
  '/tenant-admins/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = tenantAdminUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const assignment = await prisma.tenantUserRole.findFirst({
      where: {
        id: req.params.id,
        role: TenantRole.SCHOOL_ADMIN,
        branchId: null,
      },
      include: {
        user: true,
      },
    });

    if (!assignment) {
      res.status(404).json({ error: 'School admin assignment not found' });
      return;
    }

    const normalize = (value?: string | null) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const updateData: Record<string, unknown> = {};
    if (parsed.data.email !== undefined) updateData.email = parsed.data.email;
    if (parsed.data.firstName !== undefined) updateData.firstName = parsed.data.firstName;
    if (parsed.data.lastName !== undefined) updateData.lastName = parsed.data.lastName;
    if (parsed.data.phone !== undefined) updateData.phone = normalize(parsed.data.phone);
    if (parsed.data.status !== undefined) updateData.status = parsed.data.status;
    if (parsed.data.password !== undefined) updateData.passwordHash = await hashPassword(parsed.data.password);

    await prisma.user.update({
      where: { id: assignment.userId },
      data: updateData,
    });

    const refreshed = await prisma.tenantUserRole.findUnique({
      where: { id: assignment.id },
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    res.json({
      admin: refreshed
        ? {
            assignmentId: refreshed.id,
            tenant: refreshed.tenant,
            user: refreshed.user,
            createdAt: refreshed.createdAt,
          }
        : null,
    });
  }
);

platformRouter.delete(
  '/tenant-admins/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const assignment = await prisma.tenantUserRole.findFirst({
      where: {
        id: req.params.id,
        role: TenantRole.SCHOOL_ADMIN,
        branchId: null,
      },
    });

    if (!assignment) {
      res.status(404).json({ error: 'School admin assignment not found' });
      return;
    }

    await prisma.tenantUserRole.delete({
      where: { id: assignment.id },
    });

    res.json({ ok: true });
  }
);

platformRouter.get(
  '/profile',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (req: AuthRequest, res) => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const user = await prisma.user.findUnique({
      where: { id: auth.sub },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatarUrl: true,
        status: true,
      },
    });
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user });
  }
);

platformRouter.patch(
  '/profile',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (req: AuthRequest, res) => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const normalize = (value?: string | null) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const updateData: Record<string, unknown> = {};
    if (parsed.data.firstName !== undefined) updateData.firstName = parsed.data.firstName;
    if (parsed.data.lastName !== undefined) updateData.lastName = parsed.data.lastName;
    if (parsed.data.phone !== undefined) updateData.phone = normalize(parsed.data.phone);
    if (parsed.data.avatarUrl !== undefined) updateData.avatarUrl = normalize(parsed.data.avatarUrl);

    const user = await prisma.user.update({
      where: { id: auth.sub },
      data: updateData,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatarUrl: true,
        status: true,
      },
    });

    res.json({ user });
  }
);

const createTenantSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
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
  planId: z.string().cuid().optional(),
  schoolAdmin: z
    .object({
      email: z.string().email(),
      password: z.string().min(6),
      firstName: z.string().min(2),
      lastName: z.string().min(2),
      phone: z.string().optional(),
    })
    .optional(),
});

platformRouter.get(
  '/tenants',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (_req, res) => {
    const tenants = await prisma.tenant.findMany({
      include: {
        brand: true,
        branches: true,
        subscriptions: {
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ tenants });
  }
);

platformRouter.post(
  '/tenants',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = createTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
  const { name, code, status, timezone, currency, brand, branch, planId, schoolAdmin } = parsed.data;
  const brandData = brand ? { ...brand, displayName: brand.displayName ?? name } : { displayName: name };

  const tenant = await prisma.$transaction(async (tx) => {
    const createdTenant = await tx.tenant.create({
      data: {
        name,
        code,
        status: status ?? 'ACTIVE',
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

      if (planId) {
        const plan = await tx.subscriptionPlan.findUnique({
          where: { id: planId },
          select: { trialDays: true },
        });
        const status = plan && plan.trialDays > 0 ? 'TRIAL' : 'ACTIVE';
        await tx.tenantSubscription.create({
          data: {
            tenantId: createdTenant.id,
            planId,
            status,
            startsAt: new Date(),
          },
        });
      }

      if (schoolAdmin) {
        const existingUser = await tx.user.findUnique({
          where: { email: schoolAdmin.email },
        });

        const schoolAdminUser =
          existingUser ??
          (await tx.user.create({
            data: {
              email: schoolAdmin.email,
              passwordHash: await hashPassword(schoolAdmin.password),
              firstName: schoolAdmin.firstName,
              lastName: schoolAdmin.lastName,
              phone: schoolAdmin.phone,
            },
          }));

        if (existingUser) {
          await tx.user.update({
            where: { id: schoolAdminUser.id },
            data: {
              firstName: schoolAdmin.firstName,
              lastName: schoolAdmin.lastName,
              phone: schoolAdmin.phone,
              passwordHash: await hashPassword(schoolAdmin.password),
            },
          });
        }

        await tx.tenantUserRole.deleteMany({
          where: {
            userId: schoolAdminUser.id,
            tenantId: createdTenant.id,
            role: TenantRole.SCHOOL_ADMIN,
            branchId: null,
          },
        });

        await tx.tenantUserRole.create({
          data: {
            userId: schoolAdminUser.id,
            tenantId: createdTenant.id,
            role: TenantRole.SCHOOL_ADMIN,
          },
        });
      }

      return createdTenant;
    });

    res.status(201).json({ tenant });
  }
);

const updateTenantSchema = z.object({
  name: z.string().min(2).optional(),
  code: z.string().min(2).optional(),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  brand: brandSchema.optional(),
});

platformRouter.patch(
  '/tenants/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = updateTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
    const { brand, ...tenantData } = parsed.data;
    const data: Record<string, unknown> = { ...tenantData };
    if (brand) {
      const normalizedBrand = Object.fromEntries(
        Object.entries(brand).filter(([, value]) => value !== undefined && value !== '')
      );
      if (Object.keys(normalizedBrand).length > 0) {
        data.brand = {
          upsert: {
            create: normalizedBrand,
            update: normalizedBrand,
          },
        };
      }
    }
    const tenant = await prisma.tenant.update({
      where: { id: req.params.id },
      data,
    });
    res.json({ tenant });
  }
);

platformRouter.delete(
  '/tenants/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    await prisma.tenant.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

const subscriptionSchema = z.object({
  planId: z.string().cuid(),
  status: z.enum(['TRIAL', 'ACTIVE', 'CANCELED', 'EXPIRED']).optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  autoRenew: z.boolean().optional(),
});

const subscriptionUpdateSchema = z.object({
  status: z.enum(['TRIAL', 'ACTIVE', 'CANCELED', 'EXPIRED']).optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional().nullable(),
  autoRenew: z.boolean().optional(),
});

const invoiceUpdateSchema = z.object({
  status: z.enum(['ISSUED', 'PAID', 'VOID']).optional(),
});

platformRouter.post(
  '/tenants/:id/subscription',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = subscriptionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
    const plan = await prisma.subscriptionPlan.findUnique({
      where: { id: parsed.data.planId },
      select: { trialDays: true },
    });
    const defaultStatus = plan && plan.trialDays > 0 ? 'TRIAL' : 'ACTIVE';
    const subscription = await prisma.tenantSubscription.create({
      data: {
        tenantId: req.params.id,
        planId: parsed.data.planId,
        status: parsed.data.status ?? defaultStatus,
        startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : new Date(),
        endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : undefined,
        autoRenew: parsed.data.autoRenew ?? true,
      },
      include: { plan: true },
    });
    res.status(201).json({ subscription });
  }
);

platformRouter.get(
  '/subscriptions',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (_req, res) => {
    const subscriptions = await prisma.tenantSubscription.findMany({
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        plan: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ subscriptions });
  }
);

platformRouter.patch(
  '/subscriptions/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = subscriptionUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.status) {
      updateData.status = parsed.data.status;
      if (parsed.data.status === 'CANCELED') {
        updateData.canceledAt = new Date();
        if (parsed.data.endsAt === undefined) {
          updateData.endsAt = new Date();
        }
        updateData.autoRenew = false;
      }
      if (parsed.data.status === 'ACTIVE') {
        updateData.canceledAt = null;
      }
    }

    if (parsed.data.startsAt) {
      updateData.startsAt = new Date(parsed.data.startsAt);
    }

    if (parsed.data.endsAt !== undefined) {
      updateData.endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
    }

    if (parsed.data.autoRenew !== undefined) {
      updateData.autoRenew = parsed.data.autoRenew;
    }

    const subscription = await prisma.tenantSubscription.update({
      where: { id: req.params.id },
      data: updateData,
      include: { plan: true, tenant: { select: { id: true, name: true, code: true, status: true } } },
    });

    res.json({ subscription });
  }
);

platformRouter.get(
  '/billing/events',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (req, res) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 14), 1), 60);
    const now = new Date();
    const windowEnd = addDays(now, days);

    const subscriptions = await prisma.tenantSubscription.findMany({
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        plan: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const events = subscriptions.flatMap((subscription) => {
      const items: Array<Record<string, unknown>> = [];
      const plan = subscription.plan;
      const startsAt = subscription.startsAt;

      if (subscription.status === 'TRIAL' && plan.trialDays > 0) {
        const trialEnd = addDays(startsAt, plan.trialDays);
        if (trialEnd >= now && trialEnd <= windowEnd) {
          const daysRemaining = Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / 86400000));
          items.push({
            type: 'TRIAL_ENDING',
            eventDate: trialEnd,
            daysRemaining,
            tenant: subscription.tenant,
            subscriptionId: subscription.id,
            plan: {
              id: plan.id,
              name: plan.name,
              code: plan.code,
              price: plan.price,
              currency: plan.currency,
              interval: plan.interval,
            },
            status: subscription.status,
            autoRenew: subscription.autoRenew,
          });
        }
      }

      if (subscription.status === 'ACTIVE') {
        if (subscription.autoRenew) {
          const nextRenewal = computeNextRenewalAt(startsAt, plan.interval, now);
          if (nextRenewal <= windowEnd) {
            const daysRemaining = Math.ceil((nextRenewal.getTime() - now.getTime()) / 86400000);
            items.push({
              type: daysRemaining < 0 ? 'RENEWAL_OVERDUE' : 'RENEWAL_DUE',
              eventDate: nextRenewal,
              daysRemaining,
              tenant: subscription.tenant,
              subscriptionId: subscription.id,
              plan: {
                id: plan.id,
                name: plan.name,
                code: plan.code,
                price: plan.price,
                currency: plan.currency,
                interval: plan.interval,
              },
              status: subscription.status,
              autoRenew: subscription.autoRenew,
            });
          }
        } else if (subscription.endsAt) {
          const endsAt = subscription.endsAt;
          if (endsAt >= now && endsAt <= windowEnd) {
            const daysRemaining = Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 86400000));
            items.push({
              type: 'EXPIRING',
              eventDate: endsAt,
              daysRemaining,
              tenant: subscription.tenant,
              subscriptionId: subscription.id,
              plan: {
                id: plan.id,
                name: plan.name,
                code: plan.code,
                price: plan.price,
                currency: plan.currency,
                interval: plan.interval,
              },
              status: subscription.status,
              autoRenew: subscription.autoRenew,
            });
          }
        }
      }

      return items;
    });

    events.sort((a, b) => {
      const aDate = new Date(a.eventDate as Date).getTime();
      const bDate = new Date(b.eventDate as Date).getTime();
      return aDate - bDate;
    });

    res.json({ events });
  }
);

platformRouter.get(
  '/invoices',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_STAFF),
  async (_req, res) => {
    const invoices = await prisma.platformInvoice.findMany({
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        subscription: { select: { id: true, status: true, autoRenew: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ invoices });
  }
);

platformRouter.post(
  '/invoices/generate',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 7), 1), 60);
    const now = new Date();
    const windowEnd = addDays(now, days);

    const subscriptions = await prisma.tenantSubscription.findMany({
      where: { status: 'ACTIVE', autoRenew: true },
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        plan: true,
      },
    });

    const createdInvoices = [];

    for (const subscription of subscriptions) {
      const plan = subscription.plan;
      const nextRenewal = computeNextRenewalAt(subscription.startsAt, plan.interval, now);
      if (subscription.endsAt && subscription.endsAt < nextRenewal) {
        continue;
      }
      if (nextRenewal < now || nextRenewal > windowEnd) {
        continue;
      }

      const periodEnd = nextRenewal;
      const periodStart = addMonths(periodEnd, -intervalToMonths(plan.interval));

      const existingInvoice = await prisma.platformInvoice.findFirst({
        where: {
          subscriptionId: subscription.id,
          periodStart,
        },
      });

      if (existingInvoice) {
        continue;
      }

      const invoice = await prisma.platformInvoice.create({
        data: {
          tenantId: subscription.tenantId,
          subscriptionId: subscription.id,
          planId: subscription.planId,
          planName: plan.name,
          planCode: plan.code,
          interval: plan.interval,
          amount: plan.price,
          currency: plan.currency,
          status: 'ISSUED',
          periodStart,
          periodEnd,
          issuedAt: now,
          dueAt: periodEnd,
        },
      });

      createdInvoices.push(invoice);
    }

    res.json({ created: createdInvoices.length, invoices: createdInvoices });
  }
);

platformRouter.patch(
  '/invoices/:id',
  requireAuth,
  requirePlatformRole(PlatformRole.SUPER_ADMIN),
  async (req, res) => {
    const parsed = invoiceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.status) {
      data.status = parsed.data.status;
      if (parsed.data.status === 'PAID') {
        data.paidAt = new Date();
      }
      if (parsed.data.status === 'VOID') {
        data.paidAt = null;
      }
    }

    const invoice = await prisma.platformInvoice.update({
      where: { id: req.params.id },
      data,
      include: {
        tenant: { select: { id: true, name: true, code: true, status: true } },
        subscription: { select: { id: true, status: true, autoRenew: true } },
      },
    });

    res.json({ invoice });
  }
);
