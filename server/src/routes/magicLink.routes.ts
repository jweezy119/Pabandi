import { Router, Request, Response } from 'express';
import { prisma } from '../utils/database';
import { getPublicComplianceStatus } from '../services/passport/publicVerification';
import { resolveSquareCredentials, salonAppointmentNote, squareEnvironment } from '../services/square-connection.service';
import { logger } from '../utils/logger';

const router = Router();
const GUARANTEED_RATE = Number(process.env.PLATFORM_FX_RATE_USD_PKR) || 280.00;

/**
 * POST /api/v1/public/magic/:id/consent
 * Records immutable US State BAR electronic authorization (timestamp, IP, returnOldParts, approved total)
 * before the customer pays their repair deposit.
 */
router.post('/:id/consent', async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id?.trim();
    if (!rawId || /^\d+$/.test(rawId)) {
      return res.status(400).json({ success: false, error: 'Valid repair order ID required' });
    }
    const { autoRepairService } = await import('../services/autoRepair.service');
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const result = await autoRepairService.recordCustomerConsent(rawId, {
      returnOldParts: Boolean(req.body?.returnOldParts),
      customerSignatureName: req.body?.customerSignatureName ? String(req.body.customerSignatureName) : undefined,
      ip,
      userAgent: String(req.headers['user-agent'] || ''),
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Could not record authorization' });
  }
});

/**
 * POST /api/v1/public/magic/:id/confirm-pickup
 * Zero-login vehicle pickup confirmation & escrow release once repair is READY and balance is $0.
 */
router.post('/:id/confirm-pickup', async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id?.trim();
    if (!rawId || /^\d+$/.test(rawId)) {
      return res.status(400).json({ success: false, error: 'Valid repair order ID required' });
    }
    const { autoRepairService } = await import('../services/autoRepair.service');
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const result = await autoRepairService.confirmCustomerPickup(rawId, {
      ip,
      userAgent: String(req.headers['user-agent'] || ''),
      note: req.body?.note ? String(req.body.note) : undefined,
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Could not confirm vehicle pickup' });
  }
});

/**
 * POST /api/v1/public/magic/:id/salon-deposit
 * Client acknowledges the protected deposit by entering the unique ref code
 * (and optionally a receipt file name). This marks the appointment's deposit
 * Pending for owner/coordinator confirmation; it never confirms payment.
 */
router.post('/:id/salon-deposit', async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id?.trim();
    if (!rawId) return res.status(400).json({ success: false, error: 'Magic link ID is required' });
    const salonRecord = await prisma.crmCustomRecord.findUnique({
      where: { id: rawId },
      include: { object: true },
    });
    const data = (salonRecord?.data ?? {}) as Record<string, any>;
    const isSalonAppointment = salonRecord?.object?.pluralName === 'Appointments'
      && Boolean(data.guest_name)
      && Boolean(data.start_at);
    const isHomeServiceJob = Boolean(salonRecord)
      && (`${salonRecord?.object?.name ?? ''}|${salonRecord?.object?.pluralName ?? ''}`).toLowerCase().includes('home service');
    if (!salonRecord || (!isSalonAppointment && !isHomeServiceJob)) {
      return res.status(404).json({ success: false, error: 'Record not found' });
    }

    const mode = String(req.body?.mode ?? '').toLowerCase();
    if (mode === 'cash_at_salon' || mode === 'cash_at_property' || mode === 'cash_offline') {
      if (['Completed', 'Complete', 'Cancelled', 'No-Show'].includes(String(data.status ?? ''))) {
        return res.status(409).json({ success: false, error: 'This record is no longer open' });
      }
      if (data.deposit_status === 'CONFIRMED' && data.deposit_paid === true) {
        return res.json({ success: true, idempotent: true, data: { depositStatus: 'CONFIRMED', paymentMode: data.payment_mode } });
      }
      const cashLabel = isHomeServiceJob ? 'Cash at Property' : 'Cash at Salon';
      data.deposit_status = isHomeServiceJob ? 'CASH_AT_PROPERTY' : 'CASH_AT_SALON';
      data.payment_mode = cashLabel;
      data.deposit_paid = false;
      data.audit_log = [
        ...(Array.isArray(data.audit_log) ? data.audit_log : []),
        { at: new Date().toISOString(), action: isHomeServiceJob ? 'client_selected_cash_at_property' : 'guest_selected_cash_at_salon' },
      ];
      await prisma.crmCustomRecord.update({ where: { id: salonRecord!.id }, data: { data } });
      return res.json({ success: true, data: { depositStatus: data.deposit_status, paymentMode: cashLabel } });
    }

    const refCode = String(req.body?.refCode ?? data.ref_code ?? '').trim();
    if (!refCode || refCode !== String(data.ref_code ?? '')) {
      return res.status(400).json({ success: false, error: 'Ref code does not match this appointment' });
    }
    if (['Completed', 'Cancelled', 'No-Show'].includes(String(data.status ?? ''))) {
      return res.status(409).json({ success: false, error: 'This appointment is no longer open for deposit confirmation' });
    }

    if (data.deposit_status === 'CONFIRMED' || data.deposit_status === 'CASH_AT_SALON') {
      return res.json({ success: true, idempotent: true, data: { depositStatus: data.deposit_status, refCode, receiptFileName: data.receipt_file_name || null } });
    }
    data.deposit_status = 'DEPOSIT_PENDING';
    data.receipt_ref = refCode;
    data.receipt_file_name = req.body?.receiptFileName ? String(req.body.receiptFileName) : '';
    data.deposit_received_at = new Date().toISOString();
    await prisma.crmCustomRecord.update({ where: { id: salonRecord.id }, data: { data } });
    return res.json({ success: true, data: { depositStatus: 'DEPOSIT_PENDING', refCode, receiptFileName: data.receipt_file_name || null } });
  } catch (err: any) {
    logger.error(`[MagicLink] Salon deposit update failed: ${err.message}`);
    return res.status(500).json({ success: false, error: 'Could not record deposit acknowledgement' });
  }
});

