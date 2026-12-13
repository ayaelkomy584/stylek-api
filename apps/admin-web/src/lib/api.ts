export const BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:3000/api';

let accessToken: string | null = null;
export const setToken = (token: string | null) => { accessToken = token; };
export const hasToken = () => Boolean(accessToken);

export type ApiError = { code: string; message: string };

/** Arabic wording for every error the admin can show. Unknown codes fall back to a generic line. */
const AR_ERRORS: Record<string, string> = {
  OTP_RATE_LIMITED: 'طلبات كتير في وقت قصير. استنى ربع ساعة وجرب تاني.',
  OTP_NOT_FOUND: 'الرمز انتهى. اطلب رمز جديد.',
  OTP_INVALID: 'الرمز غلط. راجع الأرقام وجرب تاني.',
  OTP_EXPIRED: 'الرمز انتهى. اطلب رمز جديد.',
  OTP_ATTEMPTS_EXCEEDED: 'جربت كتير. اطلب رمز جديد.',
  USER_NOT_FOUND: 'مفيش حساب بالرقم ده.',
  UNAUTHORIZED: 'محتاج تسجل الدخول تاني.',
  FORBIDDEN: 'مش مسموح لك بالإجراء ده.',
  // The guard answers PERMISSION_DENIED; it used to fall through to the generic line.
  PERMISSION_DENIED: 'مش مسموح لك بالإجراء ده.',
  NOT_AVAILABLE: 'الخدمة دي متاحة في بيئة التطوير بس.',
  VALIDATION_ERROR: 'البيانات مش مظبوطة. راجع الحقول وجرب تاني.',
  // The API answers VALIDATION_FAILED; the admin used to fall through to the generic line.
  VALIDATION_FAILED: 'البيانات مش مظبوطة. راجع الحقول وجرب تاني.',
  BRANCH_REQUIRED: 'اختار الفرع الأول.',
  BUSINESS_REQUIRED: 'اختار المنشأة الأول.',
  ROLE_NOT_FOUND: 'الصلاحية دي مش موجودة.',
  GRANT_OUT_OF_SCOPE: 'مش من حقك تدّي صلاحية في المنشأة دي.',
  GRANT_ESCALATION: 'مش من حقك تدّي صلاحية مش معاك انت.',
  PLATFORM_ONLY: 'الحاجة دي لموظفي المنصة بس.',
  BRANCH_HAS_FUTURE_BOOKINGS: 'الفرع فيه حجوزات جاية. اقفل الحجوزات أو استنى لحد ما تخلص.',
  SERVICE_HAS_FUTURE_BOOKINGS: 'الخدمة فيها حجوزات جاية. أوقفها بدل ما تحذفها.',
  BOOKING_NOT_FOUND: 'الحجز مش موجود.',
  BRANCH_NOT_FOUND: 'الفرع مش موجود.',
  BUSINESS_NOT_FOUND: 'النشاط مش موجود.',
  NOT_FOUND: 'الصفحة أو الطلب مش موجود. جرب تحدّث الصفحة.',
  NETWORK: 'مش قادرين نوصل بالسيرفر دلوقتي. اتأكد من الإنترنت وجرب تاني.',
};

export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  const code = raw.split(':')[0]?.trim() ?? '';
  if (AR_ERRORS[code]) return AR_ERRORS[code];
  if (/^HTTP 5/.test(raw)) return 'فيه مشكلة عندنا دلوقتي. جرب تاني بعد شوية.';
  if (/^HTTP 4/.test(raw)) return 'الطلب مش مظبوط. جرب تاني.';
  if (/fetch|network|failed to fetch/i.test(raw)) return AR_ERRORS.NETWORK;
  return 'حصلت مشكلة مؤقتة. جرب تاني بعد شوية.';
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (body as { error?: ApiError }).error;
    throw new Error(err ? `${err.code}: ${err.message}` : `HTTP ${res.status}`);
  }
  return body as T;
}

export type Page<T> = { data: T[]; total: number; limit: number; offset: number };
export type Business = { id: string; nameAr: string; status: string; phone: string; avatarUrl: string | null; _count?: { branches: number } };
export type Branch = { id: string; nameAr: string; city: string; area: string | null; status: string; acceptingBookings: boolean; ratingAverage: string | null; ratingCount: number; business?: { id: string; nameAr: string; avatarUrl: string | null } | null; categories?: { category: { code: string; nameAr: string } }[] };

