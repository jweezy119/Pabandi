import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { telegramService } from '../services/telegram.service';
import { telegramBot, telegramWebhookHandler, setupTelegramMenuButton } from '../services/telegram-bot.service';

const router = Router();

// POST /api/v1/telegram/setup - Setup bot with token
router.post('/setup', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessId, botToken } = req.body;

    if (!businessId || !botToken) {
      res.status(400).json({ success: false, error: 'businessId and botToken are required' });
      return;
    }

    // Validate token format (basic check)
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
      res.status(400).json({ success: false, error: 'Invalid bot token format' });
      return;
    }

    // Initialize bot
    const result = await telegramService.initialize(botToken, businessId);
    if (!result.success) {
      res.status(400).json({ success: false, error: result.error || 'Failed to initialize bot' });
      return;
    }

    // Save/update in DB
    await prisma.telegramBot.upsert({
      where: { businessId },
      update: { botToken, botUsername: result.username, isActive: true },
      create: { businessId, botToken, botUsername: result.username, isActive: true },
    });

    res.json({ success: true, data: { botUsername: result.username, isActive: true } });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/telegram/:businessId/send - Send message
router.post('/:businessId/send', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessId } = req.params;
    const { chatId, message, parse_mode, buttons } = req.body;

    if (!chatId || !message) {
      res.status(400).json({ success: false, error: 'chatId and message are required' });
      return;
    }

    let result;
    if (buttons && Array.isArray(buttons)) {
      result = await telegramService.sendInlineKeyboard(businessId, chatId, message, buttons);
    } else {
      result = await telegramService.sendMessage(businessId, chatId, message, { parse_mode });
    }

    if (!result.success) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    res.json({ success: true, data: { messageId: result.messageId } });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/telegram/:businessId/broadcast - Broadcast to multiple chats
router.post('/:businessId/broadcast', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessId } = req.params;
    const { chatIds, message, parse_mode } = req.body;

    if (!Array.isArray(chatIds) || !message) {
      res.status(400).json({ success: false, error: 'chatIds (array) and message are required' });
      return;
    }

    const results = [];
    for (const chatId of chatIds) {
      const result = await telegramService.sendMessage(businessId, chatId, message, { parse_mode });
      results.push({ chatId, ...result });
    }

    const successCount = results.filter(r => r.success).length;
    res.json({ success: true, data: { total: chatIds.length, sent: successCount, results } });
  } catch (error) {
    next(error);
  }
});

import ipaddr from 'ipaddr.js';

const TELEGRAM_CIDRS = [
  ipaddr.parseCIDR('149.154.160.0/20'),
  ipaddr.parseCIDR('91.108.4.0/22'),
];

function isTelegramIp(clientIp: string): boolean {
  try {
    const cleanIp = clientIp.replace(/^::ffff:/, '');
    const addr = ipaddr.parse(cleanIp);
    return TELEGRAM_CIDRS.some(([range, bits]) => (addr as any).match(range, bits));
  } catch {
    return false;
  }
}

// POST /api/v1/telegram/webhook - Main bot webhook (handles verification, commands, LP alerts)
router.post('/webhook', (req: Request, res: Response, next: NextFunction) => {
  const secretToken = process.env.TELEGRAM_BOT_SECRET || process.env.TELEGRAM_WEBHOOK_SECRET;
  const incomingHeader = req.headers['x-telegram-bot-api-secret-token'];
  const clientIp = (req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');

  if (process.env.NODE_ENV === 'production') {
    if (!secretToken) {
      logger.error('[TelegramWebhook] FATAL: TELEGRAM_BOT_SECRET is missing from environment.');
      return res.status(500).json({ success: false, error: 'Server configuration error' });
    }
    const incomingStr = typeof incomingHeader === 'string' ? incomingHeader : '';
    const isValidToken =
      incomingStr.length > 0 &&
      Buffer.byteLength(incomingStr) === Buffer.byteLength(secretToken) &&
      crypto.timingSafeEqual(Buffer.from(incomingStr), Buffer.from(secretToken));

    if (!isValidToken) {
      logger.warn(`[TelegramWebhook] Unauthorized webhook request from ${clientIp} rejected (invalid secret token)`);
      return res.status(403).json({ success: false, error: 'Unauthorized webhook source' });
    }
  }

  if (telegramWebhookHandler) {
    return (telegramWebhookHandler as any)(req, res, next);
  }
  return res.status(503).json({ success: false, message: 'Telegram bot not initialized' });
});

// GET /api/v1/telegram/set-webhook - Register webhook with Telegram
router.get('/set-webhook', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!telegramBot) {
      return res.status(503).json({ success: false, message: 'Telegram bot not initialized' });
    }
    const secretToken = process.env.TELEGRAM_BOT_SECRET || process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!secretToken) {
      return res.status(500).json({ success: false, error: 'TELEGRAM_BOT_SECRET environment variable is missing.' });
    }
    const apiUrl = process.env.API_URL || 'https://api.pabandi.com';
    const webhookUrl = `${apiUrl}/api/v1/telegram/webhook`;

    await telegramBot.api.setWebhook(webhookUrl, { secret_token: secretToken });
    return res.json({ success: true, message: `Webhook registered to ${webhookUrl} with secret token verification` });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to set webhook' });
  }
});

// POST /api/v1/telegram/set-menu-button - Configure the persistent Mini App button in chat
router.post('/set-menu-button', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { url } = req.body;
    const result = await setupTelegramMenuButton(url);
    if (!result?.success) {
      return res.status(500).json(result);
    }
    return res.json({ success: true, message: `Menu button configured for ${result.url}` });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/telegram/webhook/:botToken - Incoming messages (long-polling fallback + webhook support)
router.post('/webhook/:botToken', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { botToken } = req.params;
    const update = req.body;

    // Find business by token
    const botRecord = await prisma.telegramBot.findFirst({ where: { botToken } });
    if (!botRecord) {
      res.status(404).json({ success: false, error: 'Bot not found' });
      return;
    }

    await telegramService.handleUpdate(botRecord.businessId, update);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/telegram/:businessId/status - Bot status
router.get('/:businessId/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessId } = req.params;
    const dbRecord = await prisma.telegramBot.findUnique({ where: { businessId } });
    const runtimeInfo = await telegramService.getBotInfo(businessId);

    res.json({
      success: true,
      data: {
        isActive: runtimeInfo.isActive,
        username: dbRecord?.botUsername,
        dbActive: dbRecord?.isActive,
        configured: !!dbRecord,
      },
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/telegram/:businessId - Disable bot
router.delete('/:businessId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { businessId } = req.params;
    await telegramService.stopBot(businessId);
    await prisma.telegramBot.updateMany({
      where: { businessId },
      data: { isActive: false },
    });
    res.json({ success: true, message: 'Bot disabled' });
  } catch (error) {
    next(error);
  }
});

export default router;
