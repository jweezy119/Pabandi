import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendMessage: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('../telegram-bot.service', () => ({
  telegramBot: { api: { sendMessage: mocks.sendMessage } },
}));

vi.mock('../../utils/database', () => ({
  prisma: {
    user: { findMany: mocks.findMany },
  },
}));

import { telegramNotificationService } from '../telegram-notification.service';

const CHAT_VARS = [
  'OPERATOR_TELEGRAM_CHAT_ID',
  'COORDINATOR_TELEGRAM_CHAT_ID',
  'TELEGRAM_LP_CHAT_ID',
  'TELEGRAM_OPERATOR_CHAT_ID',
  'TELEGRAM_ADMIN_CHAT_ID',
] as const;

const originals = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of CHAT_VARS) {
    originals.set(key, process.env[key]);
    delete process.env[key];
  }
  mocks.sendMessage.mockReset();
  mocks.findMany.mockReset();
  mocks.sendMessage.mockResolvedValue({ message_id: 1 });
});

afterEach(() => {
  for (const key of CHAT_VARS) {
    const value = originals.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originals.clear();
});

describe('telegram operator alerts', () => {
  it('sends a plain-text alert to the configured operator chat', async () => {
    process.env.OPERATOR_TELEGRAM_CHAT_ID = '12345';

    await expect(telegramNotificationService.sendOperatorAlert('🚨 test anomaly')).resolves.toBe(true);

    expect(mocks.sendMessage).toHaveBeenCalledWith('12345', '🚨 test anomaly');
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it('falls back to administrators with Telegram linked when no chat is configured', async () => {
    mocks.findMany.mockResolvedValue([{ telegramId: '111' }, { telegramId: '222' }]);

    await expect(
      telegramNotificationService.sendOperatorAlert('🚨 fallback alert'),
    ).resolves.toBe(true);

    expect(mocks.sendMessage).toHaveBeenCalledWith('111', '🚨 fallback alert');
    expect(mocks.sendMessage).toHaveBeenCalledWith('222', '🚨 fallback alert');
  });

  it('returns false when there is no chat and no admin can receive it', async () => {
    mocks.findMany.mockResolvedValue([]);

    await expect(
      telegramNotificationService.sendOperatorAlert('🚨 undelivered alert'),
    ).resolves.toBe(false);

    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });

  it('returns false when Telegram rejects the send', async () => {
    process.env.TELEGRAM_OPERATOR_CHAT_ID = '999';
    mocks.sendMessage.mockRejectedValue(new Error('chat not found'));

    await expect(
      telegramNotificationService.sendOperatorAlert('🚨 failed alert'),
    ).resolves.toBe(false);

    expect(mocks.sendMessage).toHaveBeenCalledWith('999', '🚨 failed alert');
  });
});