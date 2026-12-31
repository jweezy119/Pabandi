import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, ClaySelect, Input } from '../primitives';
import {
  formatWorkspaceMoney,
  resolveWorkspaceRegion,
  type WorkspaceCountry,
} from '../../config/verticalWorkspaces';

export interface WorkspaceRegionSettingsProps {
  verticalLabel: string;
  cashModeLabel: string;
  fallbackCountry?: WorkspaceCountry;
  profileForm: Record<string, any>;
  squareStatus?: {
    configured?: boolean;
    mode?: string;
    env?: string;
    webhookSecretConfigured?: boolean;
  } | null;
  saving?: boolean;
  simpleMode: boolean;
  dockMode: 'pill' | 'sidebar';
  isLight: boolean;
  onChangeProfile: (patch: Record<string, any>) => void;
  onSave: (event: FormEvent) => void;
  onToggleSimple: () => void;
  onToggleDockMode: () => void;
  onToggleTheme: () => void;
  onOpenTrustPassport?: () => void;
  onTestSquareCheckout?: () => void;
  hasTestTarget?: boolean;
}

export default function WorkspaceRegionSettings({
  verticalLabel,
  cashModeLabel,
  fallbackCountry = 'US',
  profileForm,
  squareStatus,
  saving = false,
  simpleMode,
  dockMode,
  isLight,
  onChangeProfile,
  onSave,
  onToggleSimple,
  onToggleDockMode,
  onToggleTheme,
  onOpenTrustPassport,
  onTestSquareCheckout,
  hasTestTarget = false,
}: WorkspaceRegionSettingsProps) {
  const { country, currency, isUS, phonePlaceholder } = resolveWorkspaceRegion(profileForm, fallbackCountry);

  return (
    <form className="space-y-4" onSubmit={onSave} data-testid="workspace-region-settings">
      <section className="salon-card p-6 space-y-5">
        <div className="salon-card-heading">
          <div>
            <p className="salon-eyebrow">{verticalLabel} · Region &amp; Payout</p>
            <h2>Business profile &amp; payment rails</h2>
            <p className="salon-muted text-sm mt-1">
              {isUS
                ? 'United States (USD): Square Card, Apple Pay, and Google Pay protected deposits with automatic webhook confirmation.'
                : 'Pakistan (PKR): Direct-to-merchant Raast, IBAN, JazzCash, and EasyPaisa protected deposits. Pabandi never holds or fronts PKR.'}
            </p>
          </div>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ClaySelect
            label="Business location / Country"
            value={country}
            options={[
              { value: 'US', label: 'United States (USD)' },
              { value: 'PK', label: 'Pakistan (PKR)' },
            ]}
            onChange={(val) =>
              onChangeProfile({
                country: val,
                currency: val === 'US' ? 'USD' : 'PKR',
              })
            }
          />
          <ClaySelect
            label="Currency"
            value={currency}
            options={[
              { value: 'USD', label: 'USD ($)' },
              { value: 'PKR', label: 'PKR (Rs)' },
            ]}
            onChange={(val) =>
              onChangeProfile({
                currency: val,
                country: val === 'USD' ? 'US' : 'PK',
              })
            }
          />

          <Input
            label="Business legal / display name"
            value={profileForm.legalName ?? profileForm.businessName ?? ''}
            onChange={(e) => onChangeProfile({ legalName: e.target.value })}
            placeholder={`Your ${verticalLabel} name`}
          />
          <Input
            label={isUS ? 'US Mobile / SMS' : 'WhatsApp business number'}
            value={profileForm.phone ?? ''}
            onChange={(e) => onChangeProfile({ phone: e.target.value })}
            placeholder={phonePlaceholder}
          />

          {isUS ? (
            <>
              <Input
                label="Service address / ZIP"
                value={profileForm.address ?? ''}
                onChange={(e) => onChangeProfile({ address: e.target.value })}
                placeholder="123 Main St, Austin, TX 78701"
              />
              <Input
                label="Timezone"
                value={profileForm.timezone ?? 'America/Chicago'}
                onChange={(e) => onChangeProfile({ timezone: e.target.value })}
                placeholder="America/New_York"
              />
              <Input
                label="Free pilot booking limit"
                type="number"
                value={String(profileForm.freePilotLimit ?? 3)}
                onChange={(e) => onChangeProfile({ freePilotLimit: Number(e.target.value) || 0 })}
              />
              <Input
                label="Per-booking fee (USD cents)"
                type="number"
                value={String(profileForm.perBookingFeeCents ?? 150)}
                onChange={(e) => onChangeProfile({ perBookingFeeCents: Number(e.target.value) || 0 })}
              />
            </>
          ) : (
            <>
              <Input
                label="Account title"
                value={profileForm.accountTitle ?? profileForm.merchantDeposit?.accountTitle ?? ''}
                onChange={(e) => onChangeProfile({ accountTitle: e.target.value })}
                placeholder="Merchant account title"
              />
              <Input
                label="Merchant Raast ID"
                value={profileForm.raastId ?? profileForm.merchantDeposit?.raastId ?? ''}
                onChange={(e) => onChangeProfile({ raastId: e.target.value })}
                placeholder="03001234567 or Raast alias"
              />
              <Input
                label="IBAN"
                value={profileForm.iban ?? profileForm.merchantDeposit?.iban ?? ''}
                onChange={(e) => onChangeProfile({ iban: e.target.value })}
                placeholder="PK36SCBL0000001123456702"
              />
              <Input
                label="JazzCash number"
                value={profileForm.jazzCash ?? profileForm.merchantDeposit?.jazzCash ?? ''}
                onChange={(e) => onChangeProfile({ jazzCash: e.target.value })}
                placeholder="03001234567"
              />
              <Input
                label="EasyPaisa number"
                value={profileForm.easyPaisa ?? profileForm.merchantDeposit?.easyPaisa ?? ''}
                onChange={(e) => onChangeProfile({ easyPaisa: e.target.value })}
                placeholder="03451234567"
              />
              <Input
                label="Per-booking fee (PKR)"
                type="number"
                value={String(profileForm.perBookingFeePKR ?? 0)}
                onChange={(e) => onChangeProfile({ perBookingFeePKR: Number(e.target.value) || 0 })}
              />
            </>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-[var(--salon-ink)] pt-1">
          <input
            type="checkbox"
            checked={profileForm.cashAtLocationEnabled !== false && profileForm.cashAtSalonEnabled !== false}
            onChange={(e) =>
              onChangeProfile({
                cashAtLocationEnabled: e.target.checked,
                cashAtSalonEnabled: e.target.checked,
              })
            }
          />
          Allow offline {cashModeLabel} option (clearly marked as no online deposit)
        </label>

        {isUS ? (
          <div className="rounded-2xl border border-[var(--salon-line)] bg-[var(--salon-surface-solid)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="font-semibold text-sm text-[var(--salon-ink)]">
                Square Payments (USA) —{' '}
                {squareStatus?.configured
                  ? `Connected (${squareStatus.env || 'production'})`
                  : 'Not configured — use offline mode'}
              </p>
              <p className="text-xs text-[var(--salon-muted)]">
                Webhook verification: {squareStatus?.webhookSecretConfigured ? 'Signed & active' : 'Pending secret'} ·
                Pilot fee: {formatWorkspaceMoney((Number(profileForm.perBookingFeeCents ?? 150)) / 100, 'USD')}
              </p>
            </div>
            {onTestSquareCheckout ? (
              <Button type="button" variant="secondary" onClick={onTestSquareCheckout}>
                {hasTestTarget ? 'Test Square checkout' : 'Create test order'}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="salon-quiet-strip">
          <span>
            {isUS
              ? 'Protected Deposits · Square Card & Apple Pay · Instant booking confirmation'
              : 'Protected Deposits · Verified receipts · Pabandi never holds or fronts PKR'}
          </span>
          <div className="salon-quiet-actions">
            {onOpenTrustPassport ? (
              <button type="button" className="underline" onClick={onOpenTrustPassport}>
                Trust Passport
              </button>
            ) : null}
            <Link to="/trust/passports">Open Trust OS</Link>
          </div>
        </div>
      </section>

      <section className="salon-card p-6">
        <div className="salon-card-heading">
          <div>
            <h2>Workspace preferences</h2>
            <p className="salon-muted text-sm">
              Simple Mode keeps daily operations calm. Advanced reveals Trust Passport, reporting, and extra tools.
            </p>
          </div>
          <div className="salon-toggle-stack">
            <button type="button" className={`salon-toggle ${simpleMode ? 'is-on' : ''}`} onClick={onToggleSimple} aria-pressed={simpleMode}>
              Simple mode
            </button>
            <button type="button" className={`salon-toggle ${!simpleMode ? 'is-on' : ''}`} onClick={onToggleSimple} aria-pressed={!simpleMode}>
              Advanced mode
            </button>
            <button type="button" className="salon-toggle" onClick={onToggleDockMode}>
              {dockMode === 'pill' ? 'Pill dock' : 'Expanded sidebar'}
            </button>
            <button type="button" className="salon-toggle" onClick={onToggleTheme}>
              {isLight ? 'Dark theme' : 'Light theme'}
            </button>
          </div>
        </div>
      </section>
    </form>
  );
}
