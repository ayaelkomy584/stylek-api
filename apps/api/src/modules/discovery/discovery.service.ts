import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';
import { branchLinks } from '../../common/branch-links';

export type DiscoveryQuery = {
  q?: string;
  category?: string;
  city?: string;
  area?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  acceptingNow?: boolean;
  sort?: 'nearest' | 'rating' | 'price' | 'newest';
  limit: number;
  offset: number;
};

const EARTH_KM = 6371;

const toRad = (deg: number) => (deg * Math.PI) / 180;

export const distanceKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Public discovery: only approved businesses with active branches are visible. */
@Injectable()
export class DiscoveryService {
  constructor(private readonly prisma: PrismaService) {}

  private baseWhere(query: DiscoveryQuery): Prisma.BranchWhereInput {
    const where: Prisma.BranchWhereInput = {
      status: 'active',
      deletedAt: null,
      // A lapsed or never-activated business is not public anywhere.
      business: publiclyVisibleBusinessWhere(),
    };
    if (query.acceptingNow) where.acceptingBookings = true;
    if (query.city) where.city = query.city;
    if (query.area) where.area = query.area;
    if (query.category) {
      // A business that works in the category belongs in it even when the branch
      // the customer is looking at carries a different label.
      where.OR = [
        { categories: { some: { category: { code: query.category } } } },
        { business: { categories: { some: { category: { code: query.category } } } } },
      ];
    }
    if (query.q) {
      where.OR = [
        { nameAr: { contains: query.q, mode: 'insensitive' } },
        { business: { nameAr: { contains: query.q, mode: 'insensitive' } } },
        { services: { some: { nameAr: { contains: query.q, mode: 'insensitive' }, isActive: true } } },
      ];
    }
    return where;
  }

  private shape(branch: any, origin?: { lat: number; lng: number }) {
    const services = (branch.services ?? []).filter((s: any) => s.isActive);
    // Only priced services count towards "from". Number(null) is 0, which used
    // to make a branch that prices at the counter look free; with no priced
    // service at all the answer is null, and the card shows no price text,
    // exactly like a branch with no services.
    const prices = services
      .map((s: any) => (s.priceEgp == null ? null : Number(s.priceEgp)))
      .filter((n: number | null): n is number => n != null && Number.isFinite(n));
    const rawKm = origin && branch.lat != null && branch.lng != null ? distanceKm(origin, { lat: Number(branch.lat), lng: Number(branch.lng) }) : null;
    const distance = rawKm == null ? null : Number(rawKm.toFixed(2));
    return {
      id: branch.id,
      nameAr: branch.nameAr,
      businessId: branch.businessId,
      // The page the printed code opens, and the code itself.
      ...branchLinks(branch.id),
      businessName: branch.business?.nameAr ?? null,
      avatarUrl: branch.business?.avatarUpdatedAt ? `/api/businesses/${branch.businessId}/avatar` : null,
      // The shop's own photos, in the order the owner arranged them.
      photos: ((branch.business as any)?.photos ?? []).map((photo: any) => ({
        id: photo.id,
        position: photo.position,
        url: `/api/businesses/${branch.businessId}/photos/${photo.id}`,
      })),
      city: branch.city,
      area: branch.area,
      addressLine: branch.addressLine,
      lat: branch.lat != null ? Number(branch.lat) : null,
      lng: branch.lng != null ? Number(branch.lng) : null,
      status: branch.status,
      // The branch's own number. Null when the branch has none: the app decides
      // whether to fall back to the business phone, so the two are never merged here.
      phone: branch.phone ?? null,
      acceptingBookings: branch.acceptingBookings,
      ratingAverage: branch.ratingAverage != null ? Number(branch.ratingAverage) : null,
      // The mobile branch page reads `rating`; the list card reads ratingAverage.
      // Both carry the same stored aggregate so the card and the page agree.
      rating: branch.ratingAverage != null ? Number(branch.ratingAverage) : null,
      ratingCount: branch.ratingCount,
      categories: (branch.categories ?? []).map((c: any) => ({ code: c.category.code, nameAr: c.category.nameAr })),
      // The whole set the business works in, so a card can say "حلاق وكوافير"
      // while the branch keeps its own single label above.
      businessCategories: ((branch.business as any)?.categories ?? []).map((c: any) => ({
        code: c.category.code,
        nameAr: c.category.nameAr,
      })),
      servicesCount: services.length,
      minPriceEgp: prices.length > 0 ? Math.min(...prices) : null,
      distanceKm: distance,
      // Metres as well, so the app can print "١٢٠ م" without converting.
      distanceMeters: rawKm == null ? null : Math.round(rawKm * 1000),
      // When the branch was added. The «جديد» badge and the newest row both
      // read this instead of guessing from list order.
      createdAt: branch.createdAt ?? null,
    };
  }

