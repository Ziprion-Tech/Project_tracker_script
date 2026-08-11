import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

const customerSchema = z.object({
  companyName: z.string().min(2),
  industry: z.string().optional(),
  gstNumber: z.string().optional(),
  billingAddress: z.string().optional(),
  contractRef: z.string().optional(),
  slaText: z.string().optional(),
  status: z.string().default('ACTIVE'),
  contacts: z.array(z.object({ name: z.string(), phone: z.string().optional(), email: z.string().optional(), role: z.string().optional(), isPrimary: z.boolean().default(false) })).optional(),
});

// GET /customers?search=&status=&page=&pageSize=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '');
    const status = String(req.query.status || '');
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
    const where: Record<string, unknown> = {};
    if (search) where.OR = [{ companyName: { contains: search } }, { customerId: { contains: search } }];
    if (status) where.status = status;

    const [total, customers] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        include: { _count: { select: { sites: true, instruments: true, jobs: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ data: customers, total, page, pageSize });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const customer = await prisma.customer.findUnique({
      where: { id: Number(req.params.id) },
      include: { contacts: true, sites: { include: { instruments: true } }, jobs: { take: 10, orderBy: { createdAt: 'desc' } } },
    });
    if (!customer) throw notFound('Customer not found.');
    res.json({ data: customer });
  }),
);

router.post(
  '/',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid customer data: ' + parsed.error.issues.map((i) => i.message).join('; '));
    const { contacts, ...data } = parsed.data;
    const count = await prisma.customer.count();
    const customer = await prisma.customer.create({
      data: {
        ...data,
        customerId: `CUST-${String(count + 1).padStart(4, '0')}`,
        contacts: contacts?.length ? { create: contacts } : undefined,
      },
      include: { contacts: true },
    });
    await logAudit({ user: req.user, entity: 'Customer', entityId: customer.customerId, action: 'CREATE', after: data });
    res.status(201).json({ data: customer });
  }),
);

router.patch(
  '/:id',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const parsed = customerSchema.partial().safeParse(req.body);
    if (!parsed.success) throw badRequest('Invalid customer data.');
    const before = await prisma.customer.findUnique({ where: { id: Number(req.params.id) } });
    if (!before) throw notFound('Customer not found.');
    const { contacts, ...data } = parsed.data; // contacts managed separately
    const customer = await prisma.customer.update({ where: { id: before.id }, data });
    await logAudit({ user: req.user, entity: 'Customer', entityId: customer.customerId, action: 'UPDATE', before, after: parsed.data });
    res.json({ data: customer });
  }),
);

export default router;
