import { prisma } from '../lib/prisma.js';
import type { AuthUser } from '../middleware/auth.js';

export async function logAudit(params: {
  user?: AuthUser | null;
  entity: string;
  entityId?: string | number;
  action: string;
  before?: unknown;
  after?: unknown;
  note?: string;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.user?.id ?? null,
        role: params.user?.role ?? null,
        entity: params.entity,
        entityId: params.entityId != null ? String(params.entityId) : undefined,
        action: params.action,
        before: params.before != null ? JSON.stringify(params.before) : undefined,
        after: params.after != null ? JSON.stringify(params.after) : undefined,
        note: params.note,
      },
    });
  } catch (e) {
    console.error('Audit log write failed:', e);
  }
}
