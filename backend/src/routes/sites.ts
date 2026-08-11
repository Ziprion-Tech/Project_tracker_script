import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const siteSchema = z.object({
  customerId: z.number().int().positive(),
  name: z.string().min(2),
  address: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  contactPerson: z.string().optional(),
  contactNumber: z.string().optional(),
  workingHours: z.string().optional(),
  accessRequirements: z.string().optional(),
  safetyRequirements: z.string().optional(),
  priority: z.number().int().min(1).max(5).default(3),
  status: z.string().default('ACTIVE'),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const customerId = Number(req.query.customerId) || undefined;
    const search = String(req.query.search || '');
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
    const where: Record<string, unknown> = {};
    if (customerId) where.customerId = customerId;
    if (search) where.name = { contains: search };

    const [total, sites] = await Promise.all([
      prisma.site.count({ where }),
      prisma.site.findMany({
        where,
        include: { customer: { select: { companyName: true } }, _count: { select: { instruments: true } } },
        orderBy: { name: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ data: sites, total, page, pageSize });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const site = await prisma.site.findUnique({
      where: { id: Number(req.params.id) },
      include: { customer: true, instruments: true },
    });
    if (!site) throw notFound('Site not found.');
    res.json({ data: site });
  }),
);

router.post(
  '/',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = siteSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid site data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const customer = await prisma.customer.findUnique({ where: { id: parsed.data.customerId }, select: { companyName: true } });
    if (!customer) throw badRequest('Customer not found — create the customer before adding a site.');
    const count = await prisma.site.count();
    const site = await prisma.site.create({
      data: { ...parsed.data, siteId: `SITE-${String(count + 1).padStart(4, '0')}` },
    });
    await logAudit({ user: req.user, entity: 'Site', entityId: site.siteId, action: 'CREATE', after: parsed.data });
    res.status(201).json({ data: site });
  }),
);

router.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = siteSchema.partial().safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid site data.');
    const before = await prisma.site.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) throw notFound('Site not found.');
    const site = await prisma.site.update({ where: { id: before.id }, data: parsed.data });
    await logAudit({ user: req.user, entity: 'Site', entityId: site.siteId, action: 'UPDATE', before, after: parsed.data });
    res.json({ data: site });
  }),
);

export default router;