export type AdRow = {
  id: string;
  titleAr: string;
  bodyAr: string | null;
  imageUrl: string | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  sortOrder: number;
  /** running, scheduled, finished or off. The admin list does not show it yet. */
  state: 'running' | 'scheduled' | 'finished' | 'off';
  business: { id: string; nameAr: string } | null;
  branch: { id: string; nameAr: string; city: string; area: string | null; businessId: string } | null;
};

export type AuditRow = { id: string; action: string; entityType: string; entityId: string | null; createdAt: string; actorUserId: string | null; before?: any; after?: any; entityMissing?: boolean };
export type Me = { user: { id: string; fullName: string; phone: string }; roles: { roleCode: string; scope: string }[]; permissions: string[] };

export async function uploadAdImage(adId: string, file: File): Promise<void> {
  const res = await fetch(`${BASE}/platform/ads/${adId}/image`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken ?? ''}`, 'content-type': file.type },
    body: file,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = (body as { error?: ApiError }).error;
    throw new Error(err ? `${err.code}: ${err.message}` : `HTTP ${res.status}`);
  }
}

export async function uploadBusinessAvatar(businessId: string, file: File): Promise<void> {
  const res = await fetch(`${BASE}/businesses/${businessId}/avatar`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken ?? ''}`, 'content-type': file.type },
    body: file,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = (body as { error?: ApiError }).error;
    throw new Error(err ? `${err.code}: ${err.message}` : `HTTP ${res.status}`);
  }
}

