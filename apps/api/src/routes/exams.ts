import { ExamSchemeMode, ExamStatus, ExamType, PlatformRole, Prisma, TenantRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { requireAuth, requireTenantRole, type AuthRequest } from '../middleware/auth.js';

export const examsRouter = Router();

const fourExamWeightsSchema = z.object({
  EXAM_1: z.number().int().positive(),
  EXAM_2: z.number().int().positive(),
  EXAM_3: z.number().int().positive(),
  EXAM_4: z.number().int().positive(),
});

const upsertSchemeSchema = z.object({
  academicYearId: z.string().cuid(),
  mode: z.nativeEnum(ExamSchemeMode),
  weights: fourExamWeightsSchema.optional(),
});

const createExamSchema = z.object({
  branchId: z.string().cuid().optional(),
  academicYearId: z.string().cuid(),
  examType: z.nativeEnum(ExamType),
  name: z.string().min(2).optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
});

const updateExamSchema = z.object({
  branchId: z.string().cuid().optional(),
  academicYearId: z.string().cuid().optional(),
  examType: z.nativeEnum(ExamType).optional(),
  name: z.string().min(2).optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  status: z.nativeEnum(ExamStatus).optional(),
});

const addExamSubjectSchema = z.object({
  subjectId: z.string().cuid(),
  maxMarks: z.number().int().positive(),
  passMarks: z.number().int().nonnegative(),
});

const updateExamSubjectSchema = z.object({
  maxMarks: z.number().int().positive().optional(),
  passMarks: z.number().int().nonnegative().optional(),
});

type BranchScope = {
  branchId?: string;
  isRestricted: boolean;
};

const examTypeLabels: Record<ExamType, string> = {
  MONTHLY_1: 'Monthly One',
  MONTHLY_2: 'Monthly Two',
  TERM: 'Term',
  MONTHLY_3: 'Monthly Three',
  FINAL: 'Final',
  EXAM_1: 'Exam One',
  EXAM_2: 'Exam Two',
  EXAM_3: 'Exam Three',
  EXAM_4: 'Exam Four',
};

const fiveExamWeights: Record<'MONTHLY_1' | 'MONTHLY_2' | 'TERM' | 'MONTHLY_3' | 'FINAL', number> = {
  MONTHLY_1: 10,
  MONTHLY_2: 10,
  TERM: 20,
  MONTHLY_3: 10,
  FINAL: 50,
};

const fiveExamTypes: ExamType[] = ['MONTHLY_1', 'MONTHLY_2', 'TERM', 'MONTHLY_3', 'FINAL'];
const fourExamTypes: ExamType[] = ['EXAM_1', 'EXAM_2', 'EXAM_3', 'EXAM_4'];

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

async function ensureSubjectInTenant(tenantId: string, subjectId: string) {
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, tenantId },
    select: { id: true },
  });
  return Boolean(subject);
}

function validateDates(startsAt?: string | null, endsAt?: string | null) {
  if (!startsAt || !endsAt) return null;
  const startsAtDate = new Date(startsAt);
  const endsAtDate = new Date(endsAt);
  if (Number.isNaN(startsAtDate.getTime()) || Number.isNaN(endsAtDate.getTime())) {
    return 'Invalid exam date values';
  }
  if (startsAtDate >= endsAtDate) {
    return 'Exam end date must be after start date';
  }
  return null;
}

function allowedExamTypes(mode: ExamSchemeMode): ExamType[] {
  return mode === 'FIVE_EXAMS' ? fiveExamTypes : fourExamTypes;
}

function normalizeSchemeWeights(
  mode: ExamSchemeMode,
  weights?: { EXAM_1: number; EXAM_2: number; EXAM_3: number; EXAM_4: number } | null
) {
  if (mode === 'FIVE_EXAMS') {
    return {
      MONTHLY_1: fiveExamWeights.MONTHLY_1,
      MONTHLY_2: fiveExamWeights.MONTHLY_2,
      TERM: fiveExamWeights.TERM,
      MONTHLY_3: fiveExamWeights.MONTHLY_3,
      FINAL: fiveExamWeights.FINAL,
    };
  }

  const parsed = fourExamWeightsSchema.safeParse(
    weights ?? { EXAM_1: 25, EXAM_2: 25, EXAM_3: 25, EXAM_4: 25 }
  );
  if (!parsed.success) {
    return null;
  }

  const total = parsed.data.EXAM_1 + parsed.data.EXAM_2 + parsed.data.EXAM_3 + parsed.data.EXAM_4;
  if (total !== 100) {
    return null;
  }
  return parsed.data;
}

