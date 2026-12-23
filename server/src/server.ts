import { createServer } from 'http';
import { app, setSchemaCheckStatus } from './app';
import { logger } from './utils/logger';
import { logSchemaCheck } from './services/schema-check.service';
import { initializeTrustCore } from './services/trust-core.service';
import { eventBus } from './services/event-bus.service';
import { scanOverdueInvoices } from './services/invoice.service';
import { dispatchDueWebhookOutbox } from './services/outbox-dispatcher.service';
import { reconcileRecentSquarePayments } from './services/reconciliation-sweep.service';
import cron from 'node-cron';
import { syncAllChannels } from './services/channelSync.service';
import { startInProcessWorker, type InProcessWorkerHandle } from './queues/inProcessWorker';

let inProcessWorkerHandle: InProcessWorkerHandle | null = null;

const PORT = process.env.PORT || (process.env.NODE_ENV === 'production' ? 8080 : 5000);
const parsedPort = typeof PORT === 'string' ? parseInt(PORT, 10) : PORT;

const httpServer = createServer(app);

// Startup sanity check in production
if (process.env.NODE_ENV === 'production') {
  const missing: string[] = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) missing.push('JWT_SECRET (min 16 chars)');
  // PTP is intentionally NOT a boot requirement: ptp.spec.ts checks the secret
  // where it is used, so a missing value gives agent attestations a clear 503
  // while human auth, discovery and every unrelated route keep working. Killing
  // the whole API here turned one optional integration secret into a total outage.
  if (!process.env.VC_SIGNING_PRIVATE_KEY && !process.env.PTP_SIGNING_SECRET) {
    logger.warn(
      'VC_SIGNING_PRIVATE_KEY not set and PTP_SIGNING_SECRET not set — agent attestation signing/verification is disabled until configured',
    );
  }
  if (!process.env.ENCRYPTION_KEY) missing.push('ENCRYPTION_KEY');
  if (!process.env.TELEGRAM_BOT_SECRET && !process.env.TELEGRAM_WEBHOOK_SECRET) missing.push('TELEGRAM_BOT_SECRET');
  if (missing.length > 0) {
    logger.error(`🚨 FATAL: Server starting with missing production env configuration:\n${missing.map(m => ` - ${m}`).join('\n')}`);
    throw new Error(`Fatal startup configuration error: missing required environment variables: ${missing.join(', ')}`);
  }
}

// Global safety nets
process.on('unhandledRejection', (reason: any) => {
  logger.error('Unhandled promise rejection (process kept alive):', reason?.message ?? reason);
});
process.on('uncaughtException', (err: Error) => {
  logger.error('Uncaught exception (process kept alive):', err?.message ?? err);
});

