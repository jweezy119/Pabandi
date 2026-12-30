import { Response, NextFunction } from 'express';
import axios from 'axios';
import { prisma } from '../utils/database';
import { SettingsService } from '../services/settings.service';
import { invalidateCrmBusinessCache } from '../middleware/crmContext.middleware';
import {
  provisionWorkspaceBlueprint,
  resolveWorkspaceType,
} from '../services/workspaceProvisioner.service';
import { CustomError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth.middleware';
import { BusinessCategory, UserRole } from '@prisma/client';
import { stripeService } from '../services/stripe.service';
import { offrampService } from '../services/offramp.service';
import { logger } from '../utils/logger';
import crypto from 'crypto';
import { fail, ok } from '../utils/apiResponse';

export const createBusiness = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const {
      name,
      description,
      category,
      vertical: rawVertical,
      activeBlueprintId: rawBlueprintId,
      assignOrphans,
      address,
      city,
      phone,
      email,
      website,
      timezone,
    } = req.body ?? {};

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) {
      throw new CustomError('Business name is required', 400);
    }

    const spec = resolveWorkspaceType(rawVertical, rawBlueprintId || category);

    // Normalize category to enum (explicit valid category wins; otherwise derive from workspace type)
    const resolvedCategory: BusinessCategory =
      category && (Object.values(BusinessCategory) as string[]).includes(category)
        ? (category as BusinessCategory)
        : spec.category;

    const normalizedAddress =
      typeof address === 'string' && address.trim()
        ? address.trim()
        : address && typeof address === 'object'
        ? JSON.stringify(address)
        : 'Not specified';

    // Create real Business workspace (owners may manage multiple workspaces)
    const business = await prisma.business.create({
      data: {
        ownerId: req.user!.id,
        name: cleanName,
        description: typeof description === 'string' ? description : null,
        category: resolvedCategory,
        address: normalizedAddress,
        city: city || 'Karachi',
        phone: typeof phone === 'string' ? phone : null,
        email: typeof email === 'string' ? email : req.user?.email ?? null,
        website: typeof website === 'string' ? website : null,
        timezone: timezone || 'Asia/Karachi',
        businessTier: 'STANDARD',
        trustScore: 50.0,
      },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    const settings = await prisma.businessSettings.upsert({
      where: { businessId: business.id },
      create: {
        businessId: business.id,
        vertical: spec.vertical,
        activeBlueprintId: spec.activeBlueprintId,
        enabledBlueprintIds: spec.enabledBlueprintIds,
        activePacks: spec.enabledBlueprintIds,
        enabledModules: ['contact', 'booking'],
      },
      update: {
        vertical: spec.vertical,
        activeBlueprintId: spec.activeBlueprintId,
        enabledBlueprintIds: spec.enabledBlueprintIds,
        activePacks: spec.enabledBlueprintIds,
      },
    });

    // Idempotently provision the vertical's blueprint objects into this workspace
    await provisionWorkspaceBlueprint(prisma, business.id, spec).catch((err) => {
      logger.warn(`[createBusiness] blueprint provision warning for ${business.id}: ${err?.message || err}`);
    });

    // Only link orphan CrmObjectDefinition rows when the owner explicitly opts in
    if (assignOrphans === true) {
      await prisma.crmObjectDefinition.updateMany({
        where: {
          businessId: null,
          OR: [{ serviceBusinessId: null }, { serviceBusinessId: req.user!.id }],
        },
        data: {
          businessId: business.id,
          serviceBusinessId: business.id,
        },
      });
    }

    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        role: req.user!.role === UserRole.ADMIN ? UserRole.ADMIN : UserRole.BUSINESS_OWNER,
        activeBusinessId: business.id,
      },
      select: { id: true, role: true, activeBusinessId: true },
    });

    invalidateCrmBusinessCache(req.user!.id);

    return ok(
      res,
      {
        business: {
          ...business,
          vertical: settings.vertical,
          activeBlueprintId: settings.activeBlueprintId,
          enabledBlueprintIds: settings.enabledBlueprintIds,
        },
        settings,
        user,
        activeBusinessId: business.id,
        workspacePath: spec.workspacePath,
      },
      201,
    );
  } catch (error) {
    next(error);
  }
};