  private include = {
    business: {
      select: {
        id: true,
        nameAr: true,
        status: true,
        avatarUpdatedAt: true,
        photos: { select: { id: true, position: true }, orderBy: { position: 'asc' } },
        categories: { include: { category: { select: { id: true, code: true, nameAr: true } } } },
      },
    },
    categories: { include: { category: { select: { code: true, nameAr: true } } } },
    services: { select: { nameAr: true, priceEgp: true, isActive: true } },
  } as const;

  async search(query: DiscoveryQuery) {
    const origin = query.lat != null && query.lng != null ? { lat: query.lat, lng: query.lng } : undefined;
    const where = this.baseWhere(query);

    // Distance sorting and the radius filter need the computed value, so the
    // candidate set is capped before pagination.
    const capped = Boolean(origin) || query.sort === 'nearest';
    const take = capped ? 500 : query.limit;
    const skip = capped ? 0 : query.offset;

    let rows = await this.prisma.branch.findMany({
      where,
      include: this.include,
      take,
      skip,
      orderBy:
        query.sort === 'rating'
          ? [{ ratingAverage: 'desc' }, { ratingCount: 'desc' }]
          : query.sort === 'newest'
            ? [{ createdAt: 'desc' }]
            : [{ createdAt: 'asc' }],
    });

    let shaped = rows.map((row) => this.shape(row, origin));

    if (query.radiusKm && origin) {
      shaped = shaped.filter((b) => b.distanceKm != null && b.distanceKm <= (query.radiusKm as number));
    }
    // With the customer's coordinates and no explicit sort, nearest comes first.
    // A branch with no coordinates has no distance and sorts last, never fails.
    if (origin && (!query.sort || query.sort === 'nearest')) {
      shaped.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
    }
    if (query.sort === 'price') {
      shaped.sort((a, b) => (a.minPriceEgp ?? Infinity) - (b.minPriceEgp ?? Infinity));
    }

    const total = shaped.length;
    const page = shaped.slice(query.offset, query.offset + query.limit);
    return { data: page, total, limit: query.limit, offset: query.offset };
  }