function resolveWeightForType(
  mode: ExamSchemeMode,
  weights: ReturnType<typeof normalizeSchemeWeights>,
  examType: ExamType
) {
  if (!weights) return null;
  if (mode === 'FIVE_EXAMS') {
    if (!fiveExamTypes.includes(examType)) return null;
    return (weights as Record<'MONTHLY_1' | 'MONTHLY_2' | 'TERM' | 'MONTHLY_3' | 'FINAL', number>)[
      examType as 'MONTHLY_1' | 'MONTHLY_2' | 'TERM' | 'MONTHLY_3' | 'FINAL'
    ];
  }
  if (!fourExamTypes.includes(examType)) return null;
  return (weights as { EXAM_1: number; EXAM_2: number; EXAM_3: number; EXAM_4: number })[
    examType as 'EXAM_1' | 'EXAM_2' | 'EXAM_3' | 'EXAM_4'
  ];
}

async function getExamById(tenantId: string, examId: string) {
  return prisma.exam.findFirst({
    where: { id: examId, tenantId },
    select: {
      id: true,
      tenantId: true,
      branchId: true,
      academicYearId: true,
      schemeId: true,
      examType: true,
      weightPercent: true,
      name: true,
      startsAt: true,
      endsAt: true,
      status: true,
    },
  });
}

examsRouter.get(
  '/meta',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER, TenantRole.TEACHER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const queryBranchId = parseCuid(req.query.branchId);
    const scope = resolveBranchScope(req, queryBranchId);

    const [years, subjects, schemes, exams] = await Promise.all([
      prisma.academicYear.findMany({
        where: { tenantId },
        orderBy: [{ isCurrent: 'desc' }, { startsAt: 'desc' }],
      }),
      prisma.subject.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true },
        orderBy: [{ name: 'asc' }],
      }),
      prisma.examScheme.findMany({
        where: { tenantId },
        include: {
          academicYear: { select: { id: true, name: true, isCurrent: true } },
        },
        orderBy: [{ academicYear: { startsAt: 'desc' } }],
      }),
      prisma.exam.findMany({
        where: { tenantId },
        include: {
          scheme: { select: { id: true, mode: true, weights: true } },
          academicYear: { select: { id: true, name: true, isCurrent: true } },
          subjects: {
            include: {
              subject: { select: { id: true, name: true, code: true } },
              _count: { select: { results: true } },
            },
          },
        },
        orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    res.json({
      branchScopeId: scope.branchId ?? null,
      years,
      subjects,
      schemes: schemes.map((scheme) => ({
        ...scheme,
        allowedTypes: allowedExamTypes(scheme.mode),
      })),
      exams: exams.map((exam) => ({
        ...exam,
        examTypeLabel: exam.examType ? examTypeLabels[exam.examType] : null,
      })),
      examTypeLabels,
    });
  }
);

examsRouter.get(
  '/',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER, TenantRole.TEACHER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const exams = await prisma.exam.findMany({
      where: { tenantId },
      include: {
        scheme: { select: { id: true, mode: true, weights: true } },
        academicYear: { select: { id: true, name: true, isCurrent: true } },
        subjects: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
    });
    res.json({
      exams: exams.map((exam) => ({
        ...exam,
        examTypeLabel: exam.examType ? examTypeLabels[exam.examType] : null,
      })),
    });
  }
);

examsRouter.post(
  '/scheme',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = upsertSchemeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const yearExists = await ensureAcademicYearInTenant(tenantId, parsed.data.academicYearId);
    if (!yearExists) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }

    const normalizedWeights = normalizeSchemeWeights(parsed.data.mode, parsed.data.weights);
    if (!normalizedWeights) {
      res.status(400).json({ error: 'Invalid scheme weights. For 4 exams, total must equal 100.' });
      return;
    }

    const existingExams = await prisma.exam.findMany({
      where: { tenantId, academicYearId: parsed.data.academicYearId },
      select: { id: true, examType: true },
    });

    const allowed = new Set(allowedExamTypes(parsed.data.mode));
    const invalidExisting = existingExams.find((item) => item.examType && !allowed.has(item.examType));
    if (invalidExisting) {
      res.status(409).json({
        error:
          'Cannot switch exam scheme because existing exam types do not match the selected scheme. Remove those exams first.',
      });
      return;
    }

    const scheme = await prisma.examScheme.upsert({
      where: { academicYearId: parsed.data.academicYearId },
      update: {
        mode: parsed.data.mode,
        weights: normalizedWeights as Prisma.JsonObject,
      },
      create: {
        tenantId,
        academicYearId: parsed.data.academicYearId,
        mode: parsed.data.mode,
        weights: normalizedWeights as Prisma.JsonObject,
      },
    });

    const examsToUpdate = existingExams.filter((item) => item.examType);
    if (examsToUpdate.length > 0) {
      for (const exam of examsToUpdate) {
        const weight = resolveWeightForType(parsed.data.mode, normalizedWeights, exam.examType as ExamType);
        if (weight !== null) {
          await prisma.exam.update({
            where: { id: exam.id },
            data: {
              schemeId: scheme.id,
              weightPercent: weight,
            },
          });
        }
      }
    }

    res.status(201).json({
      scheme: {
        ...scheme,
        allowedTypes: allowedExamTypes(parsed.data.mode),
      },
    });
  }
);