export const getBusiness = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    if (!id || typeof id !== 'string' || !id.trim()) {
      const notFoundError = new CustomError('Business not found', 404);
      (notFoundError as any).code = 'BUSINESS_NOT_FOUND';
      throw notFoundError;
    }

    let business: any = await prisma.business.findFirst({
      where: {
        OR: [
          { id },
          { slug: id },
          { googlePlaceId: id }
        ]
      },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
        businessHours: true,
        services: {
          where: { isActive: true },
          orderBy: { price: 'asc' },
        },
        settings: true,
      },
    });

    // If not found in DB, try fetching dynamically — ONLY for authenticated callers
    // (prevents a public GET from creating rows / hitting external APIs).
    if (!business && req.user) {
      if (id.startsWith('osm-')) {
        try {
          const parts = id.split('-');
          const type = parts.length === 3 ? parts[1] : 'node';
          const osmId = parts.length === 3 ? parts[2] : parts[1];
          
          const overpassUrl = 'https://overpass-api.de/api/interpreter';
          const overpassQuery = `[out:json][timeout:5];${type}(${osmId});out center;`;
          
          const overpassRes = await axios.post(overpassUrl, `data=${encodeURIComponent(overpassQuery)}`, {
            headers: { 
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent': 'PabandiApp/1.0 (contact@pabandi.app)'
            },
            timeout: 5000
          });
          
          if (overpassRes.data?.elements && overpassRes.data.elements.length > 0) {
            const el = overpassRes.data.elements[0];
            const tags = el.tags || {};
            
            let category: BusinessCategory = BusinessCategory.RESTAURANT;
            if (tags.shop === 'beauty' || tags.shop === 'hairdresser' || tags.amenity === 'hairdresser') category = BusinessCategory.SALON;
            else if (tags.shop === 'massage') category = BusinessCategory.SPA;
            else if (tags.amenity === 'clinic' || tags.amenity === 'hospital' || tags.amenity === 'doctor') category = BusinessCategory.CLINIC;
            else if (tags.leisure === 'fitness_centre' || tags.amenity === 'gym') category = BusinessCategory.FITNESS_CENTER;
            
            let coverImageUrl = 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&q=80&w=1200';
            if (category === BusinessCategory.SALON) coverImageUrl = 'https://images.unsplash.com/photo-1600948836101-f9ffda59d250?auto=format&fit=crop&q=80&w=800';
            if (category === BusinessCategory.SPA) coverImageUrl = 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&q=80&w=800';
            if (category === BusinessCategory.FITNESS_CENTER) coverImageUrl = 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&q=80&w=800';
            if (category === BusinessCategory.CLINIC) coverImageUrl = 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&q=80&w=800';

            const name = tags.name || 'Unknown Business';
            const address = tags['addr:full'] || tags['addr:street'] || 'Unknown Address';

            business = await prisma.business.create({
              data: {
                googlePlaceId: id,
                name: name,
                address: address,
                phone: tags.phone || '+92 300 0000000',
                email: 'contact@example.com',
                website: tags.website || null,
                latitude: el.center?.lat || el.lat || null,
                longitude: el.center?.lon || el.lon || null,
                category,
                isClaimed: false,
                rating: 4.5,
                reviewCount: 1,
                city: 'Karachi',
                description: `Imported OpenStreetMap listing for ${name}. Claim this profile to set up Web3 bookings.`,
                coverImageUrl,
                settings: {
                  create: {}
                }
              },
              include: {
                owner: { select: { id: true, email: true, firstName: true, lastName: true } },
                businessHours: true,
                settings: true,
              }
            });
          }
        } catch (osmErr: any) {
          console.error('Failed to fetch business from OSM:', osmErr.message);
        }
      } else {
        // Google Maps import — INTENTIONALLY DISABLED, do not simply re-add a key.
        //
        // The Google Maps Platform Terms (Maps Service Specific Terms §14.3 and
        // §3.2.3) forbid building a durable database out of Places responses:
        // names, addresses, phones, websites, hours, ratings and reviews may be
        // displayed live at request time with attribution, but may not be
        // pre-fetched, indexed or persisted and served later. Only `place_id`
        // may be stored indefinitely, and lat/lng only for 30 days.
        //
        // The code below persists all of exactly those fields, so re-enabling it
        // as-written would be a terms violation, not just a cost question.
        // The supported pattern is a live lookup per user request with no DB
        // write (see the sourcing decision in the Business OS docs), or OpenStreetMap
        // data, which is ODbL and genuinely ours to store.
        const apiKey = '';
        if (apiKey) {
          try {
            const googleRes = await axios.get(
              `https://maps.googleapis.com/maps/api/place/details/json`, {
                params: {
                  place_id: id,
                  fields: 'name,formatted_address,formatted_phone_number,international_phone_number,website,rating,user_ratings_total,types,geometry,photos',
                  key: apiKey,
                }
              }
            );
            
            if (googleRes.data?.result) {
              const p = googleRes.data.result;
              
              let category: BusinessCategory = BusinessCategory.OTHER;
              if (p.types) {
                if (p.types.includes('restaurant') || p.types.includes('cafe') || p.types.includes('bakery')) category = BusinessCategory.RESTAURANT;
                else if (p.types.includes('spa') || p.types.includes('beauty_salon') || p.types.includes('hair_care')) category = BusinessCategory.SPA;
                else if (p.types.includes('gym') || p.types.includes('health')) category = BusinessCategory.FITNESS_CENTER;
              }
              
              let coverImageUrl = undefined;
              if (p.photos && p.photos.length > 0) {
                try {
                  const photoRes = await axios.get(`https://maps.googleapis.com/maps/api/place/photo`, {
                    params: { maxwidth: 1200, photoreference: p.photos[0].photo_reference, key: apiKey },
                    maxRedirects: 0,
                    validateStatus: (status) => status >= 200 && status < 400
                  });
                  if (photoRes.status === 302 && photoRes.headers.location) coverImageUrl = photoRes.headers.location;
                } catch (err) { }
              }

              business = await prisma.business.create({
                data: {
                  googlePlaceId: id,
                  name: p.name || 'Unknown Business',
                  address: p.formatted_address || 'Unknown Address',
                  phone: p.international_phone_number || p.formatted_phone_number || 'No phone',
                  email: 'contact@example.com',
                  website: p.website || null,
                  latitude: p.geometry?.location?.lat || null,
                  longitude: p.geometry?.location?.lng || null,
                  category: category,
                  isClaimed: false,
                  rating: p.rating || null,
                  reviewCount: p.user_ratings_total || 0,
                  city: p.formatted_address?.split(',')[1]?.trim() || 'Karachi',
                  description: 'Auto-generated profile from Google Maps data. Claim this profile to customize it.',
                  coverImageUrl,
                  settings: { create: {} }
                },
                include: {
                  owner: { select: { id: true, email: true, firstName: true, lastName: true } },
                  businessHours: true,
                  settings: true,
                }
              });
            }
          } catch (apiErr) {
            console.error('Failed to fetch business from Google Places:', apiErr);
          }
        }
      }
    }

    if (!business) {
      const notFoundError = new CustomError('Business not found', 404);
      (notFoundError as any).code = 'BUSINESS_NOT_FOUND';
      throw notFoundError;
    }

    // Check if user has access
    const hasFullAccess = req.user && (req.user.role === 'ADMIN' || business.ownerId === req.user.id);
    if (!hasFullAccess) {
      // Public view (limited data)
      const publicBusiness = {
        id: business.id,
        name: business.name,
        description: business.description,
        category: business.category,
        address: business.address,
        city: business.city,
        phone: business.phone,
        email: business.email,
        website: business.website,
        logoUrl: business.logoUrl,
        coverImageUrl: business.coverImageUrl,
        businessHours: business.businessHours,
        rating: business.rating,
        reviewCount: business.reviewCount,
        reliabilityScore: business.reliabilityScore,
        isClaimed: business.isClaimed,
        ownerId: business.ownerId,
        googlePlaceId: business.googlePlaceId,
        googleReviews: business.googleReviews,
        latitude: business.latitude,
        longitude: business.longitude,
        slug: business.slug,
        requireDeposit: business.requireDeposit,
        depositPercentage: business.depositPercentage,
        depositAmount: business.depositAmount,
        currency: (business as any).currency || 'PKR',
        settings: (business as any).settings ? { raastId: (business as any).settings.raastId } : null,
        services: business.services,
      };

      return ok(res, { business: publicBusiness });
    }

    return ok(res, { business });
  } catch (error) {
    next(error);
  }
};

