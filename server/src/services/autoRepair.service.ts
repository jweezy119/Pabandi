/**
 * autoRepair.service.ts — Core service for the Agentic US Auto Repair vertical.
 * Powers both MCP tools for AI Agents and REST endpoints for human coordinators.
 */

import crypto from 'crypto';
import { prisma } from '../utils/database';
import { appendRepairAudit } from './repairAuditChain.service';
import { enqueueOutbox, anchorsEnabled, OUTBOX_EVENT_TYPES } from './outbox.service';
import { newRepairOrderProofId } from './repairProof.service';
import { logger } from '../utils/logger';
import {
  decodeVinWithNhtsa,
  evaluateEstimateFairPrice,
  translateObdCodesPlainEnglish,
  verifyRepairVisionProof,
  type EstimateLineItem,
} from './autoRepairGuardrails.service';

const PUBLIC_APP_URL = (process.env.FRONTEND_URL || 'https://pabandi.com').replace(/\/+$/, '');
const PUBLIC_API_URL = (process.env.PUBLIC_API_URL || process.env.API_URL || 'https://api.pabandi.com').replace(/\/+$/, '');

type TrustSignal =
  | 'FAIR_PRICE_PASSED'
  | 'FAIR_PRICE_FLAGGED'
  | 'VISION_PROOF_VERIFIED'
  | 'VISION_PROOF_FLAGGED'
  | 'PICKUP_COMPLETED';

function clampScore(v: number): number {
  return Math.max(20, Math.min(100, +v.toFixed(1)));
}

/**
 * Live Closed-Loop ML TrustScore Engine ("TRUST IS US"):
 * Dynamically updates Business.fairPriceScore, Business.communicationScore,
 * and composite Business.trustScore from verified operational outcomes.
 */
async function applyShopTrustSignal(businessId: string, signal: TrustSignal): Promise<void> {
  try {
    const biz = await prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, trustScore: true, fairPriceScore: true, communicationScore: true },
    });
    if (!biz) return;

    let fair = Number(biz.fairPriceScore ?? 85);
    let comm = Number(biz.communicationScore ?? 85);

    switch (signal) {
      case 'FAIR_PRICE_PASSED':
        fair += 1.2;
        break;
      case 'FAIR_PRICE_FLAGGED':
        fair -= 2.5;
        break;
      case 'VISION_PROOF_VERIFIED':
        comm += 1.5;
        fair += 0.5;
        break;
      case 'VISION_PROOF_FLAGGED':
        comm -= 2.0;
        break;
      case 'PICKUP_COMPLETED':
        comm += 1.5;
        fair += 0.8;
        break;
    }

    const nextFair = clampScore(fair);
    const nextComm = clampScore(comm);
    const baseTrust = Number(biz.trustScore ?? 85);
    const nextTrust = clampScore(baseTrust * 0.45 + nextFair * 0.35 + nextComm * 0.2);

    await prisma.business.update({
      where: { id: businessId },
      data: {
        fairPriceScore: nextFair,
        communicationScore: nextComm,
        trustScore: nextTrust,
      },
    });
  } catch (err: any) {
    logger.warn(`[AutoRepairTrust] Score update skipped for ${businessId}: ${err?.message || err}`);
  }
}

export interface DviPhotoInput {
  kind: 'before' | 'after' | 'inspection';
  url: string;
  label?: string;
}

