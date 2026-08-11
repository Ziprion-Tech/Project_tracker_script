import { prisma } from '../lib/prisma.js';

export async function notify(params: {
  userId: number;
  type: string;
  title: string;
  message: string;
}) {
  try {
    await prisma.notification.create({ data: params });
  } catch (e) {
    console.error('Notification write failed:', e);
  }
}

export async function notifyManagers(type: string, title: string, message: string) {
  const managers = await prisma.user.findMany({
    where: { role: { in: ['ADMIN', 'SERVICE_MANAGER'] }, active: true },
    select: { id: true },
  });
  for (const m of managers) {
    await notify({ userId: m.id, type, title, message });
  }
}