examsRouter.post(
  '/',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }
    const parsed = createExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const scope = resolveBranchScope(req, parsed.data.branchId);
    if (!scope.branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }

    const dateError = validateDates(parsed.data.startsAt, parsed.data.endsAt);
    if (dateError) {
      res.status(400).json({ error: dateError });
      return;
    }

    const [branchExists, yearExists, scheme] = await Promise.all([
      ensureBranchInTenant(tenantId, scope.branchId),
      ensureAcademicYearInTenant(tenantId, parsed.data.academicYearId),
      prisma.examScheme.findFirst({
        where: { tenantId, academicYearId: parsed.data.academicYearId },
      }),
    ]);
    if (!branchExists) {
      res.status(400).json({ error: 'Invalid branch' });
      return;
    }
    if (!yearExists) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }
    if (!scheme) {
      res.status(400).json({ error: 'Configure exam scheme for this academic year first' });
      return;
    }

    const normalizedWeights = normalizeSchemeWeights(
      scheme.mode,
      (scheme.weights as { EXAM_1: number; EXAM_2: number; EXAM_3: number; EXAM_4: number } | null) ?? undefined
    );
    if (!normalizedWeights) {
      res.status(400).json({ error: 'Invalid scheme weights configuration' });
      return;
    }

    const weightPercent = resolveWeightForType(scheme.mode, normalizedWeights, parsed.data.examType);
    if (weightPercent === null) {
      res.status(409).json({ error: 'Exam type does not match the selected scheme for this academic year' });
      return;
    }

    try {
      const exam = await prisma.exam.create({
        data: {
          tenantId,
          branchId: scope.branchId,
          academicYearId: parsed.data.academicYearId,
          schemeId: scheme.id,
          examType: parsed.data.examType,
          weightPercent,
          name: parsed.data.name?.trim() || examTypeLabels[parsed.data.examType],
          startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : null,
          endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
        },
      });

      res.status(201).json({ exam });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const target = getPrismaUniqueTarget(error);
        if (target.includes('examType')) {
          res.status(409).json({ error: 'This exam type already exists in the selected academic year' });
          return;
        }
      }
      throw error;
    }
  }
);

