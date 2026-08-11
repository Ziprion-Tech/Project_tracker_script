import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { asyncHandler, badRequest, unauthorized } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) throw badRequest('Please provide a valid email and password.');
    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({ where: { email }, include: { engineer: true } });
    if (!user || !user.active) throw unauthorized('Invalid email or password.');
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw unauthorized('Invalid email or password.');

    const token = signToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      engineerId: user.engineer?.id ?? null,
    });
    await logAudit({ user: null, entity: 'User', entityId: user.id, action: 'LOGIN', note: `${user.email} signed in` });
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        engineerId: user.engineer?.id ?? null,
      },
    });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { engineer: { include: { skills: { include: { skill: true } } } } },
    });
    res.json({ user });
  }),
);

export default router;