// Boot HTTP server
httpServer.listen(parsedPort, '0.0.0.0', async () => {
  logger.info(`🚀 Server running on port ${parsedPort}`);
  logger.info(`🏥 Health check: http://localhost:${parsedPort}/health`);

  // Initialize TrustCore event pipeline & replay outbox
  try {
    initializeTrustCore();
    void eventBus.replayOutbox().then((n) => {
      if (n > 0) logger.info(`✅ Replayed ${n} trust outbox deliveries`);
    });
  } catch (err: any) {
    logger.warn(`TrustCore initialization skipped: ${err?.message ?? err}`);
  }

  // Table bootstrap FIRST, then the schema self-check.
  //
  // Order matters. The bootstrap is what actually creates these tables in
  // production, so a check that runs before it reports a failure the boot then
  // fixes — and /health serves that stale failure for up to ten minutes. That is
  // exactly the window that made a real outage look like a fixed one.
  setImmediate(async () => {
    try {
      const { ensureAgentTables } = await import('./utils/tableBootstrap');
      await ensureAgentTables();
    } catch {
      // Optional — the schema check below reports precisely what is missing.
    }

    void logSchemaCheck().then((result) => {
      setSchemaCheckStatus(result);
    });
  });

  // Background Crons & In-Process Queue Consumer
  if (process.env.IN_PROCESS_WORKER === 'true') {
    try {
      inProcessWorkerHandle = startInProcessWorker();
    } catch (err: any) {
      logger.warn(`[InProcessWorker] Failed to start: ${err?.message ?? err}`);
    }
  }

  try {
    // Inbound email/calendar sync. Opt-in because it needs provider credentials.
    if (process.env.ENABLE_CHANNEL_SYNC === 'true') {
      const runSync = () => void syncAllChannels();
      setTimeout(runSync, 15_000).unref();
      setInterval(runSync, 5 * 60 * 1000).unref();
      logger.info('[ChannelSync] scheduled every 5 minutes');
    }

    // CRM due-date reminders (hourly). Deduped per task per day in the service.
    cron.schedule('0 * * * *', async () => {
      try {
        const { sendTaskReminders } = await import('./services/taskReminder.service');
        await sendTaskReminders();
      } catch (e: any) {
        logger.warn(`[TaskReminderCron] Error: ${e.message}`);
      }
    });

    // CRM next-step reminders (every 5 minutes). Idempotent, in-app/email only.
    cron.schedule('*/5 * * * *', async () => {
      try {
        const { drainDueReminders } = await import('./services/crm/crmNext.service');
        const { prisma } = await import('./utils/database');
        await drainDueReminders(prisma);
      } catch (e: any) {
        logger.warn(`[ReminderCron] Error: ${e.message}`);
      }
    });

    // Invoice overdue check
    cron.schedule('0 9 * * *', async () => {
      try {
        await scanOverdueInvoices();
      } catch (e: any) {
        logger.error('[InvoiceCron] Error:', e.message);
      }
    });

    // Payment-anomaly outbox: deliver durable alerts to the operator desk.
    // The outbox row is written in the same transaction as the anomaly, so a
    // crash between commit and delivery cannot lose the alert. Opt out with
    // OUTBOX_DISPATCHER=false for local-only deployments.
    if (process.env.OUTBOX_DISPATCHER !== 'false') {
      const runOutboxSweep = async () => {
        try {
          const result = await dispatchDueWebhookOutbox();
          if (result.sent > 0 || result.failed > 0) {
            logger.info(
              `[OutboxDispatcher] sent=${result.sent} failed=${result.failed} skipped=${result.skipped}`,
            );
          }
        } catch (e: any) {
          logger.warn(`[OutboxDispatcher] sweep failed: ${e.message}`);
        }
      };
      setTimeout(() => void runOutboxSweep(), 15_000).unref();
      cron.schedule('* * * * *', () => void runOutboxSweep());
      logger.info('[OutboxDispatcher] every minute');
    }

    // Reconciliation backfill: catch invoice payments whose Square webhook
    // was missed or whose reconciliation failed before the match row committed.
    if (process.env.RECONCILIATION_SWEEP !== 'false') {
      const runReconciliationSweep = async () => {
        try {
          const result = await reconcileRecentSquarePayments();
          if (result.matched || result.queued || result.orphan || result.errors) {
            logger.info(
              `[ReconciliationSweep] scanned=${result.scanned} matched=${result.matched} queued=${result.queued} orphan=${result.orphan} duplicates=${result.duplicates} errors=${result.errors}`,
            );
          }
        } catch (e: any) {
          logger.warn(`[ReconciliationSweep] sweep failed: ${e.message}`);
        }
      };
      setTimeout(() => void runReconciliationSweep(), 30_000).unref();
      cron.schedule('*/15 * * * *', () => void runReconciliationSweep());
      logger.info('[ReconciliationSweep] every 15 minutes');
    }
  } catch (err: any) {
    logger.warn(`Cron initialization warning: ${err?.message ?? err}`);
  }
});

// Graceful shutdown
const handleShutdown = async () => {
  logger.info('Closing HTTP server gracefully...');
  if (inProcessWorkerHandle) {
    await inProcessWorkerHandle.stop();
  }
  httpServer.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
};

process.on('SIGTERM', handleShutdown);
process.on('SIGINT', handleShutdown);

export default httpServer;