/**
 * GET /api/v1/public/magic/:id
 * Resolves a public booking or invoice magic link without requiring authentication.
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id?.trim();
    if (!rawId) {
      return res.status(400).json({ success: false, error: 'Magic link ID is required' });
    }

    // IDOR Enumeration Guard: Block sequential integer enumeration (e.g. /1, /2, /3)
    if (/^\d+$/.test(rawId)) {
      return res.status(403).json({
        success: false,
        error: 'Sequential link enumeration is forbidden. Secure magic links must use the unguessable CUID reference.',
      });
    }

    // 0. Check RepairOrder (Agentic US Auto Repair Magic Link Tracker)
    const repairOrder = await prisma.repairOrder
      .findUnique({
        where: { id: rawId },
        include: {
          vehicle: true,
          business: {
            select: {
              id: true,
              name: true,
              logoUrl: true,
              slug: true,
              currency: true,
              trustScore: true,
              fairPriceScore: true,
              communicationScore: true,
              isVerified: true,
            },
          },
        },
      })
      .catch(() => null);

    if (repairOrder) {
      const depositUsd = Number(repairOrder.depositAmount) || Math.max(25, +(Number(repairOrder.totalAmount) * 0.25).toFixed(2));
      const totalUsd = Number(repairOrder.totalAmount) || depositUsd;
      const amountPaidUsd = Math.max(
        0,
        Number(repairOrder.amountPaid) || (repairOrder.depositPaid ? depositUsd : 0),
      );
      const remainingBalanceUsd = Math.max(0, +(totalUsd - amountPaidUsd).toFixed(2));
      const depositDueNowUsd = Math.max(0, +(depositUsd - amountPaidUsd).toFixed(2));
      const activeDueUsd =
        repairOrder.status === 'READY' && !repairOrder.finalPaid && remainingBalanceUsd > 0
          ? remainingBalanceUsd
          : depositDueNowUsd > 0
            ? depositDueNowUsd
            : depositUsd;
      const pkrAmount = Math.round(activeDueUsd * GUARANTEED_RATE);
      const clientName = repairOrder.clientName || 'Vehicle Owner';
      const bizName = repairOrder.business?.name || 'Pabandi Verified Auto Shop';
      const vehicleLabel = [repairOrder.vehicle?.year, repairOrder.vehicle?.make, repairOrder.vehicle?.model]
        .filter(Boolean)
        .join(' ') || `VIN ${repairOrder.vehicle?.vin || ''}`;
      const shareUrl = `https://pabandi.com/b/${repairOrder.id}`;
      const shareText = `Hi ${clientName}, track your ${vehicleLabel} repair at ${bizName} & approve your Fair-Price Verified estimate: ${shareUrl}`;
      const compliance = repairOrder.business?.id
        ? await getPublicComplianceStatus(repairOrder.business.id)
        : { status: 'INCOMPLETE' };

      return res.json({
        success: true,
        data: {
          type: 'repair_order',
          id: repairOrder.id,
          title: repairOrder.serviceType || 'Auto Repair Service',
          description: `${vehicleLabel}${repairOrder.vehicle?.vin ? ` · VIN ${repairOrder.vehicle.vin}` : ''}`,
          amount: activeDueUsd,
          totalAmount: totalUsd,
          depositAmount: depositUsd,
          amountPaid: amountPaidUsd,
          remainingBalanceUsd,
          finalPaid: Boolean(repairOrder.finalPaid),
          pickedUpAt: repairOrder.pickedUpAt ? repairOrder.pickedUpAt.toISOString() : null,
          odometerIn: repairOrder.odometerIn ?? null,
          odometerOut: repairOrder.odometerOut ?? null,
          obdCodes: repairOrder.obdCodes ?? [],
          obdExplanation: repairOrder.obdExplanation ?? null,
          taxRatePct: Number(repairOrder.taxRatePct) || 0,
          shopSuppliesFee: Number(repairOrder.shopSuppliesFee) || 0,
          returnOldParts: Boolean(repairOrder.returnOldParts),
          customerConsent: repairOrder.customerConsent ?? null,
          currency: repairOrder.business?.currency || 'USD',
          usdAmount: activeDueUsd,
          pkrAmount,
          rate: GUARANTEED_RATE,
          status: repairOrder.status,
          isPaid:
            (repairOrder.depositPaid && depositDueNowUsd <= 0) ||
            repairOrder.status === 'IN_PROGRESS' ||
            repairOrder.status === 'READY',
          isBookedByAgent: repairOrder.isBookedByAgent,
          fairPriceVerified: repairOrder.fairPriceVerified,
          fairPriceReport: repairOrder.fairPriceReport ?? null,
          itemizedEstimate: repairOrder.itemizedEstimate ?? null,
          dviPhotos: Array.isArray(repairOrder.dviPhotos) ? repairOrder.dviPhotos : [],
          visionProofHash: repairOrder.visionProofHash ?? null,
          visionProofReport: repairOrder.visionProofReport ?? null,
          vehicle: repairOrder.vehicle
            ? {
              id: repairOrder.vehicle.id,
              vin: repairOrder.vehicle.vin,
              year: repairOrder.vehicle.year,
              make: repairOrder.vehicle.make,
              model: repairOrder.vehicle.model,
              licensePlate: repairOrder.vehicle.licensePlate,
            }
            : null,
          business: {
            id: repairOrder.business?.id,
            name: bizName,
            logoUrl: repairOrder.business?.logoUrl ?? null,
            slug: repairOrder.business?.slug ?? null,
            trustScore: repairOrder.business?.trustScore ?? 85,
            fairPriceScore: repairOrder.business?.fairPriceScore ?? 85,
            communicationScore: repairOrder.business?.communicationScore ?? 85,
            isVerified: compliance.status === 'VERIFIED',
            verificationStatus: compliance.status,
          },
          client: {
            name: clientName,
            phone: repairOrder.clientPhone ?? null,
          },
          whatsappShareText: shareText,
          whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
        },
      });
    }

    // 1. Check Invoice by unguessable CUID
    let invoice = await prisma.invoice.findUnique({
      where: { id: rawId },
      include: { client: true },
    });

    if (invoice) {
      const business = invoice.businessId
        ? await prisma.business.findUnique({
          where: { id: invoice.businessId },
          select: { id: true, name: true, logoUrl: true, currency: true, trustScore: true, isVerified: true },
        })
        : null;

      let metadata: Record<string, any> = {};
      try {
        const parsed = JSON.parse(invoice.notes || '{}');
        metadata = parsed.metadata || parsed;
      } catch {
        // Plain text notes
      }

      const usdAmount = Number(invoice.subtotal) || 0;
      const pkrAmount = Math.round(usdAmount * GUARANTEED_RATE);
      const clientName = invoice.client?.name || 'Client';
      const bizName = business?.name || 'Verified Pabandi Merchant';
      const shareUrl = `https://pabandi.com/pay/${invoice.id}`;
      const shareText = `Hi ${clientName}, here is your secure payment link for ${bizName}: ${shareUrl}`;

      return res.json({
        success: true,
        data: {
          type: 'invoice',
          id: invoice.id,
          number: invoice.number,
          title: invoice.number ? `Invoice #${invoice.number}` : 'Professional Invoice',
          description: typeof metadata.text === 'string' ? metadata.text : (invoice.notes || 'Professional Services via Pabandi Escrow'),
          amount: usdAmount,
          currency: (metadata.currency as string) || business?.currency || 'USD',
          usdAmount,
          pkrAmount,
          rate: GUARANTEED_RATE,
          status: invoice.status,
          isPaid: invoice.status.toLowerCase() === 'paid',
          paidAt: invoice.paidAt,
          lpDispatched: Boolean(metadata.lpDispatched),
          platformFeeUsd: +(usdAmount * 0.03).toFixed(2),
          netUsdc: +(usdAmount * 0.97).toFixed(2),
          business: {
            id: business?.id ?? null,
            name: bizName,
            logoUrl: business?.logoUrl ?? null,
            trustScore: business?.trustScore ?? 70,
            isVerified: Boolean(business?.isVerified),
          },
          client: {
            id: invoice.client?.id ?? null,
            name: clientName,
            email: invoice.client?.email ?? null,
            phone: invoice.client?.phone ?? null,
          },
          whatsappShareText: shareText,
          whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
        },
      });
    }

    // 1b. Check Salon & Beauty appointment (custom CRM record)
    const salonRecord = await prisma.crmCustomRecord
      .findUnique({ where: { id: rawId }, include: { object: true } })
      .catch(() => null);
    if (salonRecord?.object?.pluralName === 'Appointments') {
      const data = (salonRecord.data ?? {}) as Record<string, any>;
      const isSalonAppointment = Boolean(data.guest_name) && Boolean(data.start_at);
      if (isSalonAppointment) {
        const businessId = salonRecord.businessId || salonRecord.serviceBusinessId;
        const [business, settings] = await Promise.all([
          businessId
            ? prisma.business.findUnique({
              where: { id: businessId },
              select: {
                id: true,
                name: true,
                logoUrl: true,
                slug: true,
                country: true,
                currency: true,
                timezone: true,
                trustScore: true,
                isVerified: true,
              },
            })
            : null,
          businessId
            ? prisma.businessSettings.findUnique({ where: { businessId } })
            : null,
        ]);
        const custom = (settings?.customFields ?? {}) as Record<string, any>;
        const salonProfile = custom.SalonProfile && typeof custom.SalonProfile === 'object'
          ? (custom.SalonProfile as Record<string, any>)
          : {};
        const rawCountry = String(salonProfile.country ?? business?.country ?? 'PK').trim().toUpperCase();
        const isUS = rawCountry === 'US' || rawCountry === 'USA' || rawCountry === 'UNITED STATES' || String(salonProfile.currency ?? '').toUpperCase() === 'USD';
        const country = isUS ? 'US' : 'PK';
        const currency = isUS ? 'USD' : String(salonProfile.currency ?? 'PKR').toUpperCase();
        const squareCreds = isUS && businessId ? await resolveSquareCredentials(businessId).catch(() => null) : null;
        const squareConfigured = Boolean(squareCreds?.accessToken && squareCreds?.locationId);
        const squareEnv = squareEnvironment();

        const merchantDeposit = salonProfile.merchantDeposit ?? {};
        const refCode = String(data.ref_code ?? '');
        const depositAmount = Number(data.deposit_amount ?? 0);
        const totalAmount = Number(data.total_amount ?? data.price_usd ?? data.price_pkr ?? depositAmount);
        const depositStatus = String(data.deposit_status ?? (data.deposit_paid ? 'Paid' : 'None'));
        const paymentMode = String(data.payment_mode ?? (isUS ? 'Square' : 'Cash at Salon'));
        const guestName = String(data.guest_name ?? 'Guest');
        const serviceName = String(data.service ?? 'Service appointment');
        const stylist = String(data.stylist ?? 'TBD');
        const chair = String(data.chair ?? '');
        const startAt = data.start_at ? String(data.start_at) : '';
        const startTime = data.start_time ? ` ${data.start_time}` : '';
        const endAt = data.end_at ? String(data.end_at) : '';
        const endTime = data.end_time ? ` ${data.end_time}` : '';
        const when = startAt ? `${startAt}${startTime}${endAt ? ` – ${endAt}${endTime}` : ''}` : 'Date/time to confirm';
        const bizName = business?.name ?? 'Pabandi Salon';
        const amountLabel = isUS ? `$${depositAmount.toFixed(2)}` : `${depositAmount} PKR`;
        const shareText = isUS
          ? `Hi ${guestName}, your ${serviceName} appointment at ${bizName} is ${when}. Protected deposit: ${amountLabel}. Confirm online: https://pabandi.com/b/${salonRecord.id}`
          : `Hi ${guestName}, your ${serviceName} appointment at ${bizName} is ${when}. Protected deposit via ${paymentMode}: ${depositAmount} PKR. Ref ${refCode || '—'}. Please do not send card numbers by message.`;
        const isPaid = ['CONFIRMED', 'PAID', 'Paid', 'Confirmed'].includes(depositStatus) || Boolean(data.deposit_paid);
        const isDepositPending = ['DEPOSIT_PENDING', 'Pending'].includes(depositStatus) || (!isPaid && !['NONE', 'None', 'CASH_AT_SALON', 'Cash at Salon'].includes(depositStatus));

        // Best-effort non-blocking click attribution when opened from WhatsApp (?src=wa or ?wa=1)
        const fromWa = String(req.query.src || '').toLowerCase() === 'wa' || String(req.query.wa || '') === '1';
        if (fromWa && !data.link_clicked_at) {
          const clickedAt = new Date().toISOString();
          prisma.crmCustomRecord
            .update({ where: { id: salonRecord.id }, data: { data: { ...data, link_clicked_at: clickedAt } } })
            .catch(() => {});
        }
        const businessWhatsApp = salonProfile.whatsappPhone || salonProfile.phone || merchantDeposit.raastId || null;

        return res.json({
          success: true,
          data: {
            type: 'salon_appointment',
            id: salonRecord.id,
            title: serviceName,
            description: `${guestName}${stylist ? ` · ${stylist}` : ''} · ${when}`,
            amount: depositAmount,
            totalAmount,
            country,
            currency,
            usdAmount: isUS ? depositAmount : undefined,
            pkrAmount: isUS ? Math.round(depositAmount * GUARANTEED_RATE) : depositAmount,
            status: isDepositPending ? 'Deposit Pending' : (data.status ?? 'Confirmed'),
            isPaid,
            depositStatus,
            paymentMode,
            depositAmount,
            squareConfigured,
            squareEnv,
            squareNote: salonAppointmentNote(salonRecord.id, refCode || undefined),
            squarePaymentId: data.square_payment_id ?? null,
            squareReceiptUrl: data.square_receipt_url ?? null,
            cashAtSalonEnabled: salonProfile.cashAtSalonEnabled !== false,
            usdcDepositEnabled: Boolean(salonProfile.usdcDepositEnabled),
            guest: { name: guestName, phone: data.guest_phone ?? null },
            stylist,
            chair,
            when,
            bridal: Boolean(data.bridal_priority),
            protectedDeposit: true,
            pabandiHoldsFunds: false,
            merchantDeposit: {
              raastId: merchantDeposit.raastId ?? null,
              iban: merchantDeposit.iban ?? null,
              jazzCash: merchantDeposit.jazzCash ?? null,
              easyPaisa: merchantDeposit.easyPaisa ?? null,
              walletProvider: merchantDeposit.walletProvider ?? null,
              walletNumber: merchantDeposit.walletNumber ?? null,
              accountTitle: merchantDeposit.accountTitle ?? null,
            },
            refCode,
            whatsappShareText: shareText,
            whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
            smsShareUrl: data.guest_phone ? `sms:${String(data.guest_phone).replace(/[^\d+]/g, '')}?body=${encodeURIComponent(shareText)}` : null,
            business: {
              id: business?.id ?? null,
              name: bizName,
              logoUrl: business?.logoUrl ?? null,
              slug: business?.slug ?? null,
              whatsappPhone: businessWhatsApp,
              trustScore: business?.trustScore ?? 70,
              isVerified: Boolean(business?.isVerified),
            },
            client: {
              id: null,
              name: guestName,
              email: null,
              phone: data.guest_phone ?? null,
            },
          },
        });
      }
    }

    // 1c. Check Home Services & Trades project (custom CRM record)
    if (
      salonRecord &&
      (`${salonRecord.object?.name ?? ''}|${salonRecord.object?.pluralName ?? ''}`).toLowerCase().includes('home service')
    ) {
      const data = (salonRecord.data ?? {}) as Record<string, any>;
      const businessId = salonRecord.businessId || salonRecord.serviceBusinessId;
      const [business, settings] = await Promise.all([
        businessId
          ? prisma.business.findUnique({
            where: { id: businessId },
            select: { id: true, name: true, logoUrl: true, slug: true, country: true, currency: true, trustScore: true, isVerified: true },
          })
          : null,
        businessId ? prisma.businessSettings.findUnique({ where: { businessId } }) : null,
      ]);
      const custom = (settings?.customFields ?? {}) as Record<string, any>;
      const wsProfile = (custom.workspaceProfile_home_services || custom.workspaceProfile || {}) as Record<string, any>;
      const rawCountry = String(wsProfile.country ?? business?.country ?? 'US').trim().toUpperCase();
      const isUS = rawCountry === 'US' || rawCountry === 'USA' || String(wsProfile.currency ?? '').toUpperCase() === 'USD';
      const country = isUS ? 'US' : 'PK';
      const currency = isUS ? 'USD' : 'PKR';
      const squareCreds = isUS && businessId ? await resolveSquareCredentials(businessId).catch(() => null) : null;
      const squareConfigured = Boolean(squareCreds?.accessToken && squareCreds?.locationId);
      const depositAmount = Number(data.deposit_amount ?? 0);
      const totalAmount = Number(data.estimate_total ?? data.total_amount ?? depositAmount);
      const depositStatus = String(data.deposit_status ?? (data.deposit_paid ? 'CONFIRMED' : 'DEPOSIT_PENDING'));
      const isPaid = ['CONFIRMED', 'PAID', 'Paid', 'Confirmed'].includes(depositStatus) || Boolean(data.deposit_paid);
      const refCode = String(data.ref_code ?? `HS${salonRecord.id.slice(-6).toUpperCase()}`);
      const address = String(data.property_address ?? 'Property Project');
      const clientName = String(data.customer_client ?? 'Homeowner');
      const systemType = String(data.system_type ?? 'Home Service');
      const crew = String(data.job_crew ?? 'Crew TBD');
      const arrivalWindow = String(data.arrival_window ?? 'Window to confirm');
      const bizName = wsProfile.legalName || business?.name || 'Home Services Provider';
      const amountLabel = isUS ? `$${depositAmount.toFixed(2)}` : `PKR ${Math.round(depositAmount)}`;
      const shareText = `Hi ${clientName}, your ${systemType} estimate for ${address} (${arrivalWindow}) is ready. Protected deposit: ${amountLabel}. Review & confirm: https://pabandi.com/b/${salonRecord.id}`;

      return res.json({
        success: true,
        data: {
          type: 'salon_appointment',
          workspaceVertical: 'home_services',
          id: salonRecord.id,
          title: `${systemType} — ${address}`,
          description: `${clientName} · Crew: ${crew} · Arrival: ${arrivalWindow}`,
          amount: depositAmount,
          totalAmount,
          country,
          currency,
          usdAmount: isUS ? depositAmount : undefined,
          pkrAmount: isUS ? Math.round(depositAmount * GUARANTEED_RATE) : depositAmount,
          status: isPaid ? String(data.status || 'Scheduled') : 'Deposit Pending',
          isPaid,
          depositStatus,
          paymentMode: String(data.payment_mode || (isUS ? 'Square' : 'Raast')),
          depositAmount,
          squareConfigured,
          squareEnv: squareEnvironment(),
          squareNote: salonAppointmentNote(salonRecord.id, refCode),
          squarePaymentId: data.square_payment_id ?? null,
          squareReceiptUrl: data.square_receipt_url ?? null,
          cashAtSalonEnabled: wsProfile.cashAtLocationEnabled !== false,
          cashModeLabel: 'Cash at Property',
          guest: { name: clientName, phone: data.customer_phone ?? null },
          stylist: crew,
          chair: data.inspection_status ? `Inspection: ${data.inspection_status}` : '',
          when: arrivalWindow,
          protectedDeposit: true,
          pabandiHoldsFunds: false,
          merchantDeposit: {
            raastId: wsProfile.raastId ?? null,
            iban: wsProfile.iban ?? null,
            jazzCash: wsProfile.jazzCash ?? null,
            easyPaisa: wsProfile.easyPaisa ?? null,
            accountTitle: wsProfile.accountTitle ?? null,
          },
          refCode,
          whatsappShareText: shareText,
          whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
          smsShareUrl: data.customer_phone ? `sms:${String(data.customer_phone).replace(/[^\d+]/g, '')}?body=${encodeURIComponent(shareText)}` : null,
          business: {
            id: business?.id ?? null,
            name: bizName,
            logoUrl: business?.logoUrl ?? null,
            slug: business?.slug ?? null,
            trustScore: business?.trustScore ?? 75,
            isVerified: Boolean(business?.isVerified),
          },
          client: { id: null, name: clientName, email: null, phone: data.customer_phone ?? null },
        },
      });
    }

    // 2. Check Booking
    const booking = await prisma.booking.findUnique({
      where: { id: rawId },
      include: {
        business: {
          select: { id: true, name: true, logoUrl: true, slug: true, trustScore: true, isVerified: true, currency: true },
        },
        client: {
          select: { id: true, name: true, email: true, phone: true },
        },
      },
    });

    if (booking) {
      const meta = (booking.metadata as Record<string, any>) || {};
      const usdAmount = Number(booking.depositAmount) || 25;
      const pkrAmount = Math.round(usdAmount * GUARANTEED_RATE);
      const clientName = booking.client?.name || (meta.customerName as string) || 'Client';
      const bizName = booking.business?.name || 'Verified Pabandi Business';
      const shareUrl = `https://pabandi.com/b/${booking.id}`;
      const shareText = `Hi ${clientName}, here is your secure booking link for ${bizName}: ${shareUrl}`;

      return res.json({
        success: true,
        data: {
          type: 'booking',
          id: booking.id,
          title: booking.serviceType || 'Confirmed Reservation',
          description: booking.depositReason || (meta.notes as string) || `Booking scheduled for ${booking.slotStart}`,
          amount: usdAmount,
          currency: booking.business?.currency || 'USD',
          usdAmount,
          pkrAmount,
          rate: GUARANTEED_RATE,
          status: booking.status,
          isPaid: booking.status === 'confirmed' || booking.depositPaid || booking.depositStatus === 'funded',
          platformFeeUsd: +(usdAmount * 0.03).toFixed(2),
          netUsdc: +(usdAmount * 0.97).toFixed(2),
          business: {
            id: booking.business?.id,
            name: bizName,
            logoUrl: booking.business?.logoUrl,
            slug: booking.business?.slug,
            trustScore: booking.business?.trustScore ?? 70,
            isVerified: Boolean(booking.business?.isVerified),
          },
          client: {
            id: booking.client?.id,
            name: clientName,
            email: booking.client?.email || (meta.customerEmail as string) || null,
            phone: booking.client?.phone || (meta.customerPhone as string) || null,
          },
          whatsappShareText: shareText,
          whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
        },
      });
    }

    // 3. Fallback check for Business by slug or ID
    const biz = await prisma.business.findFirst({
      where: { OR: [{ slug: rawId }, { id: rawId }] },
      select: { id: true, name: true, logoUrl: true, slug: true, trustScore: true, isVerified: true, category: true, depositAmount: true },
    });

    if (biz) {
      const usdAmount = Number(biz.depositAmount) || 25;
      const pkrAmount = Math.round(usdAmount * GUARANTEED_RATE);
      const shareUrl = `https://pabandi.com/b/${biz.slug || biz.id}`;
      const shareText = `Hi there, here is your secure booking link for ${biz.name}: ${shareUrl}`;

      return res.json({
        success: true,
        data: {
          type: 'business_direct',
          id: biz.id,
          slug: biz.slug,
          title: `Direct Booking with ${biz.name}`,
          description: `Instant verified booking via Pabandi Escrow (${biz.category || 'Service'})`,
          amount: usdAmount,
          currency: 'USD',
          usdAmount,
          pkrAmount,
          rate: GUARANTEED_RATE,
          status: 'OPEN',
          isPaid: false,
          business: {
            id: biz.id,
            name: biz.name,
            logoUrl: biz.logoUrl,
            slug: biz.slug,
            trustScore: biz.trustScore ?? 70,
            isVerified: Boolean(biz.isVerified),
          },
          client: null,
          whatsappShareText: shareText,
          whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
        },
      });
    }

    return res.status(404).json({
      success: false,
      error: `No booking or invoice found for reference "${rawId}".`,
    });
  } catch (err: any) {
    logger.error(`[MagicLink] Error fetching entity: ${err.message}`);
    return res.status(500).json({ success: false, error: 'Failed to resolve magic link' });
  }
});

export default router;