export const autoRepairService = {
  /**
   * MCP Tool 1: pabandi_search_auto_repair
   * Finds available auto repair shops by zip/location & serviceType,
   * returning their Trust Scores and next available bay time.
   */
  async searchAutoRepair(params: { location?: string; serviceType?: string }) {
    const location = (params.location || '').trim();
    const serviceType = (params.serviceType || '').trim();

    const where: any = {
      isActive: true,
      ...(location
        ? {
            OR: [
              { postalCode: { contains: location, mode: 'insensitive' } },
              { city: { contains: location, mode: 'insensitive' } },
              { address: { contains: location, mode: 'insensitive' } },
              { state: { contains: location, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    let businesses = await prisma.business.findMany({
      where,
      select: {
        id: true,
        name: true,
        address: true,
        city: true,
        state: true,
        postalCode: true,
        phone: true,
        category: true,
        trustScore: true,
        fairPriceScore: true,
        communicationScore: true,
        isVerified: true,
        acceptsAgentBookings: true,
        services: {
          where: serviceType
            ? { name: { contains: serviceType, mode: 'insensitive' } }
            : undefined,
          select: { id: true, name: true, price: true, duration: true },
          take: 5,
        },
      },
      orderBy: [{ trustScore: 'desc' }, { fairPriceScore: 'desc' }],
      take: 15,
    });

    // If strict zip match returned 0, broaden to any active shops so agents always get actionable options
    if (businesses.length === 0 && location) {
      businesses = await prisma.business.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          address: true,
          city: true,
          state: true,
          postalCode: true,
          phone: true,
          category: true,
          trustScore: true,
          fairPriceScore: true,
          communicationScore: true,
          isVerified: true,
          acceptsAgentBookings: true,
          services: {
            select: { id: true, name: true, price: true, duration: true },
            take: 5,
          },
        },
        orderBy: [{ trustScore: 'desc' }],
        take: 10,
      });
    }

    // Next available bay: next top-of-hour + 2h
    const nextBay = new Date(Date.now() + 2 * 3600 * 1000);
    nextBay.setMinutes(0, 0, 0);

    return {
      query: { location: location || 'all', serviceType: serviceType || 'general' },
      count: businesses.length,
      shops: businesses.map((b, idx) => {
        const baySlot = new Date(nextBay.getTime() + idx * 3600 * 1000);
        return {
          shopId: b.id,
          name: b.name,
          address: b.address,
          city: b.city,
          state: b.state,
          zipCode: b.postalCode,
          isVerified: b.isVerified,
          trustScore: b.trustScore,
          fairPriceScore: b.fairPriceScore,
          communicationScore: b.communicationScore,
          nextAvailableBay: baySlot.toISOString(),
          matchingServices: b.services,
        };
      }),
    };
  },

  /**
   * MCP Tool 2: pabandi_book_auto_repair
   * Decodes VIN via NHTSA, creates/links Vehicle, creates RepairOrder with
   * isBookedByAgent: true, runs Fair-Price Guardrail on the initial estimate,
   * and triggers an SMS Magic Link to the car owner to approve & fund the deposit.
   */
  async bookAutoRepair(params: {
    shopId: string;
    vehicleVin: string;
    serviceType: string;
    clientPhone: string;
    clientName?: string;
    licensePlate?: string;
  }) {
    const { shopId, vehicleVin, serviceType, clientPhone, clientName, licensePlate } = params;

    if (!shopId || !vehicleVin || !serviceType || !clientPhone) {
      throw new Error('shopId, vehicleVin, serviceType, and clientPhone are required');
    }

    const shop = await prisma.business.findUnique({
      where: { id: shopId },
      select: { id: true, name: true, trustScore: true, fairPriceScore: true, communicationScore: true },
    });
    if (!shop) {
      throw new Error(`Auto repair shop "${shopId}" not found`);
    }

    // 1. Decode VIN via free NHTSA API
    const decoded = await decodeVinWithNhtsa(vehicleVin);

    // 2. Upsert / find Vehicle for this shop & VIN
    let vehicle = await prisma.vehicle.findFirst({
      where: { vin: decoded.vin, businessId: shop.id },
    });
    if (!vehicle) {
      vehicle = await prisma.vehicle.create({
        data: {
          businessId: shop.id,
          vin: decoded.vin,
          year: decoded.year,
          make: decoded.make,
          model: decoded.model,
          licensePlate: licensePlate || null,
        },
      });
    }

    // 3. Build initial itemized estimate & pass through Fair-Price Guardrail
    const svcLower = serviceType.toLowerCase();
    const defaultLaborHours = svcLower.includes('brake')
      ? 1.5
      : svcLower.includes('oil')
      ? 0.5
      : svcLower.includes('alternator')
      ? 2.0
      : svcLower.includes('diagnostic')
      ? 1.0
      : 1.5;
    const defaultPartCost = svcLower.includes('brake')
      ? 145
      : svcLower.includes('oil')
      ? 45
      : svcLower.includes('alternator')
      ? 220
      : 60;
    const laborRate = 130;

    const items: EstimateLineItem[] = [
      {
        serviceKey: serviceType,
        description: `${serviceType} — Parts & Labor`,
        partName: `${serviceType} OEM Kit`,
        partCost: defaultPartCost,
        laborHours: defaultLaborHours,
        laborRate,
        total: +(defaultPartCost + defaultLaborHours * laborRate).toFixed(2),
      },
    ];

    const totalAmount = items.reduce((sum, i) => sum + (i.total || 0), 0);
    const depositAmount = Math.max(25, +(totalAmount * 0.25).toFixed(2));
    const fairPrice = evaluateEstimateFairPrice(items);

    const auditEntry = {
      action: 'AGENT_BOOKING_CREATED',
      at: new Date().toISOString(),
      detail: `Booked by AI agent for ${decoded.year || ''} ${decoded.make || ''} ${decoded.model || ''} (${decoded.vin}). Fair-Price Guardrail: ${fairPrice.badge}.`,
    };

    // 4. Create RepairOrder with isBookedByAgent: true
    const repairOrder = await prisma.repairOrder.create({
      data: {
        proofId: newRepairOrderProofId(),
        businessId: shop.id,
        vehicleId: vehicle.id,
        clientPhone: clientPhone.trim(),
        clientName: clientName?.trim() || 'Vehicle Owner',
        serviceType,
        status: fairPrice.recommendedStatus,
        itemizedEstimate: { items, subtotal: totalAmount, depositAmount } as any,
        totalAmount,
        depositAmount,
        depositPaid: false,
        isBookedByAgent: true,
        fairPriceVerified: fairPrice.passed,
        fairPriceReport: fairPrice as any,
        dviPhotos: [] as any,
        auditLog: [auditEntry] as any,
      },
      include: { vehicle: true },
    });

    const magicLinkUrl = `${PUBLIC_APP_URL}/b/${repairOrder.id}`;
    const smsText = `Pabandi: Your ${decoded.year ?? ''} ${decoded.make ?? ''} ${decoded.model ?? ''} (${serviceType}) is booked at ${shop.name}. Review your Fair-Price Verified estimate & fund the $${depositAmount} escrow deposit: ${magicLinkUrl}`.replace(/\s+/g, ' ');

    // 5. Trigger SMS Magic Link (non-fatal if SMS provider not configured in dev)
    let smsDispatched = false;
    try {
      const { smsService } = await import('./sms.service');
      if (smsService && typeof (smsService as any).sendSMS === 'function') {
        const res = await (smsService as any).sendSMS(clientPhone.trim(), smsText, shop.id);
        smsDispatched = Boolean(res?.success);
      }
    } catch (e: any) {
      logger.info(`[AutoRepair] SMS magic link queued/simulated for ${clientPhone}: ${e?.message || 'no SMS provider'}`);
    }

    return {
      repairOrderId: repairOrder.id,
      shopId: shop.id,
      shopName: shop.name,
      status: repairOrder.status,
      isBookedByAgent: true,
      fairPriceVerified: repairOrder.fairPriceVerified,
      fairPriceBadge: fairPrice.badge,
      vehicle: {
        id: vehicle.id,
        vin: vehicle.vin,
        year: vehicle.year,
        make: vehicle.make,
        model: vehicle.model,
        licensePlate: vehicle.licensePlate,
      },
      estimate: {
        items,
        totalAmount,
        depositAmount,
        currency: 'USD',
      },
      magicLinkUrl,
      smsDispatched,
      smsPreview: smsText,
    };
  },

  /**
   * MCP Tool 3: pabandi_check_shop_trust
   * Returns the shop's ML-calculated Trust Score (Overall, Fair Price, Communication).
   */
  async checkShopTrust(params: { shopId: string }) {
    const shopId = (params.shopId || '').trim();
    if (!shopId) throw new Error('shopId is required');

    const shop = await prisma.business.findUnique({
      where: { id: shopId },
      select: {
        id: true,
        name: true,
        isVerified: true,
        trustScore: true,
        fairPriceScore: true,
        communicationScore: true,
        reliabilityScore: true,
        reviewCount: true,
      },
    });
    if (!shop) throw new Error(`Shop "${shopId}" not found`);

    const [totalOrders, verifiedOrders, visionVerifiedOrders] = await Promise.all([
      prisma.repairOrder.count({ where: { businessId: shop.id } }).catch(() => 0),
      prisma.repairOrder.count({ where: { businessId: shop.id, fairPriceVerified: true } }).catch(() => 0),
      prisma.repairOrder.count({ where: { businessId: shop.id, visionProofHash: { not: null } } }).catch(() => 0),
    ]);

    const fairPriceRate = totalOrders > 0 ? Math.round((verifiedOrders / totalOrders) * 100) : Math.round(shop.fairPriceScore);
    const overall = Math.round(shop.trustScore * 0.4 + shop.fairPriceScore * 0.35 + shop.communicationScore * 0.25);

    return {
      shopId: shop.id,
      shopName: shop.name,
      isVerified: shop.isVerified,
      overallTrustScore: overall,
      scores: {
        trustScore: shop.trustScore,
        fairPriceScore: shop.fairPriceScore,
        communicationScore: shop.communicationScore,
      },
      metrics: {
        totalRepairOrders: totalOrders,
        fairPriceVerifiedOrders: verifiedOrders,
        fairPriceVerifiedRatePct: fairPriceRate,
        visionProofVerifiedOrders: visionVerifiedOrders,
        reviewCount: shop.reviewCount,
      },
      badge: overall >= 85 ? 'Pabandi Elite Verified Shop' : overall >= 70 ? 'Pabandi Verified Shop' : 'Building Standing',
    };
  },

  /**
   * PHASE 4.1 — Submit itemized estimate through AI Fair-Price Guardrail
   * Includes US State BAR legal breakdown (parts vs. labor, state sales tax on parts, shop supplies/EPA fee).
   */
  async submitEstimate(
    orderId: string,
    params: {
      items: EstimateLineItem[];
      depositPercent?: number;
      taxRatePct?: number;
      shopSuppliesFee?: number;
      odometerIn?: number | null;
      odometerOut?: number | null;
      obdCodes?: string[];
    },
  ) {
    const order = await prisma.repairOrder.findUnique({
      where: { id: orderId },
      include: { business: { select: { postalCode: true } } },
    });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);

    const normalizedItems = params.items.map((item) => ({
      ...item,
      partCost: Number(item.partCost) || 0,
      laborHours: Number(item.laborHours) || 0,
      laborRate: Number(item.laborRate) || 130,
      total: +((Number(item.partCost) || 0) + (Number(item.laborHours) || 0) * (Number(item.laborRate) || 130)).toFixed(2),
    }));

    const partsSubtotal = +normalizedItems.reduce((s, i) => s + (i.partCost || 0), 0).toFixed(2);
    const laborSubtotal = +normalizedItems.reduce((s, i) => s + i.laborHours * i.laborRate, 0).toFixed(2);
    const itemsSubtotal = +(partsSubtotal + laborSubtotal).toFixed(2);
    const taxRatePct = Math.max(0, Math.min(20, Number(params.taxRatePct ?? order.taxRatePct ?? 0) || 0));
    const shopSuppliesFee = Math.max(0, +(Number(params.shopSuppliesFee ?? order.shopSuppliesFee ?? 0) || 0).toFixed(2));
    // US auto repair standard: state sales tax applies to parts (and shop supplies where applicable)
    const taxAmount = +((partsSubtotal * taxRatePct) / 100).toFixed(2);
    const totalAmount = +(itemsSubtotal + shopSuppliesFee + taxAmount).toFixed(2);
    const depositRatio = Math.max(0.1, Math.min(1, (params.depositPercent ?? 25) / 100));
    const depositAmount = +(totalAmount * depositRatio).toFixed(2);

    const obdSummary = Array.isArray(params.obdCodes)
      ? translateObdCodesPlainEnglish(params.obdCodes)
      : order.obdCodes?.length
      ? translateObdCodesPlainEnglish(order.obdCodes)
      : null;

    const evaluation = evaluateEstimateFairPrice(normalizedItems, {
      postalCode: order.business?.postalCode,
    });
    const existingLog = Array.isArray(order.auditLog) ? (order.auditLog as any[]) : [];
    const nextLog = [
      ...existingLog,
      {
        action: evaluation.passed ? 'FAIR_PRICE_VERIFIED' : 'FAIR_PRICE_FLAGGED_MANUAL_REVIEW',
        at: evaluation.evaluatedAt,
        badge: evaluation.badge,
        maxVariancePct: evaluation.maxVariancePct,
        summary: evaluation.summary,
      },
    ];

    const updated = await prisma.repairOrder.update({
      where: { id: orderId },
      data: {
        status: evaluation.recommendedStatus,
        itemizedEstimate: {
          items: normalizedItems,
          partsSubtotal,
          laborSubtotal,
          subtotal: itemsSubtotal,
          shopSuppliesFee,
          taxRatePct,
          taxAmount,
          grandTotal: totalAmount,
          depositAmount,
        } as any,
        totalAmount,
        depositAmount,
        taxRatePct,
        shopSuppliesFee,
        ...(params.odometerIn != null ? { odometerIn: Math.max(0, Math.round(Number(params.odometerIn))) } : {}),
        ...(params.odometerOut != null ? { odometerOut: Math.max(0, Math.round(Number(params.odometerOut))) } : {}),
        ...(obdSummary
          ? {
              obdCodes: obdSummary.codes,
              obdExplanation: obdSummary.explanation || null,
            }
          : {}),
        fairPriceVerified: evaluation.passed,
        fairPriceReport: evaluation as any,
        auditLog: nextLog as any,
      },
      include: { vehicle: true },
    });

    await applyShopTrustSignal(
      order.businessId,
      evaluation.passed ? 'FAIR_PRICE_PASSED' : 'FAIR_PRICE_FLAGGED',
    );

    return { repairOrder: updated, fairPriceEvaluation: evaluation };
  },

  /**
   * Store a compressed camera photo binary in Postgres `DviMediaAsset` so images
   * survive Fly.io container restarts without external S3 bucket configuration.
   */
  async storeDviPhotoBinary(
    orderId: string,
    businessId: string,
    params: {
      kind: 'before' | 'after' | 'inspection';
      label?: string;
      mimeType?: string;
      buffer: Buffer;
    },
  ) {
    const order = await prisma.repairOrder.findFirst({
      where: { id: orderId, businessId },
      select: { id: true, businessId: true },
    });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);
    if (!params.buffer || params.buffer.length === 0) {
      throw new Error('Image payload is empty');
    }
    if (params.buffer.length > 5 * 1024 * 1024) {
      throw new Error('Image exceeds 5 MB limit; compress photo before uploading');
    }
    const mimeType = /^image\/(jpeg|jpg|png|webp)$/i.test(params.mimeType || '')
      ? (params.mimeType as string).toLowerCase()
      : 'image/jpeg';
    const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');

    const asset = await prisma.dviMediaAsset.create({
      data: {
        repairOrderId: order.id,
        businessId: order.businessId,
        kind: params.kind,
        mimeType,
        bytesBase64: params.buffer.toString('base64'),
        sha256,
        byteSize: params.buffer.length,
      },
    });

    const mediaUrl = `${PUBLIC_API_URL}/api/v1/auto-repair/media/${asset.id}`;
    const result = await this.uploadDviPhotos(order.id, [
      {
        kind: params.kind,
        url: mediaUrl,
        label: params.label,
      },
    ]);

    return {
      assetId: asset.id,
      url: mediaUrl,
      sha256,
      byteSize: asset.byteSize,
      ...result,
    };
  },

  /**
   * PHASE 4.2 — Upload DVI Before/After photos and run AI Vision Proof-of-Work
   */
  async uploadDviPhotos(orderId: string, photos: DviPhotoInput[]) {
    const order = await prisma.repairOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);

    const existingPhotos = Array.isArray(order.dviPhotos) ? (order.dviPhotos as any[]) : [];
    const mergedPhotos = [
      ...existingPhotos,
      ...photos.map((p) => ({
        kind: p.kind,
        url: p.url,
        label: p.label || (p.kind === 'before' ? 'Before Repair' : p.kind === 'after' ? 'After Repair' : 'DVI Inspection'),
        uploadedAt: new Date().toISOString(),
      })),
    ];

    const beforePhoto = mergedPhotos.find((p) => p.kind === 'before');
    const afterPhoto = [...mergedPhotos].reverse().find((p) => p.kind === 'after');

    let visionProof = null;
    const existingLog = Array.isArray(order.auditLog) ? (order.auditLog as any[]) : [];
    const nextLog = [...existingLog];

    if (beforePhoto && afterPhoto) {
      visionProof = await verifyRepairVisionProof({
        repairOrderId: orderId,
        beforeUrl: beforePhoto.url,
        afterUrl: afterPhoto.url,
        serviceType: order.serviceType || 'auto repair',
      });
      nextLog.push({
        action: visionProof.verified ? 'VISION_PROOF_VERIFIED' : 'VISION_PROOF_FLAGGED',
        at: visionProof.verifiedAt,
        proofHash: visionProof.proofHash,
        provider: visionProof.provider,
        imagesDistinct: visionProof.imagesDistinct,
        containsCarParts: visionProof.containsCarParts,
        summary: visionProof.summary,
      });
    }

    const updated = await prisma.repairOrder.update({
      where: { id: orderId },
      data: {
        dviPhotos: mergedPhotos as any,
        ...(visionProof
          ? {
              visionProofHash: visionProof.proofHash,
              visionProofReport: visionProof as any,
            }
          : {}),
        auditLog: nextLog as any,
      },
      include: { vehicle: true },
    });

    if (visionProof) {
      await applyShopTrustSignal(
        order.businessId,
        visionProof.verified ? 'VISION_PROOF_VERIFIED' : 'VISION_PROOF_FLAGGED',
      );
    }

    return { repairOrder: updated, visionProof };
  },

  /**
   * Sprint 2/3 — Shop-Owner Direct Check-In, VIN Intake, Odometer In & OBD-II Codes
   */
  async createShopOrder(
    businessId: string,
    params: {
      vin: string;
      year?: number | null;
      make?: string | null;
      model?: string | null;
      licensePlate?: string;
      clientName: string;
      clientPhone: string;
      serviceType: string;
      odometerIn?: number | null;
      obdCodes?: string[] | string;
      actorId?: string;
    }
  ) {
    const rawVin = (params.vin || '').trim().toUpperCase();
    if (!rawVin || !params.serviceType?.trim()) {
      throw new Error('VIN and serviceType are required');
    }

    let year = params.year ?? null;
    let make = params.make?.trim() || null;
    let model = params.model?.trim() || null;

    if (!year && !make && !model) {
      const decoded = await decodeVinWithNhtsa(rawVin).catch(() => null);
      if (decoded) {
        year = decoded.year;
        make = decoded.make;
        model = decoded.model;
      }
    }

    let vehicle = await prisma.vehicle.findFirst({ where: { vin: rawVin, businessId } });
    if (!vehicle) {
      vehicle = await prisma.vehicle.create({
        data: {
          businessId,
          vin: rawVin,
          year,
          make,
          model,
          licensePlate: params.licensePlate?.trim() || null,
        },
      });
    } else if (params.licensePlate && !vehicle.licensePlate) {
      vehicle = await prisma.vehicle.update({
        where: { id: vehicle.id },
        data: { licensePlate: params.licensePlate.trim() },
      });
    }

    const parsedCodes = Array.isArray(params.obdCodes)
      ? params.obdCodes
      : typeof params.obdCodes === 'string'
      ? params.obdCodes.split(/[\s,;]+/).filter(Boolean)
      : [];
    const obdSummary = translateObdCodesPlainEnglish(parsedCodes);
    const odometerIn =
      params.odometerIn != null && Number.isFinite(Number(params.odometerIn)) && Number(params.odometerIn) > 0
        ? Math.round(Number(params.odometerIn))
        : null;

    const order = await prisma.repairOrder.create({
      data: {
        proofId: newRepairOrderProofId(),
        businessId,
        vehicleId: vehicle.id,
        clientName: params.clientName?.trim() || 'Vehicle Owner',
        clientPhone: params.clientPhone?.trim() || null,
        serviceType: params.serviceType.trim(),
        status: 'CHECKED_IN',
        totalAmount: 0,
        depositAmount: 0,
        depositPaid: false,
        odometerIn,
        obdCodes: obdSummary.codes,
        obdExplanation: obdSummary.explanation || null,
        isBookedByAgent: false,
        fairPriceVerified: false,
        dviPhotos: [] as any,
        auditLog: [
          {
            action: 'SHOP_VEHICLE_CHECKIN',
            at: new Date().toISOString(),
            actorId: params.actorId || 'shop',
            odometerIn,
            obdCodes: obdSummary.codes,
            detail: `Checked in ${year ?? ''} ${make ?? ''} ${model ?? ''} (${rawVin}) for ${params.serviceType.trim()}.`.replace(/\s+/g, ' '),
          },
        ] as any,
      },
      include: { vehicle: true },
    });

    const magicLinkUrl = `${PUBLIC_APP_URL}/b/${order.id}`;
    if (order.clientPhone) {
      try {
        const { smsService } = await import('./sms.service');
        const msg = `Pabandi: Your ${year ?? ''} ${make ?? ''} ${model ?? ''} is checked in for ${params.serviceType.trim()}. Track live bay photos & estimate status (no login needed): ${magicLinkUrl}`.replace(
          /\s+/g,
          ' ',
        );
        await (smsService as any).sendSMS(order.clientPhone, msg, businessId);
      } catch {
        /* non-fatal in dev */
      }
    }

    return {
      repairOrder: order,
      magicLinkUrl,
    };
  },

  /**
   * Sprint 2 — Advance bay status (or Coordinator approval of PENDING_MANUAL_REVIEW)
   */
  async updateOrderStatus(
    orderId: string,
    businessId: string,
    params: { status: string; note?: string; odometerOut?: number | null; actorId?: string }
  ) {
    const allowed = ['CHECKED_IN', 'INSPECTING', 'NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW', 'IN_PROGRESS', 'READY'] as const;
    if (!allowed.includes(params.status as any)) {
      throw new Error(`Invalid status "${params.status}"`);
    }

    const order = await prisma.repairOrder.findFirst({
      where: { id: orderId, businessId },
      include: { vehicle: true, business: { select: { name: true } } },
    });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);

    const existingLog = Array.isArray(order.auditLog) ? (order.auditLog as any[]) : [];
    const nextLog = [
      ...existingLog,
      {
        action: `STATUS_${params.status}`,
        at: new Date().toISOString(),
        actorId: params.actorId || 'shop',
        from: order.status,
        to: params.status,
        note: params.note || null,
      },
    ];

    const updated = await prisma.repairOrder.update({
      where: { id: orderId },
      data: {
        status: params.status as any,
        ...(params.odometerOut != null ? { odometerOut: Math.max(0, Math.round(Number(params.odometerOut))) } : {}),
        ...(order.status === 'PENDING_MANUAL_REVIEW' && params.status === 'NEEDS_APPROVAL'
          ? { fairPriceVerified: true }
          : {}),
        auditLog: nextLog as any,
      },
      include: { vehicle: true },
    });

    if (params.status === 'READY' && order.clientPhone) {
      try {
        const { smsService } = await import('./sms.service');
        const magicLinkUrl = `${PUBLIC_APP_URL}/b/${updated.id}`;
        const paidSoFar = Math.max(0, Number(updated.amountPaid) || (updated.depositPaid ? Number(updated.depositAmount) : 0));
        const rem = Math.max(0, +(Number(updated.totalAmount) - paidSoFar).toFixed(2));
        const msg =
          rem > 0
            ? `Pabandi: Great news! Your ${order.vehicle?.make || 'vehicle'} is READY for pickup at ${order.business?.name || 'your shop'}. Inspect Before/After photos & settle remaining $${rem.toFixed(2)} balance: ${magicLinkUrl}`
            : `Pabandi: Great news! Your ${order.vehicle?.make || 'vehicle'} is READY for pickup at ${order.business?.name || 'your shop'}. Review photos & confirm pickup to release escrow: ${magicLinkUrl}`;
        await (smsService as any).sendSMS(order.clientPhone, msg, businessId);
      } catch {
        /* non-fatal in dev */
      }
    }

    return updated;
  },

  /**
   * Sprint 2 — US Legal Supplemental / Change Order
   * Appends newly discovered repair items, runs AI Fair-Price Guardrail,
   * sets status to NEEDS_APPROVAL (or PENDING_MANUAL_REVIEW), and notifies customer via SMS.
   */
  async addChangeOrder(
    orderId: string,
    businessId: string,
    params: { items: EstimateLineItem[]; reason: string; depositPercent?: number; actorId?: string }
  ) {
    const order = await prisma.repairOrder.findFirst({
      where: { id: orderId, businessId },
      include: { vehicle: true, business: { select: { name: true } } },
    });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);

    const prevEstimate = (order.itemizedEstimate as { items?: EstimateLineItem[] } | null) || {};
    const prevItems = Array.isArray(prevEstimate.items) ? prevEstimate.items : [];

    const addedItems = params.items.map((item) => ({
      ...item,
      description: `[Change Order] ${item.description}`,
      partCost: Number(item.partCost) || 0,
      laborHours: Number(item.laborHours) || 0,
      laborRate: Number(item.laborRate) || 130,
      total: +((Number(item.partCost) || 0) + (Number(item.laborHours) || 0) * (Number(item.laborRate) || 130)).toFixed(2),
    }));

    const allItems = [...prevItems, ...addedItems];
    const totalAmount = +allItems.reduce((s, i) => s + (Number(i.total) || 0), 0).toFixed(2);
    const depositRatio = Math.max(0.1, Math.min(1, (params.depositPercent ?? 25) / 100));
    const depositAmount = +(totalAmount * depositRatio).toFixed(2);

    const evaluation = evaluateEstimateFairPrice(addedItems);
    const existingLog = Array.isArray(order.auditLog) ? (order.auditLog as any[]) : [];
    const nextLog = [
      ...existingLog,
      {
        action: 'CHANGE_ORDER_ADDED',
        at: evaluation.evaluatedAt,
        actorId: params.actorId || 'shop',
        reason: params.reason || 'Additional repair discovered during inspection',
        addedCount: addedItems.length,
        badge: evaluation.badge,
        summary: evaluation.summary,
      },
    ];

    const updated = await prisma.repairOrder.update({
      where: { id: orderId },
      data: {
        status: evaluation.recommendedStatus,
        itemizedEstimate: { items: allItems, subtotal: totalAmount, depositAmount, changeOrderReason: params.reason } as any,
        totalAmount,
        depositAmount,
        fairPriceVerified: evaluation.passed && order.fairPriceVerified,
        fairPriceReport: evaluation as any,
        auditLog: nextLog as any,
      },
      include: { vehicle: true },
    });

    const magicLinkUrl = `${PUBLIC_APP_URL}/b/${updated.id}`;
    let smsDispatched = false;
    if (order.clientPhone && evaluation.passed) {
      try {
        const { smsService } = await import('./sms.service');
        const msg = `Pabandi: ${order.business?.name || 'Your shop'} sent a Fair-Price Verified Change Order (${params.reason}). Review & approve before work proceeds: ${magicLinkUrl}`;
        const res = await (smsService as any).sendSMS(order.clientPhone, msg, businessId);
        smsDispatched = Boolean(res?.success);
      } catch {
        /* non-fatal in dev */
      }
    }

    await applyShopTrustSignal(
      businessId,
      evaluation.passed ? 'FAIR_PRICE_PASSED' : 'FAIR_PRICE_FLAGGED',
    );

    return { repairOrder: updated, fairPriceEvaluation: evaluation, magicLinkUrl, smsDispatched };
  },

  /**
   * US State BAR Legal E-Consent Record (recorded before/upon customer deposit authorization)
   */
  async recordCustomerConsent(
    orderId: string,
    params: {
      returnOldParts?: boolean;
      customerSignatureName?: string;
      ip?: string;
      userAgent?: string;
    },
  ) {
    const order = await prisma.repairOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);

    const nowIso = new Date().toISOString();
    const consentRecord = {
      authorizedAt: nowIso,
      authorizedTotalUsd: Number(order.totalAmount) || 0,
      authorizedDepositUsd: Number(order.depositAmount) || 0,
      returnOldParts: Boolean(params.returnOldParts),
      customerSignatureName: params.customerSignatureName?.trim() || order.clientName || 'Vehicle Owner',
      ip: params.ip || 'unknown',
      userAgent: (params.userAgent || '').slice(0, 250),
    };

    const existingLog = Array.isArray(order.auditLog) ? (order.auditLog as any[]) : [];
    const updated = await prisma.repairOrder.update({
      where: { id: orderId },
      data: {
        returnOldParts: Boolean(params.returnOldParts),
        customerConsent: consentRecord as any,
        auditLog: [
          ...existingLog,
          {
            action: 'CUSTOMER_BAR_ECONSENT_SIGNED',
            at: nowIso,
            ...consentRecord,
          },
        ] as any,
      },
    });
    return { consent: consentRecord, repairOrderId: updated.id };
  },

  /**
   * Zero-Login Vehicle Pickup Sign-Off & Escrow Release (when status === 'READY' and remaining balance is $0)
   */
  async confirmCustomerPickup(
    orderId: string,
    params: { ip?: string; userAgent?: string; note?: string },
  ) {
    const order = await prisma.repairOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new Error(`RepairOrder "${orderId}" not found`);
    if (order.status !== 'READY') {
      throw new Error('Vehicle must be marked READY before confirming pickup.');
    }
    const paidSoFar = Math.max(0, Number(order.amountPaid) || (order.depositPaid ? Number(order.depositAmount) : 0));
    const remaining = Math.max(0, +(Number(order.totalAmount) - paidSoFar).toFixed(2));
    if (remaining > 0.01) {
      throw new Error(`Remaining balance of $${remaining.toFixed(2)} USD must be paid before pickup sign-off.`);
    }
    if (order.finalPaid) {
      return { alreadyReleased: true, repairOrderId: order.id };
    }

    const now = new Date();
    const escrowRef = `repair_order_${order.id}`;

    const outcome = await prisma.$transaction(async (tx) => {
      // Serialize per order so two concurrent sign-offs cannot fork the chain.
      await tx.$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${order.id} FOR UPDATE`;

      const fresh = await tx.repairOrder.findUnique({ where: { id: order.id } });
      if (!fresh) throw new Error(`RepairOrder "${order.id}" not found`);
      if (fresh.finalPaid) return { alreadyReleased: true, repairOrderId: fresh.id } as const;

      await tx.universalEscrow
        .updateMany({
          where: { referenceId: escrowRef },
          data: { status: 'released', settledAt: now },
        })
        .catch(() => undefined);

      // Legacy JSON keeps its shape for the UI, but no longer carries the
      // caller's IP or free-text note: those belong in a controlled store, not
      // in a mutable blob that gets copied into exports and support tickets.
      const existingLog = Array.isArray(fresh.auditLog) ? (fresh.auditLog as any[]) : [];
      await tx.repairOrder.update({
        where: { id: fresh.id },
        data: {
          finalPaid: true,
          pickedUpAt: now,
          // Private field: excluded from the hash chain, outbox payloads and
          // the public proof. Never returned by the public endpoint.
          internalNote: params.note?.trim() ? params.note.trim() : null,
          auditLog: [
            ...existingLog,
            {
              action: 'CUSTOMER_PICKUP_CONFIRMED_ESCROW_RELEASED',
              at: now.toISOString(),
            },
          ] as any,
        },
      });

      const audit = await appendRepairAudit({
        tx,
        repairOrderId: fresh.id,
        action: 'CUSTOMER_PICKUP_CONFIRMED_ESCROW_RELEASED',
        payload: {
          escrowReleased: true,
          finalPaid: true,
          remainingPaidUsd: 0,
          orderStatus: 'READY',
        },
        actorType: 'customer',
      });

      await enqueueOutbox({
        tx,
        eventType: OUTBOX_EVENT_TYPES.REPAIR_ARWEAVE_ANCHOR,
        aggregateType: 'RepairOrder',
        aggregateId: fresh.id,
        payload: {
          repairOrderId: fresh.id,
          action: 'PICKUP_CONFIRMED',
          finalPaid: true,
          auditSequence: audit.sequence,
          auditEntryHash: audit.entryHash,
          rail: 'square_fiat',
          escrowPda: null,
        },
        anchorEnabled: anchorsEnabled().arweave,
      });

      return { released: true, repairOrderId: fresh.id, pickedUpAt: now.toISOString() } as const;
    });

    if (outcome.released) {
      await applyShopTrustSignal(order.businessId, 'PICKUP_COMPLETED');
    }
    return outcome;
  },

  /**
   * MCP Tool 4: pabandi_get_repair_status
   * Allows an autonomous AI agent to monitor live bay progress, Fair-Price badge,
   * Vision Proof-of-Work SHA-256 hash, OBD-II diagnostics, and escrow balance state.
   */
  async getRepairStatus(params: { repairOrderId: string }) {
    const id = (params.repairOrderId || '').trim();
    if (!id) throw new Error('repairOrderId is required');

    const order = await prisma.repairOrder.findUnique({
      where: { id },
      include: {
        vehicle: true,
        business: {
          select: {
            id: true,
            name: true,
            trustScore: true,
            fairPriceScore: true,
            communicationScore: true,
            isVerified: true,
          },
        },
      },
    });
    if (!order) throw new Error(`RepairOrder "${id}" not found`);

    const paidSoFar = Math.max(0, Number(order.amountPaid) || (order.depositPaid ? Number(order.depositAmount) : 0));
    const totalUsd = Math.max(0, Number(order.totalAmount) || 0);
    const remainingBalanceUsd = Math.max(0, +(totalUsd - paidSoFar).toFixed(2));

    return {
      repairOrderId: order.id,
      status: order.status,
      serviceType: order.serviceType,
      isBookedByAgent: order.isBookedByAgent,
      fairPriceVerified: order.fairPriceVerified,
      fairPriceBadge: (order.fairPriceReport as any)?.badge || (order.fairPriceVerified ? 'FairPriceVerified' : 'UNVERIFIED'),
      visionProofVerified: Boolean((order.visionProofReport as any)?.verified),
      visionProofHash: order.visionProofHash,
      dviPhotoCount: Array.isArray(order.dviPhotos) ? (order.dviPhotos as any[]).length : 0,
      odometerIn: order.odometerIn,
      odometerOut: order.odometerOut,
      obdCodes: order.obdCodes || [],
      obdExplanation: order.obdExplanation,
      escrow: {
        totalAmountUsd: totalUsd,
        depositAmountUsd: Number(order.depositAmount) || 0,
        depositPaid: order.depositPaid,
        amountPaidUsd: paidSoFar,
        remainingBalanceUsd,
        finalPaid: order.finalPaid,
        pickedUpAt: order.pickedUpAt ? order.pickedUpAt.toISOString() : null,
      },
      vehicle: order.vehicle
        ? {
            vin: order.vehicle.vin,
            year: order.vehicle.year,
            make: order.vehicle.make,
            model: order.vehicle.model,
            licensePlate: order.vehicle.licensePlate,
          }
        : null,
      shop: order.business,
      magicLinkUrl: `${PUBLIC_APP_URL}/b/${order.id}`,
      updatedAt: order.updatedAt.toISOString(),
    };
  },
};

export default autoRepairService;