// Authenticated full lookup (owner/admin PII + OSM/Google enrichment).
// Alias of getBusiness: for an authenticated caller who owns the business (or is
// ADMIN) it returns the FULL record; for other authenticated callers it returns
// the same sanitized public projection. The public GET /businesses/:id uses the
// same function but is guarded so it never triggers side-effect enrichment.
export const getBusinessFull = getBusiness;

export const updateBusiness = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const business = await prisma.business.findUnique({
      where: { id },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (
      req.user!.role !== 'ADMIN' &&
      business.ownerId !== req.user!.id
    ) {
      throw new CustomError('Unauthorized', 403);
    }

    const ALLOWED_BUSINESS_FIELDS = [
      'name',
      'description',
      'category',
      'address',
      'city',
      'state',
      'country',
      'postalCode',
      'phone',
      'email',
      'website',
      'logoUrl',
      'coverImageUrl',
      'timezone',
      'currency',
      'operatingHours',
      'bookingAdvanceDays',
      'cancellationHours',
      'requireDeposit',
      'depositAmount',
      'depositPercentage',
      'serviceAddress',
      'serviceRadiusMiles',
      'maxConcurrentBookings',
      'latitude',
      'longitude',
    ] as const;

    const updateData: Record<string, unknown> = {};
    if (req.body && typeof req.body === 'object') {
      for (const field of ALLOWED_BUSINESS_FIELDS) {
        if (req.body[field] !== undefined) {
          updateData[field] = req.body[field];
        }
      }
    }

    const updated = await prisma.business.update({
      where: { id },
      data: updateData,
    });

    if (req.body?.settings && typeof req.body.settings === 'object') {
      await SettingsService.updateSettings(id, req.body.settings);
    }

    res.json({
      success: true,
      message: 'Business updated successfully',
      data: { business: updated },
    });
  } catch (error) {
    next(error);
  }
};

