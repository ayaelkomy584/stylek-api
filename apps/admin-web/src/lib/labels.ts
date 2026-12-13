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
  'account.signup': 'أنشأ حساب جديد',
  'account.profile.update': 'عدّل بيانات حسابه',
  'account.phone.change': 'غيّر رقم تليفونه',
  'business.create': 'سجّل مركز جديد',
  'business.update': 'عدّل بيانات المركز',
  'business.submit': 'بعث المركز للمراجعة',
  'business.review': 'راجع المركز',
  'business.avatar.set': 'رفع صورة المركز',
  'business.avatar.clear': 'شال صورة المركز',
  'business.subscription.activate': 'فعّل اشتراك مدفوع',
  'branch.create': 'أضاف فرع',
  'branch.update': 'عدّل الفرع',
  'branch.working_hours.set': 'عدّل مواعيد العمل',
  'branch.holiday.add': 'قفل يوم في الفرع',
  'branch.holiday.remove': 'فتح اليوم المقفول',
  'service.create': 'أضاف خدمة',
  'service.update': 'عدّل خدمة',
  'employee.create': 'أضاف موظف',
  'staff.grant': 'أدّى صلاحية',
  'staff.revoke': 'شال صلاحية',
  'user_role.grant': 'أدّى صلاحية',
  'subscription.assign': 'خصّص باقة لفرع',
  'plan.update': 'عدّل باقة',
  'booking.create': 'حجز ميعاد',
  'booking.assign': 'عيّن الحجز لموظف',
  'booking.deposit_claimed': 'العميل قال إنه حوّل العربون',
  'booking.deposit_received': 'الفرع أكّد وصول العربون',
  'booking.deposit_not_received': 'الفرع قال إن العربون مجاش',
  'review.create': 'كتب تقييم',
  'review.moderate': 'راجع تقييم',
  'queue.walk_in': 'سجّل زائر في الطابور',
  'queue.call': 'نادى اللي بعده',
  'category.create': 'أضاف قسم',
  'ad.create': 'أضاف إعلان',
  'ad.update': 'عدّل إعلان',
  'ad.delete': 'حذف إعلان',
  'ad.image': 'رفع صورة إعلان',
  'ad.image.clear': 'شال صورة الإعلان',
  'branch.delete': 'حذف الفرع «{name}»',
  'service.delete': 'حذف الخدمة «{name}»',
};

/** Fills «{name}» in an audit sentence from the row's stored before/after snapshot. */
export function auditSentence(action: string, before?: any, after?: any): string {
  const sentence = AUDIT_ACTION_AR[action] ?? action;
  const name = before?.nameAr ?? before?.name ?? after?.nameAr ?? after?.name;
  return name ? sentence.replace('{name}', String(name)) : sentence.replace(/\s*«\{name\}»/, '');
}
