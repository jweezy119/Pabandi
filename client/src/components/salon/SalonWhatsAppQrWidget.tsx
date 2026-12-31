import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { buildWaMeUrl, interpolateWaTemplate, type WaCountry } from '../../lib/whatsapp';

export interface SalonWhatsAppQrWidgetProps {
  salonName: string;
  whatsappPhone?: string | null;
  defaultService?: string;
  country?: WaCountry;
  showFloatingButton?: boolean;
}

export default function SalonWhatsAppQrWidget({
  salonName,
  whatsappPhone,
  defaultService = 'an appointment',
  country = 'PK',
  showFloatingButton = true,
}: SalonWhatsAppQrWidgetProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const inquiryText = interpolateWaTemplate(
    "Hi {salonName}, I'd like to book {service} / ask about availability.",
    { salonName: salonName || 'the salon', service: defaultService },
  );
  const waUrl = buildWaMeUrl(whatsappPhone, inquiryText, country);

  useEffect(() => {
    if (!waUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(waUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#0b1b1e', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [waUrl]);

  if (!waUrl) {
    return (
      <div
        data-testid="salon-wa-fallback"
        className="rounded-2xl border border-slate-200 bg-white/80 p-4 text-sm text-slate-700 flex flex-wrap items-center justify-between gap-2"
      >
        <span>Call or book online directly with {salonName || 'this salon'}.</span>
      </div>
    );
  }

  return (
    <>
      <section
        data-testid="salon-wa-qr-card"
        className="rounded-2xl border border-emerald-200/80 bg-white/90 p-5 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-5"
      >
        <div className="space-y-2 text-center sm:text-left">
          <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
            WhatsApp Counter QR · Click-to-Chat
          </p>
          <h3 className="text-lg font-bold text-slate-900">
            Book {salonName} on WhatsApp
          </h3>
          <p className="text-xs text-slate-600 max-w-md">
            Scan at the salon counter or tap below to start a WhatsApp inquiry with a prefilled booking message. No client app required.
          </p>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="salon-wa-cta"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              WhatsApp us
            </a>
            {qrDataUrl ? (
              <a
                href={qrDataUrl}
                download={`${(salonName || 'salon').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-whatsapp-qr.png`}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Download QR poster
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(waUrl).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2500);
                }).catch(() => {});
              }}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copied ? 'Link copied' : 'Copy link'}
            </button>
          </div>
        </div>

        {qrDataUrl ? (
          <div className="shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
            <img
              src={qrDataUrl}
              alt={`WhatsApp booking QR code for ${salonName}`}
              width={168}
              height={168}
              className="block rounded-lg"
            />
          </div>
        ) : null}
      </section>

      {showFloatingButton ? (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`WhatsApp ${salonName}`}
          data-testid="salon-wa-floating"
          className="fixed bottom-5 right-5 z-40 inline-flex min-h-[48px] items-center gap-2 rounded-full bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg hover:bg-emerald-700"
        >
          <span aria-hidden="true">💬</span>
          <span>WhatsApp us</span>
        </a>
      ) : null}
    </>
  );
}
