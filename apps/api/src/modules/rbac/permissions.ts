// Permission catalog. Codes are stable and used in guards, seeds and tests.
export const PERMISSIONS = {
  platformRead: 'platform.read',
  platformManage: 'platform.manage',
  userRead: 'user.read',
  userManage: 'user.manage',
  businessRead: 'business.read',
  businessCreate: 'business.create',
  businessUpdate: 'business.update',
  businessReview: 'business.review',
  branchRead: 'branch.read',
  branchCreate: 'branch.create',
  branchUpdate: 'branch.update',
  serviceRead: 'service.read',
  serviceWrite: 'service.write',
  employeeRead: 'employee.read',
  employeeWrite: 'employee.write',
  bookingRead: 'booking.read',
  bookingManage: 'booking.manage',
  queueManage: 'queue.manage',
  reviewModerate: 'review.moderate',
  subscriptionRead: 'subscription.read',
  subscriptionManage: 'subscription.manage',
  auditRead: 'audit.read',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_CATALOG: { code: PermissionCode; nameAr: string }[] = [
  { code: 'platform.read', nameAr: 'قراءة بيانات المنصة' },
  { code: 'platform.manage', nameAr: 'إدارة إعدادات المنصة' },
  { code: 'user.read', nameAr: 'قراءة المستخدمين' },
  { code: 'user.manage', nameAr: 'إدارة المستخدمين والأدوار' },
  { code: 'business.read', nameAr: 'قراءة الأنشطة' },
  { code: 'business.create', nameAr: 'إنشاء نشاط' },
  { code: 'business.update', nameAr: 'تعديل بيانات النشاط' },
  { code: 'business.review', nameAr: 'مراجعة واعتماد الأنشطة' },
  { code: 'branch.read', nameAr: 'قراءة الفروع' },
  { code: 'branch.create', nameAr: 'إضافة فرع' },
  { code: 'branch.update', nameAr: 'تعديل الفرع' },
  { code: 'service.read', nameAr: 'قراءة الخدمات والأسعار' },
  { code: 'service.write', nameAr: 'إدارة الخدمات والأسعار' },
  { code: 'employee.read', nameAr: 'قراءة الموظفين' },
  { code: 'employee.write', nameAr: 'إدارة الموظفين' },
  { code: 'booking.read', nameAr: 'قراءة الحجوزات' },
  { code: 'booking.manage', nameAr: 'إدارة الحجوزات وقائمة الانتظار' },
  { code: 'queue.manage', nameAr: 'إدارة قائمة الانتظار' },
  { code: 'review.moderate', nameAr: 'مراجعة التقييمات' },
  { code: 'subscription.read', nameAr: 'قراءة الاشتراكات' },
  { code: 'subscription.manage', nameAr: 'إدارة الاشتراكات والباقات' },
  { code: 'audit.read', nameAr: 'قراءة سجل العمليات' },
];

export const ROLE_CATALOG: { code: string; nameAr: string; scope: 'platform' | 'business' | 'branch' | 'self'; permissions: PermissionCode[] }[] = [
  {
    code: 'platform_admin',
    nameAr: 'مسؤول المنصة',
    scope: 'platform',
    // Every permission except creating a business: an owner creates their own.
    permissions: PERMISSION_CATALOG.map((p) => p.code).filter((code) => code !== 'business.create'),
  },
  {
    code: 'platform_staff',
    nameAr: 'موظف المنصة',
    scope: 'platform',
    permissions: ['platform.read', 'user.read', 'business.read', 'business.review', 'review.moderate', 'subscription.read', 'audit.read'],
  },
  {
    code: 'business_owner',
    nameAr: 'صاحب النشاط',
    scope: 'business',
    permissions: ['business.read', 'business.update', 'branch.read', 'branch.create', 'branch.update', 'service.read', 'service.write', 'employee.read', 'employee.write', 'booking.read', 'booking.manage', 'queue.manage', 'subscription.read', 'audit.read', 'user.manage'],
  },
  {
    code: 'delegated_manager',
    nameAr: 'مدير مفوض',
    scope: 'business',
    permissions: ['business.read', 'branch.read', 'branch.update', 'service.read', 'service.write', 'employee.read', 'employee.write', 'booking.read', 'booking.manage', 'queue.manage', 'audit.read', 'user.manage'],
  },
  {
    code: 'branch_manager',
    nameAr: 'مدير فرع',
    scope: 'branch',
    permissions: ['branch.read', 'branch.update', 'service.read', 'service.write', 'employee.read', 'employee.write', 'booking.read', 'booking.manage', 'queue.manage', 'audit.read'],
  },
  {
    code: 'employee',
    nameAr: 'موظف',
    scope: 'branch',
    permissions: ['branch.read', 'service.read', 'booking.read', 'booking.manage', 'queue.manage'],
  },
  {
    code: 'customer',
    nameAr: 'عميل',
    scope: 'self',
    permissions: [],
  },
];