  async branch(branchId: string, origin?: { lat: number; lng: number }) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() },
      include: {
        business: {
          select: {
            id: true,
            nameAr: true,
            status: true,
            phone: true,
            avatarUpdatedAt: true,
            photos: { select: { id: true, position: true }, orderBy: { position: 'asc' } },
            socialFacebook: true,
            socialInstagram: true,
            socialTiktok: true,
            socialWhatsapp: true,
          },
        },
        categories: { include: { category: { select: { code: true, nameAr: true } } } },
        services: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
          select: { id: true, nameAr: true, descriptionAr: true, priceEgp: true, durationMinutes: true, depositType: true, depositValue: true, categoryId: true, iconCode: true },
        },
        workingHours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }] },
        holidays: { where: { date: { gte: new Date(new Date().toDateString()) } }, orderBy: { date: 'asc' } },
        offers: { where: { isActive: true }, orderBy: { endsAt: 'asc' }, take: 5 },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });
    // The business block carries the contact details the profile screen shows as
    // icons. Four keys always, null when the business has not filled one.
    const {
      socialFacebook,
      socialInstagram,
      socialTiktok,
      socialWhatsapp,
      photos: photoRows,
      ...business
    } = branch.business as any;
    return {
      ...this.shape(branch, origin),
      business: {
        ...business,
        photos: (photoRows ?? []).map((photo: any) => ({
          id: photo.id,
          position: photo.position,
          url: `/api/businesses/${branch.businessId}/photos/${photo.id}`,
        })),
        socials: {
          facebook: socialFacebook ?? null,
          instagram: socialInstagram ?? null,
          tiktok: socialTiktok ?? null,
          whatsapp: socialWhatsapp ?? null,
        },
      },
      services: branch.services,
      workingHours: branch.workingHours,
      holidays: branch.holidays,
      offers: branch.offers,
    };
  }

  /** The home screen: nearby, available now, top rated and running offers. */
  async home(query: { lat?: number; lng?: number; limit: number }) {
    const origin = query.lat != null && query.lng != null ? { lat: query.lat, lng: query.lng } : undefined;
    const take = query.limit;
    const base: Prisma.BranchWhereInput = { status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() };

    const [availableNow, topRated, newest, offers] = await Promise.all([
      this.prisma.branch.findMany({
        where: { ...base, acceptingBookings: true },
        include: this.include,
        orderBy: [{ ratingAverage: 'desc' }, { createdAt: 'desc' }],
        take,
      }),
      this.prisma.branch.findMany({ where: { ...base, ratingCount: { gt: 0 } }, include: this.include, orderBy: [{ ratingAverage: 'desc' }, { ratingCount: 'desc' }], take }),
      this.prisma.branch.findMany({ where: base, include: this.include, orderBy: { createdAt: 'desc' }, take }),
      this.prisma.offer.findMany({
        where: { isActive: true, endsAt: { gte: new Date() }, branch: { status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() } },
        orderBy: { endsAt: 'asc' },
        take,
        include: {
          branch: {
            select: {
              id: true,
              nameAr: true,
              city: true,
              area: true,
              createdAt: true,
              categories: { include: { category: { select: { code: true, nameAr: true } } } },
            },
          },
        },
      }),
    ]);

    const nearby = origin
      ? (await this.prisma.branch.findMany({ where: base, include: this.include, take: 200 }))
          .map((row) => this.shape(row, origin))
          .filter((b) => b.distanceKm != null)
          .sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number))
          .slice(0, take)
      : [];

    return {
      nearby,
      availableNow: availableNow.map((row) => this.shape(row, origin)),
      topRated: topRated.map((row) => this.shape(row, origin)),
      newest: newest.map((row) => this.shape(row, origin)),
      offers: offers.map((offer) => ({
        ...offer,
        branch: {
          id: offer.branch.id,
          nameAr: offer.branch.nameAr,
          city: offer.branch.city,
          area: offer.branch.area,
          createdAt: offer.branch.createdAt,
          categories: (offer.branch.categories ?? []).map((c) => ({ code: c.category.code, nameAr: c.category.nameAr })),
        },
      })),
    };
  }

  /** Top rated branches as their own endpoint, so the app can page them without the whole home payload. */
  async topRated(query: { lat?: number; lng?: number; limit: number; offset: number }) {
    const origin = query.lat != null && query.lng != null ? { lat: query.lat, lng: query.lng } : undefined;
    const rows = await this.prisma.branch.findMany({
      where: { status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere(), ratingCount: { gt: 0 } },
      include: this.include,
      orderBy: [{ ratingAverage: 'desc' }, { ratingCount: 'desc' }],
      take: query.limit,
      skip: query.offset,
    });
    return rows.map((row) => this.shape(row, origin));
  }

  /**
   * The offers and ads feed. Offers are text plus a price: the payload carries no
   * image field at all, by design.
   */
  async offersFeed(query: { limit: number; offset: number; branchId?: string }) {
    const rows = await this.prisma.offer.findMany({
      where: {
        isActive: true,
        endsAt: { gte: new Date() },
        ...(query.branchId ? { branchId: query.branchId } : {}),
        branch: { status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() },
      },
      orderBy: [{ endsAt: 'asc' }],
      take: query.limit,
      skip: query.offset,
      include: {
        branch: {
          select: {
            id: true,
            nameAr: true,
            city: true,
            area: true,
            createdAt: true,
            categories: { include: { category: { select: { code: true, nameAr: true } } } },
            business: { select: { id: true, nameAr: true } },
          },
        },
      },
    });
    return rows.map((offer) => ({
      id: offer.id,
      titleAr: offer.titleAr,
      descriptionAr: offer.descriptionAr,
      discountType: offer.discountType,
      discountValue: Number(offer.discountValue),
      startsAt: offer.startsAt,
      endsAt: offer.endsAt,
      branch: {
        id: offer.branch.id,
        nameAr: offer.branch.nameAr,
        city: offer.branch.city,
        area: offer.branch.area,
        businessId: offer.branch.business?.id ?? null,
        businessName: offer.branch.business?.nameAr ?? null,
        createdAt: offer.branch.createdAt,
        categories: (offer.branch.categories ?? []).map((c) => ({ code: c.category.code, nameAr: c.category.nameAr })),
      },
    }));
  }

  categories() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      select: { id: true, code: true, nameAr: true, parentId: true },
    });
  }
}
