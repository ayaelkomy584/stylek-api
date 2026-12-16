/** Status words supplied by the product owner. Use these, nothing else. */
export const BUSINESS_STATUS_AR: Record<string, string> = {
  approved: 'مقبول',
  pending_review: 'تحت المراجعة',
  needs_info: 'ناقص بيانات',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export const USER_STATUS_AR: Record<string, string> = {
  active: 'شغال',
  suspended: 'موقوف',
  deleted: 'محذوف',
};

export const BRANCH_STATUS_AR: Record<string, string> = {
  draft: 'مسودة',
  active: 'شغال',
  closed: 'مقفول',
  paused: 'متوقف',
};

/** Falls back to the code so a value we have no word for is visible rather than blank. */
export const label = (map: Record<string, string>, code: string | null | undefined): string =>
  code ? map[code] ?? code : '';

/** What each audit action did, in the product owner's words. An unknown code shows as the code. */
export const AUDIT_ACTION_AR: Record<string, string> = {
  'auth.login': 'تسجيل دخول',
  'auth.login_failed': 'محاولة دخول مرفوضة',
  'auth.session_revoked': 'إنهاء جلسة',
  'account.signup': 'أنشأ حساب جديد',
  'account.profile.update': 'عدّل بيانات حسابه',
  'account.phone.change': 'غيّر رقم تليفونه',
  'account.delete': 'حذف حساب',
  'business.delete': 'حذف مركز',
  'business.create': 'سجّل مركز جديد',
  'business.update': 'عدّل بيانات المنشأة',
  'business.submit': 'بعث المنشأة للمراجعة',
  'business.review': 'راجع المنشأة',
  'business.avatar.set': 'رفع صورة المنشأة',
  'business.avatar.clear': 'حذف صورة المنشأة',
  'business.photo.add': 'إضافة صورة',
  'business.photo.replace': 'تغيير صورة',
  'business.photo.remove': 'حذف صورة',
  'business.subscription.activate': 'فعّل اشتراك مدفوع',
  'branch.create': 'أضاف فرع',
  'branch.update': 'عدّل الفرع',
  'branch.working_hours.set': 'عدّل مواعيد العمل',
  'branch.holiday.add': 'أضاف إجازة فرع',
  'branch.holiday.remove': 'ألغى إجازة فرع',
  'service.create': 'أضاف خدمة',
  'service.update': 'عدّل خدمة',
  'employee.create': 'أضاف موظف',
  'staff.grant': 'منح صلاحية',
  'staff.revoke': 'سحب صلاحية',
  'user_role.grant': 'منح صلاحية',
  'subscription.assign': 'خصّص باقة لفرع',
  'plan.update': 'عدّل باقة',
  'booking.create': 'حجز ميعاد',
  'booking.assign': 'عيّن الحجز لموظف',
  'booking.deposit_claimed': 'العميل قال إنه حوّل العربون',
  'booking.deposit_received': 'الفرع أكّد وصول العربون',
  'booking.deposit_not_received': 'لم يصل العربون',
  'booking.cancelled': 'ألغى حجز',
  'booking.confirmed': 'أكد حجز',
  'booking.rejected': 'رفض حجز',
  'booking.completed': 'أنهى حجز',
  'booking.in_service': 'بدأ الخدمة',
  'booking.approaching': 'اقترب ميعاد الحجز',
  'review.create': 'كتب تقييم',
  'review.moderate': 'راجع تقييم',
  'queue.walk_in': 'سجّل زائر في الطابور',
  'queue.call': 'نادى الدور التالي',
  'category.create': 'أضاف قسم',
  'ad.create': 'أضاف إعلان',
  'ad.update': 'عدّل إعلان',
  'ad.delete': 'حذف إعلان',
  'ad.image': 'رفع صورة إعلان',
  'ad.image.clear': 'حذف صورة الإعلان',
  'branch.delete': 'حذف الفرع «{name}»',
  'service.delete': 'حذف الخدمة «{name}»',
};

/** Fills «{name}» in an audit sentence from the row's stored before/after snapshot. */
export function auditSentence(action: string, before?: any, after?: any): string {
  const sentence = AUDIT_ACTION_AR[action] ?? action;
  const name = before?.nameAr ?? before?.name ?? after?.nameAr ?? after?.name;
  return name ? sentence.replace('{name}', String(name)) : sentence.replace(/\s*«\{name\}»/, '');
}

/** What each audit entity is called, in the product owner's words. */
export const ENTITY_AR: Record<string, string> = {
  branch: 'فرع',
  booking: 'حجز',
  employee: 'موظف',
  service: 'خدمة',
  user_role: 'صلاحية',
  ad: 'إعلان',
  branch_holiday: 'إجازة فرع',
  business: 'منشأة',
  business_photo: 'صور المركز',
  category: 'تصنيف',
  queue_entry: 'طابور',
  review: 'تقييم',
  subscription_plan: 'باقة',
  branch_subscription: 'باقة',
  user: 'مستخدم',
};

/** A removed booking reads as a booking that was deleted, not as a uuid. */
export const ENTITY_REMOVED_AR: Record<string, string> = { booking: 'حجز محذوف' };

/** Arabic wording for every error the admin can show. Unknown codes fall back to a generic line. */
/** Arabic wording for every error the admin can show. Unknown codes fall back to a generic line. */
export const AR_ERRORS: Record<string, string> = {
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
  PAYMENT_REFERENCE_ALREADY_USED: 'رقم الدفع ده اتسجل قبل كده، والاشتراك اتفعّل بيه. اتأكد من الرقم.',
  BRANCH_REQUIRED: 'اختار الفرع الأول.',
  BUSINESS_REQUIRED: 'اختار المنشأة الأول.',
  ROLE_NOT_FOUND: 'الصلاحية دي مش موجودة.',
  GRANT_OUT_OF_SCOPE: 'مش من حقك تدّي صلاحية في المنشأة دي.',
  GRANT_ESCALATION: 'مش من حقك تدّي صلاحية مش معاك انت.',
  PLATFORM_ONLY: 'الحاجة دي لموظفي المنصة بس.',
  PLATFORM_CANNOT_CREATE_BUSINESS: 'المنشأة يسجّلها صاحبها، مش إدارة المنصة.',
  SELF_REVIEW_NOT_ALLOWED: 'مش مسموح تراجع منشأة أنت صاحبها.',
  BRANCH_HAS_FUTURE_BOOKINGS: 'الفرع فيه حجوزات جاية. اقفل الحجوزات أو استنى لحد ما تخلص.',
  SERVICE_HAS_FUTURE_BOOKINGS: 'الخدمة فيها حجوزات جاية. أوقفها بدل ما تحذفها.',
  BOOKING_NOT_FOUND: 'الحجز مش موجود.',
  BRANCH_NOT_FOUND: 'الفرع مش موجود.',
  BUSINESS_NOT_FOUND: 'النشاط مش موجود.',
  NOT_FOUND: 'الصفحة أو الطلب مش موجود. جرب تحدّث الصفحة.',
  NETWORK: 'مش قادرين نوصل بالسيرفر دلوقتي. اتأكد من الإنترنت وجرب تاني.',
};
