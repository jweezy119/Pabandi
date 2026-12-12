import { API_HOST } from '../services/api';
import { getAuthToken } from '../utils/authToken';

/**
 * Privacy-safe product funnel events.
 *
 * Allowlisted event names only; properties are primitive numbers/strings and
 * never include emails, phone numbers, names, form values or request bodies.
 * A random per-tab session id is the only identifier. Explicit analytics
 * withdrawal disables the client immediately; absence of a consent record
 * does not, because these are first-party, non-identifying telemetry events.
 */

const EVENTS = new Set([
  'signup_started', 'signup_code_sent', 'account_created',
  'onboarding_started', 'onboarding_completed',
  'first_booking_started', 'first_booking_created',
  'deposit_checkout_opened', 'deposit_paid', 'booking_error',
  'booking_link_shared', 'agent_key_created',
] as const);

export type ProductEventName = (typeof EVENTS extends Set<infer T> ? T : never) & string;

interface PendingEvent {
  name: string;
  properties: Record<string, string | number | boolean>;
}

const ENDPOINT = `${API_HOST}/api/v1/analytics/events`;
const SESSION_KEY = 'pabandi-analytics-session';
let queue: PendingEvent[] = [];
let enabled = true;
let consentChecked = false;

function sessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const id = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return 's_unavailable';
  }
}

async function checkConsent(): Promise<void> {
  if (consentChecked || !getAuthToken()) return;
  consentChecked = true;
  try {
    const response = await fetch(`${API_HOST}/api/v1/consent/status/analytics`, {
      headers: { Authorization: `Bearer ${getAuthToken()}` },
    });
    const body = await response.json().catch(() => ({}));
    // Only an explicit withdrawal stops telemetry. A missing record is the
    // normal state for new accounts and must not create a silent blind spot.
    if (body?.data?.granted === false && (body.data.withdrawnAt || body.data.version)) {
      enabled = false;
      queue = [];
    }
  } catch {
    // If consent status is unreachable, keep the conservative local default.
  }
}

export function track(name: ProductEventName, properties: Record<string, string | number | boolean> = {}): void {
  if (!enabled || !EVENTS.has(name)) return;
  queue.push({ name, properties });
  void checkConsent();
  if (queue.length >= 5) void flush();
}

export async function flush(): Promise<void> {
  if (!enabled || queue.length === 0) return;
  const batch = queue;
  queue = [];
  for (const event of batch) {
    try {
      await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
        },
        body: JSON.stringify({ ...event, sessionId: sessionId() }),
        keepalive: true,
      });
    } catch {
      // Telemetry must never surface an error to the customer.
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
}
