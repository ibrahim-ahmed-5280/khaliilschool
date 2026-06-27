import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { requireAuth, requireTenantRole, type AuthRequest } from '../middleware/auth.js';
import { TenantRole } from '@prisma/client';

export const financeRouter = Router();

const feeSchema = z.object({
  name: z.string().min(2),
  amount: z.number().positive(),
  frequency: z.enum(['ONE_TIME', 'MONTHLY', 'TERM', 'YEARLY']).optional(),
  academicYearId: z.string().cuid().nullable().optional(),
});

const updateFeeSchema = z.object({
  name: z.string().min(2).optional(),
  amount: z.number().positive().optional(),
  frequency: z.enum(['ONE_TIME', 'MONTHLY', 'TERM', 'YEARLY']).optional(),
  academicYearId: z.string().cuid().nullable().optional(),
});

financeRouter.get(
  '/fees',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const fees = await prisma.feeItem.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ fees });
  }
);

financeRouter.post(
  '/fees',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const parsed = feeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const fee = await prisma.feeItem.create({
      data: {
        tenantId,
        name: parsed.data.name,
        amount: parsed.data.amount,
        frequency: parsed.data.frequency,
        academicYearId: parsed.data.academicYearId ?? null,
      },
    });

    res.status(201).json({ fee });
  }
);

financeRouter.patch(
  '/fees/:id',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = updateFeeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const existing = await prisma.feeItem.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Fee item not found' });
      return;
    }

    const fee = await prisma.feeItem.update({
      where: { id: req.params.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.amount !== undefined ? { amount: parsed.data.amount } : {}),
        ...(parsed.data.frequency !== undefined ? { frequency: parsed.data.frequency } : {}),
        ...(parsed.data.academicYearId !== undefined
          ? { academicYearId: parsed.data.academicYearId ?? null }
          : {}),
      },
    });

    res.json({ fee });
  }
);

financeRouter.delete(
  '/fees/:id',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const existing = await prisma.feeItem.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Fee item not found' });
      return;
    }

    await prisma.feeItem.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  }
);

financeRouter.get(
  '/invoices',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : req.auth?.branchId ?? undefined;

    const invoices = await prisma.invoice.findMany({
      where: { tenantId, branchId },
      include: {
        student: {
          select: {
            id: true,
            admissionNo: true,
            firstName: true,
            lastName: true,
          },
        },
        payments: {
          select: {
            id: true,
            amount: true,
            paidAt: true,
            method: true,
          },
        },
      },
      orderBy: { issueDate: 'desc' },
    });

    res.json({ invoices });
  }
);

const invoiceLineSchema = z.object({
  feeItemId: z.string().cuid().optional(),
  description: z.string().optional(),
  quantity: z.number().int().positive().optional(),
  amount: z.number().positive(),
});

const invoiceSchema = z.object({
  studentId: z.string().cuid(),
  branchId: z.string().cuid().optional(),
  issueDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  lines: z.array(invoiceLineSchema).min(1),
});

financeRouter.post(
  '/invoices',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const parsed = invoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const branchId = parsed.data.branchId ?? req.auth?.branchId;
    if (!branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const total = parsed.data.lines.reduce((sum, line) => {
      const qty = line.quantity ?? 1;
      return sum + line.amount * qty;
    }, 0);

    const invoice = await prisma.$transaction(async (tx) => {
      const created = await tx.invoice.create({
        data: {
          tenantId,
          branchId,
          studentId: parsed.data.studentId,
          issueDate: new Date(parsed.data.issueDate),
          dueDate: new Date(parsed.data.dueDate),
          total,
          status: 'ISSUED',
        },
      });

      await tx.invoiceLine.createMany({
        data: parsed.data.lines.map((line) => ({
          invoiceId: created.id,
          feeItemId: line.feeItemId,
          description: line.description,
          quantity: line.quantity ?? 1,
          amount: line.amount,
        })),
      });

      return created;
    });

    res.status(201).json({ invoice });
  }
);

financeRouter.get(
  '/payments',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : req.auth?.branchId ?? undefined;

    const payments = await prisma.payment.findMany({
      where: { tenantId, branchId },
      include: {
        invoice: {
          select: {
            id: true,
            status: true,
            student: {
              select: {
                firstName: true,
                lastName: true,
                admissionNo: true,
              },
            },
          },
        },
      },
      orderBy: { paidAt: 'desc' },
    });

    res.json({ payments });
  }
);

const paymentSchema = z.object({
  invoiceId: z.string().cuid(),
  amount: z.number().positive(),
  method: z.enum(['CASH', 'CARD', 'TRANSFER', 'MOBILE_MONEY', 'CHEQUE', 'OTHER']).optional(),
  paidAt: z.string().datetime().optional(),
  reference: z.string().optional(),
});

financeRouter.post(
  '/payments',
  requireAuth,
  requireTenantRole(TenantRole.BRANCH_ADMIN, TenantRole.ACCOUNTANT),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const invoice = await prisma.invoice.findUnique({ where: { id: parsed.data.invoiceId } });
    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          tenantId,
          branchId: invoice.branchId,
          invoiceId: invoice.id,
          amount: parsed.data.amount,
          method: parsed.data.method,
          paidAt: parsed.data.paidAt ? new Date(parsed.data.paidAt) : undefined,
          reference: parsed.data.reference,
          receivedByUserId: req.auth?.sub,
        },
      });

      const payments = await tx.payment.findMany({ where: { invoiceId: invoice.id } });
      const totalPaid = payments.reduce((sum, item) => sum + Number(item.amount), 0);
      const newStatus = totalPaid >= Number(invoice.total) ? 'PAID' : 'PARTIAL';

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: newStatus },
      });

      return created;
    });

    res.status(201).json({ payment });
  }
);