export async function deleteBusinessAvatar(businessId: string): Promise<void> {
  const res = await fetch(`${BASE}/businesses/${businessId}/avatar`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${accessToken ?? ''}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export type StaffRow = {
  id: string;
  userId: string;
  businessId: string;
  branchId: string | null;
  role: { code: string; nameAr: string; scope: string };
  branch: { id: string; nameAr: string } | null;
  user: { id: string; fullName: string; phone: string; status: string; avatarUrl: string | null } | null;
};

export async function reviewBusiness(id: string, decision: 'approved' | 'rejected' | 'needs_info', reason?: string) {
  return call(`/platform/businesses/${id}/review`, {
    method: 'POST',
    body: JSON.stringify({ decision, reason }),
  });
}

export async function listStaff(businessId: string): Promise<StaffRow[]> {
  return call<StaffRow[]>(`/businesses/${businessId}/staff`);
}

export async function grantStaff(businessId: string, body: { phone: string; roleCode: string; branchId?: string }) {
  return call(`/businesses/${businessId}/staff`, { method: 'POST', body: JSON.stringify(body) });
}

export async function revokeStaff(businessId: string, grantId: string) {
  return call(`/businesses/${businessId}/staff/${grantId}`, { method: 'DELETE' });
}

export type BookingRow = {
  id: string;
  status: string;
  type: string;
  scheduledAt: string | null;
  createdAt: string;
  priceSnapshot: string | null;
  service: { nameAr: string; durationMinutes: number };
  branch: { id: string; nameAr: string };
  employee: { id: string; user: { fullName: string } | null } | null;
  customer?: { fullName: string } | null;
  localDate?: string | null;
  localTime?: string | null;
  queueEntry: { ticketNumber: number; status: string } | null;
};

export async function listBookings(branchId: string, date?: string, scope?: 'appointment' | 'any'): Promise<BookingRow[]> {
  const qs = date ? `?date=${date}${scope ? `&scope=${scope}` : ''}` : '';
  return call<BookingRow[]>(`/branches/${branchId}/bookings${qs}`);
}

/** Bookings between two days, both in the branch's own calendar. */
export async function listBookingsRange(branchId: string, from: string, to: string, status?: string): Promise<BookingRow[]> {
  const scope = '&scope=appointment';
  return call<BookingRow[]>(`/branches/${branchId}/bookings?from=${from}&to=${to}${scope}${status ? `&status=${status}` : ''}`);
}

export async function bookingAction(bookingId: string, action: 'confirm' | 'reject' | 'approaching' | 'start' | 'complete' | 'no-show', reason?: string) {
  return call(`/bookings/${bookingId}/${action}`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export type QueueRow = {
  id: string;
  ticketNumber: number;
  status: string;
  booking: { service: { nameAr: string; durationMinutes: number } } | null;
  employee: { user: { fullName: string } | null } | null;
};

export async function listQueue(branchId: string): Promise<{ entries: QueueRow[]; waiting: number; estimatedWaitMinutes: number; estimate: boolean }> {
  return call(`/branches/${branchId}/queue`);
}

export async function callNext(branchId: string) {
  return call(`/branches/${branchId}/queue/next`, { method: 'POST' });
}

export const api = {
  requestOtp: (phone: string) =>
    call<{ channel: string; delivered: boolean; devCode?: string; expiresInSeconds: number }>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  verifyOtp: (phone: string, code: string) =>
    call<{ accessToken: string; refreshToken: string }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    }),
  demoLogin: (phone: string) =>
    call<{ accessToken: string; refreshToken: string }>('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  me: () => call<Me>('/auth/me'),
  businesses: () => call<Page<Business>>('/businesses?limit=50'),
  branches: () => call<Page<Branch>>('/branches?limit=50'),
  users: () => call<Page<{ id: string; fullName: string; phone: string; status: string; avatarUrl: string | null }>>('/users?limit=50'),
  audit: () => call<Page<AuditRow>>('/platform/audit-logs?limit=100'),
  plans: () => call<Plan[]>('/subscription-plans'),
  ads: () => call<{ data: AdRow[] }>('/platform/ads'),
  permissions: () => call<{ code: string; nameAr: string }[]>('/rbac/permissions'),
  roles: () => call<{ code: string; nameAr: string; scope: string }[]>('/rbac/roles'),
  createAd: (body: {
    titleAr: string;
    bodyAr?: string | null;
    startsAt: string;
    endsAt: string;
    sortOrder?: number;
    isActive?: boolean;
    businessId?: string | null;
  }) => call<AdRow>('/platform/ads', { method: 'POST', body: JSON.stringify(body) }),
  updateAd: (
    id: string,
    body: {
      titleAr?: string;
      bodyAr?: string | null;
      startsAt?: string;
      endsAt?: string;
      sortOrder?: number;
      isActive?: boolean;
      businessId?: string | null;
    },
  ) => call<AdRow>(`/platform/ads/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteAd: (id: string) => call<{ id: string; deleted: boolean }>(`/platform/ads/${id}`, { method: 'DELETE' }),
  businessSubscription: (businessId: string) =>
    call<BusinessSubscription>(`/businesses/${businessId}/subscription`),
  updatePlan: (code: string, body: { nameAr?: string; priceEgp?: number; launchPriceEgp?: number | null; launchEndsAt?: string | null; isActive?: boolean }) =>
    call<{
      code: string;
      nameAr: string;
      durationMonths: number;
      priceEgp: number;
      launchPriceEgp: number | null;
      launchEndsAt: string | null;
      isActive: boolean;
    }>(
      `/platform/subscription-plans/${code}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  activateBusinessSubscription: (
    businessId: string,
    body: { planCode: string; paymentRoute: 'bank_transfer' | 'wallet' | 'cash' | 'other'; paymentReference: string; note?: string },
  ) =>
    call<{ businessId: string; status: string; planCode: string; endsAt: string | null; paymentReference: string | null }>(
      `/platform/businesses/${businessId}/subscription/activate`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
};

export type Plan = {
  code: string;
  nameAr: string;
  durationMonths: number;
  priceEgp: number;
  monthlyEquivalentEgp: number;
  isLaunchOffer: boolean;
  launchPriceEgp: number | null;
  launchEndsAt: string | null;
  launchWindowOpen: boolean;
  launchEndsAtMissing: boolean;
  payablePriceEgp: number;
  payableMonthlyEquivalentEgp: number;
  isBestValue: boolean;
};

export type BusinessSubscription = {
  businessId: string;
  status: 'none' | 'trialing' | 'active' | 'expired' | 'cancelled' | 'grace';
  plan: { code: string; nameAr: string; durationMonths: number; priceEgp: number; monthlyEquivalentEgp: number } | null;
  trialEndsAt: string | null;
  endsAt: string | null;
  daysLeft: number | null;
  paymentRoute: string | null;
  paymentReference: string | null;
};