examsRouter.patch(
  '/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = updateExamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const existing = await getExamById(tenantId, req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    const nextBranchId = parsed.data.branchId ?? existing.branchId;
    const nextAcademicYearId = parsed.data.academicYearId ?? existing.academicYearId;
    const nextExamType = parsed.data.examType ?? existing.examType;

    const nextStartsAt =
      parsed.data.startsAt === undefined ? existing.startsAt?.toISOString() ?? null : parsed.data.startsAt;
    const nextEndsAt = parsed.data.endsAt === undefined ? existing.endsAt?.toISOString() ?? null : parsed.data.endsAt;
    const dateError = validateDates(nextStartsAt ?? undefined, nextEndsAt ?? undefined);
    if (dateError) {
      res.status(400).json({ error: dateError });
      return;
    }

    const [branchExists, yearExists, scheme] = await Promise.all([
      ensureBranchInTenant(tenantId, nextBranchId),
      ensureAcademicYearInTenant(tenantId, nextAcademicYearId),
      prisma.examScheme.findFirst({
        where: { tenantId, academicYearId: nextAcademicYearId },
      }),
    ]);
    if (!branchExists) {
      res.status(400).json({ error: 'Invalid branch' });
      return;
    }
    if (!yearExists) {
      res.status(400).json({ error: 'Invalid academic year' });
      return;
    }
    if (!scheme) {
      res.status(400).json({ error: 'Configure exam scheme for this academic year first' });
      return;
    }
    if (!nextExamType) {
      res.status(400).json({ error: 'Exam type is required for this exam' });
      return;
    }

    const normalizedWeights = normalizeSchemeWeights(
      scheme.mode,
      (scheme.weights as { EXAM_1: number; EXAM_2: number; EXAM_3: number; EXAM_4: number } | null) ?? undefined
    );
    if (!normalizedWeights) {
      res.status(400).json({ error: 'Invalid scheme weights configuration' });
      return;
    }

    const weightPercent = resolveWeightForType(scheme.mode, normalizedWeights, nextExamType);
    if (weightPercent === null) {
      res.status(409).json({ error: 'Exam type does not match the selected scheme for this academic year' });
      return;
    }

    try {
      const exam = await prisma.exam.update({
        where: { id: existing.id },
        data: {
          branchId: nextBranchId,
          academicYearId: nextAcademicYearId,
          schemeId: scheme.id,
          examType: nextExamType,
          weightPercent,
          ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(parsed.data.startsAt !== undefined
            ? { startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : null }
            : {}),
          ...(parsed.data.endsAt !== undefined
            ? { endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null }
            : {}),
        },
      });

      res.json({ exam });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        const target = getPrismaUniqueTarget(error);
        if (target.includes('examType')) {
          res.status(409).json({ error: 'This exam type already exists in the selected academic year' });
          return;
        }
      }
      throw error;
    }
  }
);

examsRouter.delete(
  '/:id',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const existing = await getExamById(tenantId, req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    await prisma.exam.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }
);

examsRouter.post(
  '/:id/subjects',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = addExamSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }
    if (parsed.data.passMarks > parsed.data.maxMarks) {
      res.status(400).json({ error: 'Pass marks cannot exceed max marks' });
      return;
    }

    const exam = await getExamById(tenantId, req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    const subjectExists = await ensureSubjectInTenant(tenantId, parsed.data.subjectId);
    if (!subjectExists) {
      res.status(400).json({ error: 'Invalid subject' });
      return;
    }

    try {
      const examSubject = await prisma.examSubject.create({
        data: {
          examId: exam.id,
          subjectId: parsed.data.subjectId,
          maxMarks: parsed.data.maxMarks,
          passMarks: parsed.data.passMarks,
        },
      });

      res.status(201).json({ examSubject });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        res.status(409).json({ error: 'Subject rule already exists for this exam' });
        return;
      }
      throw error;
    }
  }
);

examsRouter.patch(
  '/:id/subjects/:subjectRuleId',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const parsed = updateExamSubjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', issues: parsed.error.flatten() });
      return;
    }

    const exam = await getExamById(tenantId, req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    const existingRule = await prisma.examSubject.findFirst({
      where: { id: req.params.subjectRuleId, examId: exam.id },
      select: { id: true, maxMarks: true, passMarks: true },
    });
    if (!existingRule) {
      res.status(404).json({ error: 'Exam subject rule not found' });
      return;
    }

    const nextMaxMarks = parsed.data.maxMarks ?? existingRule.maxMarks;
    const nextPassMarks = parsed.data.passMarks ?? existingRule.passMarks;
    if (nextPassMarks > nextMaxMarks) {
      res.status(400).json({ error: 'Pass marks cannot exceed max marks' });
      return;
    }

    const examSubject = await prisma.examSubject.update({
      where: { id: existingRule.id },
      data: {
        ...(parsed.data.maxMarks !== undefined ? { maxMarks: parsed.data.maxMarks } : {}),
        ...(parsed.data.passMarks !== undefined ? { passMarks: parsed.data.passMarks } : {}),
      },
    });

    res.json({ examSubject });
  }
);

examsRouter.delete(
  '/:id/subjects/:subjectRuleId',
  requireAuth,
  requireTenantRole(TenantRole.SCHOOL_ADMIN, TenantRole.BRANCH_ADMIN, TenantRole.EXAM_CONTROLLER),
  async (req: AuthRequest, res) => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant selected' });
      return;
    }

    const exam = await getExamById(tenantId, req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    const existingRule = await prisma.examSubject.findFirst({
      where: { id: req.params.subjectRuleId, examId: exam.id },
      select: { id: true },
    });
    if (!existingRule) {
      res.status(404).json({ error: 'Exam subject rule not found' });
      return;
    }

    await prisma.examSubject.delete({ where: { id: existingRule.id } });
    res.json({ ok: true });
  }
);
