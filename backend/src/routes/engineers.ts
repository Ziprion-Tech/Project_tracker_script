import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { EngineerStatus, Role, SkillLevel } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const skillSchema = z.object({
  skillName: z.string().min(2),
  level: z.nativeEnum(SkillLevel),
  certified: z.boolean().default(false),
  expiryDate: z.coerce.date().optional(),
});

const engineerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  branch: z.string().optional(),
  joiningDate: z.coerce.date().optional(),
  status: z.nativeEnum(EngineerStatus).default(EngineerStatus.AVAILABLE),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  homeBase: z.string().optional(),
  skills: z.array(skillSchema).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const engineers = await prisma.engineer.findMany({
      include: {
        skills: { include: { skill: true } },
        _count: { select: { jobs: true } },
      },
      orderBy: { name: 'asc' },
    });
    const activeCounts = await prisma.serviceJob.groupBy({
      by: ['engineerId'],
      _count: { _all: true },
      where: { engineerId: { not: null }, status: { in: ['SCHEDULED','ENGINEER_ASSIGNED','TOOLS_ASSIGNED','DISPATCHED','TRAVELING','ARRIVED','IN_PROGRESS','CALIBRATION_COMPLETED'] } },
    });
    res.json({
      data: engineers.map((e) => ({
        ...e,
        workload: activeCounts.find((c) => c.engineerId === e.id)?._count._all ?? 0,
      })),
    });
  }),
);

router.get(
  '/availability',
  asyncHandler(async (_req, res) => {
    const engineers = await prisma.engineer.findMany({ select: { id: true, name: true, status: true, branch: true } });
    const byStatus: Record<string, number> = {};
    for (const e of engineers) byStatus[e.status] = (byStatus[e.status] || 0) + 1;
    res.json({ data: { engineers, byStatus } });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const engineer = await prisma.engineer.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        skills: { include: { skill: { include: { category: true } } } },
        certifications: true,
        jobs: { include: { customer: true, site: true }, orderBy: { scheduledDate: 'asc' }, take: 20 },
      },
    });
    if (!engineer) throw notFound('Engineer not found.');
    res.json({ data: engineer });
  }),
);

router.post(
  '/',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = engineerSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid engineer data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const { skills, ...data } = parsed.data;
    const count = await prisma.engineer.count();
    const skillRows = skills?.length
      ? await Promise.all(
          skills.map(async (s) => {
            const skill = await prisma.skill.upsert({
              where: { name: s.skillName },
              update: {},
              create: { name: s.skillName, categoryId: await defaultCategory() },
            });
            return { skillId: skill.id, level: s.level, certified: s.certified, expiryDate: s.expiryDate };
          }),
        )
      : [];
    const engineer = await prisma.engineer.create({
      data: {
        ...data,
        employeeId: `ENG-${String(count + 1).padStart(3, '0')}`,
        skills: skillRows.length ? { create: skillRows } : undefined,
      },
      include: { skills: { include: { skill: true } } },
    });
    await logAudit({ user: req.user, entity: 'Engineer', entityId: engineer.employeeId, action: 'CREATE', after: data });
    res.status(201).json({ data: engineer });
  }),
);

async function defaultCategory() {
  const cat = await prisma.skillCategory.findFirst({ where: { name: 'General Calibration' } });
  if (cat) return cat.id;
  return (await prisma.skillCategory.create({ data: { name: 'General Calibration', order: 99 } })).id;
}

router.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = engineerSchema.partial().safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid engineer data.');
    const before = await prisma.engineer.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) throw notFound('Engineer not found.');
    const { skills, ...data } = parsed.data;
    const engineer = await prisma.engineer.update({ where: { id: before.id }, data });
    if (skills) {
      for (const s of skills) {
        const skill = await prisma.skill.upsert({
          where: { name: s.skillName },
          update: {},
          create: { name: s.skillName, categoryId: await defaultCategory() },
        });
        await prisma.engineerSkill.upsert({
          where: { engineerId_skillId: { engineerId: engineer.id, skillId: skill.id } },
          update: { level: s.level, certified: s.certified, expiryDate: s.expiryDate },
          create: { engineerId: engineer.id, skillId: skill.id, level: s.level, certified: s.certified, expiryDate: s.expiryDate },
        });
      }
    }
    await logAudit({ user: req.user, entity: 'Engineer', entityId: engineer.employeeId, action: 'UPDATE', before, after: data });
    res.json({ data: engineer });
  }),
);

// ── skill matrix ────────────────────────────────────────────────
router.get(
  '/matrix/skills',
  asyncHandler(async (_req, res) => {
    const categories = await prisma.skillCategory.findMany({
      include: { skills: { orderBy: { name: 'asc' } } },
      orderBy: { order: 'asc' },
    });
    res.json({ data: categories });
  }),
);

router.post(
  '/matrix/categories',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const body = z.object({ name: z.string().min(2), order: z.number().int().default(0) }).safeParse(req.body);
    if (!body.success) throw badRequest('Invalid category.');
    const category = await prisma.skillCategory.create({ data: body.data });
    await logAudit({ user: req.user, entity: 'SkillCategory', entityId: category.id, action: 'CREATE', after: body.data });
    res.status(201).json({ data: category });
  }),
);

router.post(
  '/matrix/skills',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const body = z.object({ name: z.string().min(2), categoryId: z.number().int().positive() }).safeParse(req.body);
    if (!body.success) throw badRequest('Invalid skill.');
    const skill = await prisma.skill.create({ data: body.data, include: { category: true } });
    await logAudit({ user: req.user, entity: 'Skill', entityId: skill.id, action: 'CREATE', after: body.data });
    res.status(201).json({ data: skill });
  }),
);

export default router;
