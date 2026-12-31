import { useEffect, useState } from 'react';
import { Button } from './primitives';
import { buildWaShareUrl } from '../lib/whatsapp';
import {
  DEFAULT_TEMPLATES,
  renderWaTemplate,
  SAMPLE_WA_VARIABLES,
  validateWaTemplate,
  WA_ALLOWED_VARIABLES,
  WA_LOCALES,
  WA_TEMPLATE_KEYS,
  WA_TEMPLATE_LABELS,
  type WaLocale,
  type WaTemplate,
  type WaTemplateKey,
} from '../pages/contact/whatsappTemplates';

interface Props {
  templates: WaTemplate[];
  onDraftChange: (next: WaTemplate[]) => void;
  onSave: (next: WaTemplate[]) => Promise<void>;
  saving?: boolean;
  message?: string;
}

function updatedLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not saved' : date.toLocaleString();
}

export function WhatsAppTemplateLibrary({ templates, onDraftChange, onSave, saving, message }: Props) {
  const [draft, setDraft] = useState<WaTemplate[]>(templates.length > 0 ? templates : DEFAULT_TEMPLATES);

  useEffect(() => {
    setDraft(templates);
  }, [templates]);

  const updateTemplate = (key: WaTemplateKey, locale: WaLocale, patch: Partial<WaTemplate>) => {
    const next = draft.map((item) =>
      item.key === key && item.locale === locale
        ? { ...item, ...patch, updatedAt: patch.updatedAt ?? new Date().toISOString() }
        : item,
    );
    setDraft(next);
    onDraftChange(next);
  };

  const insertVariable = (template: WaTemplate, variable: string) => {
    const separator = template.body.length === 0 || template.body.endsWith('\n') ? '' : ' ';
    updateTemplate(template.key, template.locale, {
      body: `${template.body}${separator}{{${variable}}}`,
    });
  };

  const hasErrors = draft.some((template) => validateWaTemplate(template).length > 0);

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--warm-ink)]">WhatsApp templates</h2>
          <p className="mt-1 text-sm text-[var(--soft-stone)]">
            Editable English and Roman Urdu messages for booking, reminders, waitlist openings and reviews. Variables are filled per guest; nothing is auto-sent without an owner action or a connected provider.
          </p>
        </div>
        <Button onClick={() => onSave(draft)} disabled={saving || hasErrors}>
          {saving ? 'Saving…' : 'Save WhatsApp templates'}
        </Button>
      </div>

      {message ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{message}</div>
      ) : null}

      {hasErrors ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          Fix the highlighted templates before saving. Allowed variables: {WA_ALLOWED_VARIABLES.join(', ')}.
        </div>
      ) : null}

      {WA_TEMPLATE_KEYS.map((key) => (
        <div key={key} className="rounded-xl border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-[var(--warm-ink)]">{WA_TEMPLATE_LABELS[key]}</h3>
              <p className="text-xs text-[var(--soft-stone)]">
                {draft.filter((item) => item.key === key && item.enabled).length} of 2 active
              </p>
            </div>
            <code className="rounded bg-slate-100 px-2 py-1 font-mono text-[11px] text-slate-700">{key}</code>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {WA_LOCALES.map((locale) => {
              const template = draft.find((item) => item.key === key && item.locale === locale)!;
              const errors = validateWaTemplate(template);
              const preview = renderWaTemplate(template, SAMPLE_WA_VARIABLES);
              return (
                <div key={locale} className={`rounded-xl border p-3 ${errors.length > 0 ? 'border-rose-200 bg-rose-50/40' : 'border-slate-200'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                      {locale === 'en' ? 'EN' : 'UR'}
                    </span>
                    <input
                      aria-label={`${WA_TEMPLATE_LABELS[key]} ${locale === 'en' ? 'English' : 'Roman Urdu'} name`}
                      value={template.name}
                      onChange={(event) => updateTemplate(template.key, template.locale, { name: event.target.value })}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-sm text-slate-800"
                    />
                    <button
                      type="button"
                      role="switch"
                      aria-checked={template.enabled}
                      aria-label={`${WA_TEMPLATE_LABELS[key]} ${locale === 'en' ? 'English' : 'Roman Urdu'} enabled`}
                      onClick={() => updateTemplate(template.key, template.locale, { enabled: !template.enabled })}
                      className={`rounded-full border px-2 py-1 text-xs font-semibold ${
                        template.enabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {template.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <span className="text-xs text-slate-500">Updated {updatedLabel(template.updatedAt)}</span>
                  </div>

                  <label className="mt-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">Message</label>
                  <textarea
                    value={template.body}
                    aria-label={`${WA_TEMPLATE_LABELS[key]} ${locale === 'en' ? 'English' : 'Roman Urdu'} message`}
                    onChange={(event) => updateTemplate(template.key, template.locale, { body: event.target.value })}
                    rows={5}
                    className="mt-1 w-full resize-y rounded-lg border border-slate-200 p-2 text-xs leading-relaxed text-slate-800"
                  />

                  <div className="mt-2 flex flex-wrap gap-1">
                    {WA_ALLOWED_VARIABLES.map((variable) => (
                      <button
                        key={variable}
                        type="button"
                        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-50"
                        onClick={() => insertVariable(template, variable)}
                        title={`Insert {{${variable}}}`}
                      >
                        {'{{' + variable + '}}'}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-700 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">Preview</p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          onClick={() => {
                            navigator.clipboard?.writeText(preview.text).catch(() => {});
                          }}
                        >
                          Copy quick reply
                        </button>
                        <button
                          type="button"
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                          onClick={() => {
                            const def = DEFAULT_TEMPLATES.find((t) => t.key === key && t.locale === locale);
                            if (def) updateTemplate(key, locale, { body: def.body, name: def.name });
                          }}
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap">{preview.text}</p>
                    <p className="truncate font-mono text-[10px] text-emerald-700" title={buildWaShareUrl(preview.text)}>
                      wa.me preview: {buildWaShareUrl(preview.text)}
                    </p>
                    {preview.unknown.length > 0 ? (
                      <p className="text-rose-700">Unknown variables: {preview.unknown.map((name) => `{{${name}}}`).join(', ')}</p>
                    ) : null}
                  </div>

                  {errors.length > 0 ? (
                    <ul className="mt-2 list-decimal pl-4 text-xs text-rose-700">
                      {errors.map((error) => <li key={error}>{error}</li>)}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}