export const getBusinessReservations = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;
    const { status, date, page = 1, limit = 20 } = req.query;

    // Verify business ownership
    const business = await prisma.business.findUnique({
      where: { id },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (
      req.user!.role !== 'ADMIN' &&
      business.ownerId !== req.user!.id
    ) {
      throw new CustomError('Unauthorized', 403);
    }

    const where: any = { businessId: id };
    if (status) {
      where.status = status;
    }
    if (date) {
      const dateStart = new Date(date as string);
      dateStart.setHours(0, 0, 0, 0);
      const dateEnd = new Date(date as string);
      dateEnd.setHours(23, 59, 59, 999);
      where.reservationDate = {
        gte: dateStart,
        lte: dateEnd,
      };
    }

    const [reservations, total] = await Promise.all([
      prisma.booking.findMany({
        where: { businessId: id },
        include: {
          client: true,
        },
        orderBy: { slotStart: 'asc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.booking.count({ where: { businessId: id } }),
    ]);

    res.json({
      success: true,
      data: {
        reservations,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getBusinessAnalytics = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.query;

    // Verify business ownership
    const business = await prisma.business.findUnique({
      where: { id },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (
      req.user!.role !== 'ADMIN' &&
      business.ownerId !== req.user!.id
    ) {
      throw new CustomError('Unauthorized', 403);
    }

    const dateFilter: any = {};
    if (startDate) dateFilter.gte = new Date(startDate as string);
    if (endDate) dateFilter.lte = new Date(endDate as string);

    const now = new Date();

    const [
      totalReservations,
      confirmed,
      noShows,
      cancellations,
      completed,
    ] = await Promise.all([
      prisma.booking.count({ where: { businessId: id } }),
      prisma.booking.count({ where: { businessId: id, status: 'confirmed' } }),
      prisma.booking.count({ where: { businessId: id, status: 'no_show' } }),
      prisma.booking.count({ where: { businessId: id, status: 'cancelled' } }),
      prisma.booking.count({ where: { businessId: id, status: 'completed' } }),
    ]);

    const noShowRate =
      totalReservations > 0 ? (noShows / totalReservations) * 100 : 0;
    const cancellationRate =
      totalReservations > 0 ? (cancellations / totalReservations) * 100 : 0;
    const completionRate =
      totalReservations > 0 ? (completed / totalReservations) * 100 : 0;

    res.json({
      success: true,
      data: {
        analytics: {
          totalReservations,
          confirmed,
          noShows,
          cancellations,
          completed,
          noShowRate: parseFloat(noShowRate.toFixed(2)),
          cancellationRate: parseFloat(cancellationRate.toFixed(2)),
          completionRate: parseFloat(completionRate.toFixed(2)),
          reservationsByStatus: [],
          protectedRevenue: 0,
          unprotectedBookings: 0,
          avgUpcomingRisk: 50,
          noShowByDay: [],
          noShowByHour: [],
          businessCategory: business.category,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getBusinessReviews = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const business = await prisma.business.findUnique({
      where: { id },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    res.json({
      success: true,
      data: { 
        reviews: [],
        pabandiReviews: [],
        rating: business.rating,
        reviewCount: business.reviewCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const claimBusiness = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const { prisma } = await import('../utils/database');
    const { id } = req.params;

    // Must be authenticated to claim
    if (!req.user || !req.user.id) {
      throw new CustomError('Unauthorized to claim business', 401);
    }

    const business = await prisma.business.findUnique({
      where: { id },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (business.isClaimed || business.ownerId) {
      throw new CustomError('This business has already been claimed', 400);
    }

    // Instant Claim Logic
    const updatedBusiness = await prisma.business.update({
      where: { id },
      data: {
        ownerId: req.user.id,
        isClaimed: true,
      },
    });

    res.json({
      success: true,
      data: { business: updatedBusiness },
      message: 'Business claimed successfully',
    });
  } catch (error) {
    next(error);
  }
};


export const getBusinessCustomers = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const business = await prisma.business.findUnique({
      where: { id }
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new CustomError('Not authorized', 403);
    }

    const clients = await prisma.crmClient.findMany({
      where: { businessId: id },
    });

    const customers = clients.map((c) => ({
      user: {
        id: c.id,
        firstName: c.name,
        lastName: '',
        email: c.email || '',
        phone: c.phone || '',
        reliabilityScore: c.reliabilityScore,
      },
      totalBookings: 0,
      noShowCount: 0,
      totalSpend: 0,
      lastBookingDate: c.createdAt,
      customerName: c.name,
      customerPhone: c.phone || '',
      customerEmail: c.email || '',
    }));

    res.json({
      success: true,
      data: { customers }
    });

  } catch (error) {
    next(error);
  }
};

export const generateBookingLink = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const business = await prisma.business.findUnique({
      where: { id }
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new CustomError('Not authorized', 403);
    }

    // Generate slug from name
    let baseSlug = business.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    if (!baseSlug) baseSlug = 'business';

    // Ensure uniqueness
    let slug = baseSlug;
    let count = 1;
    while (true) {
      const existing = await prisma.business.findFirst({ where: { slug, id: { not: id } } });
      if (!existing) break;
      slug = `${baseSlug}-${count}`;
      count++;
    }

    const updated = await prisma.business.update({
      where: { id },
      data: { slug },
    });

    res.json({
      success: true,
      data: { slug: updated.slug },
      message: 'Booking link generated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// Public, read-only lookup by slug — returns enough data for the booking
// surface (settings, hours, services, location). Unclaimed but ACTIVE businesses
// are still bookable (the normal case before an owner claims the profile), so we
// do NOT 404 those — only truly missing or deactivated businesses 404.
export const getBusinessBySlug = async (
  req: Request | any,
  res: Response,
  next: NextFunction
) => {
  try {
    const { slug } = req.params;
    const business = await prisma.business.findUnique({
      where: { slug },
      include: {
        settings: true,
        businessHours: true,
        services: { where: { isActive: true }, orderBy: { price: 'asc' } },
      },
    });

    if (!business || business.isActive === false) {
      throw new CustomError('Business not found', 404);
    }

    res.json({
      success: true,
      data: {
        id: business.id,
        name: business.name,
        slug: business.slug,
        description: business.description || null,
        category: business.category || null,
        address: business.address || null,
        city: business.city || null,
        currency: business.currency || 'PKR',
        requireDeposit: business.requireDeposit,
        depositAmount: business.depositAmount || null,
        depositPercentage: business.depositPercentage || null,
        latitude: business.latitude || null,
        longitude: business.longitude || null,
        phone: business.phone || null,
        email: business.email || null,
        website: business.website || null,
        coverImageUrl: business.coverImageUrl || null,
        rating: business.rating || null,
        reviewCount: business.reviewCount || 0,
        isClaimed: business.isClaimed,
        isVerified: business.isVerified,
        trustScore: business.trustScore || 50,
        businessTier: business.businessTier || 'STANDARD',
        settings: business.settings || null,
        services: business.services || [],
        businessHours: business.businessHours || [],
        tables: [],
        googleReviews: [],
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getBusinessServices = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    let businessId = id;
    
    // Support googlePlaceId lookup
    if (id.startsWith('osm-') || id.length > 25) {
      const b = await prisma.business.findFirst({ where: { OR: [{ id }, { googlePlaceId: id }] } });
      if (b) businessId = b.id;
    }

    const services = await prisma.businessService.findMany({
      where: { businessId, isActive: true },
      orderBy: { createdAt: 'asc' }
    });
    return ok(res, { services });
  } catch (error) {
    next(error);
  }
};

export const createBusinessService = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { name, description, price, duration, isActive } = req.body;
    const business = await prisma.business.findUnique({ where: { id } });

    if (!business || (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN')) {
      return fail(res, 'Not authorized', 403);
    }

    const service = await prisma.businessService.create({
      data: {
        businessId: id,
        name,
        description,
        price: parseFloat(price),
        duration: parseInt(duration),
        isActive: isActive !== undefined ? isActive : true
      }
    });
    return ok(res, { service });
  } catch (error) {
    next(error);
  }
};

export const updateBusinessService = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id, serviceId } = req.params;
    const { name, description, price, duration, isActive } = req.body;
    const business = await prisma.business.findUnique({ where: { id } });

    if (!business || (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const existingService = await prisma.businessService.findUnique({ where: { id: serviceId } });
    if (!existingService || existingService.businessId !== id) {
      return res.status(404).json({ success: false, message: 'Service not found in this business' });
    }

    const service = await prisma.businessService.update({
      where: { id: serviceId },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(price !== undefined && { price: parseFloat(price) }),
        ...(duration !== undefined && { duration: parseInt(duration) }),
        ...(isActive !== undefined && { isActive }),
      }
    });
    return ok(res, { service });
  } catch (error) {
    next(error);
  }
};

export const deleteBusinessService = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id, serviceId } = req.params;
    const business = await prisma.business.findUnique({ where: { id } });

    if (!business || (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN')) {
      return fail(res, 'Not authorized', 403);
    }

    const existingService = await prisma.businessService.findUnique({ where: { id: serviceId } });
    if (!existingService || existingService.businessId !== id) {
      return fail(res, 'Service not found in this business', 404);
    }

    await prisma.businessService.delete({
      where: { id: serviceId }
    });
    return ok(res, { message: 'Service deleted' });
  } catch (error) {
    next(error);
  }
};

export const connectChannex = async (req: AuthRequest, res: Response, next: NextFunction) => {
  return res.status(400).json({ success: false, message: 'Channex integration is discontinued.' });
};

export const generateApiKey = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;
    
    // Verify ownership
    const business = await prisma.business.findUnique({ where: { id } });
    if (!business || (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Key name is required' });
    }

    const rawKey = crypto.randomBytes(32).toString('hex');
    const apiKey = `pk_live_${rawKey}`;

    res.status(201).json({
      success: true,
      message: 'API Key generated successfully. Please copy it now as it will not be shown again.',
      data: {
        id: crypto.randomUUID(),
        name,
        apiKey,
        createdAt: new Date(),
      }
    });
  } catch (error: any) {
    next(error);
  }
};

export const getApiKeys = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;
    
    // Verify ownership
    const business = await prisma.business.findUnique({ where: { id } });
    if (!business || (business.ownerId !== req.user!.id && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    res.json({
      success: true,
      data: { apiKeys: [] }
    });
  } catch (error) {
    next(error);
  }
};

export const connectStripe = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    
    const business = await prisma.business.findUnique({
      where: { id },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (business.ownerId !== req.user?.id && req.user?.role !== 'ADMIN') {
      throw new CustomError('Not authorized', 403);
    }

    let accountId = business.stripeAccountId;

    if (!accountId) {
      accountId = await stripeService.createConnectAccount(business.id);
      await prisma.business.update({
        where: { id: business.id },
        data: { stripeAccountId: accountId },
      });
    }

    const onboardingUrl = await stripeService.createAccountLink(accountId);

    res.json({
      success: true,
      data: {
        url: onboardingUrl,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getPayoutStatus = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { payoutReference } = req.query;

    if (!payoutReference || typeof payoutReference !== 'string') {
      return fail(res, 'payoutReference query parameter is required', 400);
    }

    const business = await prisma.business.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!business) {
      return fail(res, 'Business not found', 404);
    }
    if (business.ownerId !== req.user?.id && req.user?.role !== 'ADMIN') {
      return fail(res, 'Not authorized to view payouts for this business', 403);
    }

    const intent = await prisma.offrampIntent.findFirst({
      where: {
        businessId: id,
        metadata: {
          path: ['payoutReference'],
          equals: payoutReference,
        },
      },
      orderBy: { requestedAt: 'desc' },
    });

    if (!intent) {
      return fail(res, 'Payout intent not found', 404);
    }

    const meta = (intent.metadata as Record<string, unknown>) || {};
    return ok(res, {
      intent,
      payout: {
        reference: meta.payoutReference || payoutReference,
        targetRaastId: meta.targetRaastId || null,
        currency: meta.currency || 'PKR',
        status: intent.status,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const requestPayout = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { amount, targetRaastId, currency } = req.body;

    const business = await prisma.business.findUnique({
      where: { id },
      include: { owner: true },
    });

    if (!business) {
      throw new CustomError('Business not found', 404);
    }

    if (business.ownerId !== req.user?.id && req.user?.role !== 'ADMIN') {
      throw new CustomError('Not authorized', 403);
    }

    if (!amount || !targetRaastId) {
      throw new CustomError('Amount and targetRaastId are required', 400);
    }

    // Map the old B2B PayoutRequest to the new OfframpIntent structure.
    // Prefer the business owner's wallet address if available; otherwise fall back
    // to an EVM placeholder so the API flow still completes for unlinked accounts.
    const walletAddress =
      business.owner?.walletAddress || '0x0000000000000000000000000000000000000000';

    const intent = await offrampService.requestIntent(
      walletAddress,
      parseFloat(amount),
      270.0, // minRatePkr stub
      'Raast',
      targetRaastId,
      business.id
    );

    const payoutReference = `raast_${business.id}_${Date.now()}`;
    const updatedIntent = await prisma.offrampIntent.update({
      where: { id: intent.id },
      data: {
        metadata: {
          ...((intent.metadata as Record<string, unknown>) || {}),
          payoutReference,
          targetRaastId,
          currency: currency || 'PKR',
        },
      },
    });

    res.json({
      success: true,
      data: {
        intent: updatedIntent,
      },
    });
  } catch (error) {
    next(error);
  }
};
