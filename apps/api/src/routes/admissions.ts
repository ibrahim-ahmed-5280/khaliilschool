import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { requireAuth, requireTenantRole, type AuthRequest } from '../middleware/auth.js';
import { TenantRole } from '@prisma/client';

export const admissionsRouter = Router();

const createAdmissionSchema = z.object({
  branchId: z.string().cuid().optional(),
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN']).optional(),
  dob: z.string().datetime().optional(),
  previousSchool: z.string().optional(),
});

admissionsRouter.get(
  '/',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.ADMISSION),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : req.auth?.branchId ?? undefined;
    const admissions = await prisma.admissionApplication.findMany({
      where: { tenantId, branchId },
      orderBy: { appliedAt: 'desc' },
    });
    res.json({ admissions });
  }
);

admissionsRouter.post(
  '/',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ADMISSION),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const parsed = createAdmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const branchId = parsed.data.branchId ?? req.auth?.branchId;
    if (!branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const admission = await prisma.admissionApplication.create({
      data: {
        tenantId,
        branchId,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        gender: parsed.data.gender,
        dob: parsed.data.dob ? new Date(parsed.data.dob) : undefined,
        previousSchool: parsed.data.previousSchool,
      },
    });

    res.status(201).json({ admission });
  }
);

const updateAdmissionSchema = z.object({
  status: z.enum(['APPLIED', 'REVIEWING', 'APPROVED', 'REJECTED']).optional(),
  studentId: z.string().cuid().optional(),
  reviewedAt: z.string().datetime().optional(),
});

admissionsRouter.patch(
  '/:id',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ADMISSION),
  async (req: AuthRequest, res) => {
    const parsed = updateAdmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
    const data = {
      status: parsed.data.status,
      studentId: parsed.data.studentId,
      reviewedAt: parsed.data.reviewedAt ? new Date(parsed.data.reviewedAt) : undefined,
    };
    const admission = await prisma.admissionApplication.update({
      where: { id: req.params.id },
      data,
    });
    res.json({ admission });
  }
);
