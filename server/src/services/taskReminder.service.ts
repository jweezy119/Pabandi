import { prisma } from '../utils/database';
import { logger } from '../utils/logger';

/**
 * Hourly due-date reminders. One notification per task per day, linked back to
 * the task so the bell's existing navigation works without a new UI.
 */
export async function sendTaskReminders(): Promise<number> {
  const now = new Date();
  const horizon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const tasks = await prisma.crmTask.findMany({
    where: {
      status: { not: 'DONE' },
      dueDate: { not: null, lte: horizon },
    },
    select: {
      id: true, title: true, dueDate: true, priority: true,
      assignedTo: true, serviceBusinessId: true, businessId: true,
    },
    take: 500,
  });

  let sent = 0;
  for (const task of tasks) {
    const businessId = task.serviceBusinessId || task.businessId;
    const business = businessId
      ? await prisma.business.findUnique({ where: { id: businessId }, select: { ownerId: true } })
      : null;
    // assignedTo is a free-text field; an email match is a best-effort way to
    // notify the actual teammate, falling back to the business owner.
    const assigned = task.assignedTo?.includes('@')
      ? await prisma.user.findFirst({ where: { email: task.assignedTo }, select: { id: true } })
      : null;
    const userId = assigned?.id || business?.ownerId;
    if (!userId) continue;

    const actionUrl = `/contact/tasks/${task.id}`;
    const duplicate = await prisma.notification.findFirst({
      where: { userId, type: 'task_due', actionUrl, createdAt: { gte: startOfDay } },
      select: { id: true },
    });
    if (duplicate) continue;

    const overdue = task.dueDate && task.dueDate < now;
    await prisma.notification.create({
      data: {
        userId,
        type: 'task_due',
        title: overdue ? `Overdue: ${task.title}` : `Due soon: ${task.title}`,
        body: `${task.priority} priority · ${task.dueDate ? new Date(task.dueDate).toLocaleString() : 'no date'}`,
        actionUrl,
      },
    });
    sent += 1;
  }

  if (sent > 0) logger.info(`[TaskReminder] queued ${sent} due-date notification(s)`);
  return sent;
}
