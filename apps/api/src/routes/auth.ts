import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { verifyPassword } from '../lib/password.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  type AuthPayload,
} from '../lib/jwt.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { PlatformRole } from '@prisma/client';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  tenantId: z.string().cuid().optional(),
  branchId: z.string().cuid().optional(),
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
    return;
  }

  const { email, password, tenantId, branchId } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const validPassword = await verifyPassword(password, user.passwordHash);
  if (!validPassword) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const platformAssignments = await prisma.platformRoleAssignment.findMany({
    where: { userId: user.id },
  });
  const platformRoles = platformAssignments.map((assignment) => assignment.role);

  if (!tenantId && platformRoles.length === 0) {
    const memberships = await prisma.tenantUserRole.findMany({
      where: { userId: user.id },
      select: { tenantId: true, branchId: true, role: true },
    });
    res.status(400).json({ error: 'tenantId required', memberships });
    return;
  }

  let tenantRoles: AuthPayload['tenantRoles'] = [];
  let resolvedBranchId = branchId ?? null;

  if (tenantId) {
    if (branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: branchId, tenantId },
        select: { id: true },
      });
      if (!branch) {
        res.status(400).json({ error: 'Branch does not belong to tenant' });
        return;
      }
    }

    const branchFilters = branchId ? [{ branchId: null }, { branchId }] : [{ branchId: null }];
    const assignments = await prisma.tenantUserRole.findMany({
      where: {
        userId: user.id,
        tenantId,
        OR: branchFilters,
      },
    });

    if (assignments.length === 0 && platformRoles.length === 0) {
      res.status(403).json({ error: 'No access to tenant' });
      return;
    }

    tenantRoles = Array.from(new Set(assignments.map((assignment) => assignment.role)));
  }

  const payload: AuthPayload = {
    sub: user.id,
    tenantId: tenantId ?? null,
    branchId: resolvedBranchId,
    tenantRoles,
    platformRoles,
  };

  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    },
    context: {
      tenantId: tenantId ?? null,
      branchId: resolvedBranchId,
      tenantRoles,
      platformRoles,
      isPlatformAdmin: platformRoles.includes(PlatformRole.SUPER_ADMIN),
    },
    tokens: { accessToken, refreshToken },
  });
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  const auth = req.auth;
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const isPlatformAdmin = auth.platformRoles.includes(PlatformRole.SUPER_ADMIN);
  const user = await prisma.user.findUnique({
    where: { id: auth.sub },
    select: { id: true, email: true, firstName: true, lastName: true, status: true },
  });
  res.json({ user, auth: { ...auth, isPlatformAdmin } });
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

authRouter.post('/refresh', (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload' });
    return;
  }
  try {
    const payload = verifyRefreshToken(parsed.data.refreshToken);
    const accessToken = signAccessToken(payload);
    res.json({ accessToken });
  } catch (error) {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});
