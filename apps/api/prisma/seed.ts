/**
 * Development fixtures only.
 *
 * Every account here is unmistakably fake: e-mails end in @fixture.invalid and
 * every display name starts with [بيانات تجريبية]. The script refuses to run
 * against production. It is idempotent, so it can run on every fresh database.
 */
import { PrismaClient, RoleScope } from '@prisma/client';
import { PERMISSION_CATALOG, ROLE_CATALOG } from '../src/modules/rbac/permissions';

const prisma = new PrismaClient();
const FIXTURE_TAG = '[بيانات تجريبية]';

async function seedCatalog() {
  for (const permission of PERMISSION_CATALOG) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      update: { nameAr: permission.nameAr },
      create: { code: permission.code, nameAr: permission.nameAr },
    });
  }

  // Permissions removed from the catalog (media review, when uploads were dropped) must not linger.
  await prisma.permission.deleteMany({
    where: { code: { notIn: PERMISSION_CATALOG.map((p) => p.code) } },
  });

  for (const role of ROLE_CATALOG) {
    const row = await prisma.role.upsert({
      where: { code: role.code },
      update: { nameAr: role.nameAr, scope: role.scope as RoleScope },
      create: { code: role.code, nameAr: role.nameAr, scope: role.scope as RoleScope, isSystem: true },
    });
    const permissions = await prisma.permission.findMany({ where: { code: { in: role.permissions as string[] } } });
    await prisma.rolePermission.deleteMany({ where: { roleId: row.id } });
    if (permissions.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissions.map((p) => ({ roleId: row.id, permissionId: p.id })),
        skipDuplicates: true,
      });
    }
  }

  const plans = [
    { code: 'monthly', nameAr: 'شهري', durationMonths: 1, priceEgp: '299.00', isLaunchOffer: true, launchPriceEgp: '199.00' },
    { code: 'half_year', nameAr: '6 شهور', durationMonths: 6, priceEgp: '1499.00', isLaunchOffer: true, launchPriceEgp: '999.00' },
    { code: 'yearly', nameAr: 'سنوي', durationMonths: 12, priceEgp: '2699.00', isLaunchOffer: true, launchPriceEgp: '1799.00' },
  ];
  // Prices are data, not code: an existing plan row is never overwritten here, so
  // a price changed through the platform API survives every reseed.
  for (const plan of plans) {
    const existing = await prisma.subscriptionPlan.findUnique({ where: { code: plan.code } });
    if (!existing) await prisma.subscriptionPlan.create({ data: plan });
  }

  const categories = [
    { code: 'barber', nameAr: 'حلاق رجالي', sortOrder: 1 },
    { code: 'women_salon', nameAr: 'كوافير حريمي', sortOrder: 2 },
    { code: 'makeup', nameAr: 'ميكب أرتيست', sortOrder: 3 },
    { code: 'care', nameAr: 'العناية والتجميل', sortOrder: 4 },
  ];
  for (const category of categories) {
    await prisma.category.upsert({
      where: { code: category.code },
      update: { nameAr: category.nameAr, sortOrder: category.sortOrder },
      create: category,
    });
  }
}

async function upsertUser(phone: string, fullName: string, email: string) {
  return prisma.user.upsert({
    where: { phone },
    update: { fullName, email },
    create: { phone, fullName: `${FIXTURE_TAG} ${fullName}`, email, phoneVerifiedAt: new Date() },
  });
}

async function grantRole(userId: string, roleCode: string, businessId?: string, branchId?: string) {
  const role = await prisma.role.findUnique({ where: { code: roleCode } });
  if (!role) throw new Error(`missing role ${roleCode}`);
  const existing = await prisma.userRole.findFirst({
    where: { userId, roleId: role.id, businessId: businessId ?? null, branchId: branchId ?? null },
  });
  if (existing) return existing;
  return prisma.userRole.create({
    data: { userId, roleId: role.id, businessId: businessId ?? null, branchId: branchId ?? null, grantedBy: userId },
  });
}

async function upsertBusiness(nameAr: string, phone: string, ownerUserId: string) {
  const existing = await prisma.business.findFirst({ where: { nameAr } });
  if (existing) return existing;
  return prisma.business.create({
    data: { nameAr, phone, ownerUserId, status: 'approved', submittedAt: new Date(), reviewedAt: new Date() },
  });
}

async function upsertBranch(input: {
  businessId: string;
  nameAr: string;
  phone: string;
  city: string;
  area: string;
  addressLine: string;
  lat: number;
  lng: number;
}) {
  const existing = await prisma.branch.findFirst({ where: { businessId: input.businessId, nameAr: input.nameAr } });
  if (existing) return existing;
  return prisma.branch.create({
    data: { ...input, governorate: 'الدقهلية', status: 'active', acceptingBookings: true },
  });
}

async function upsertService(
  branchId: string,
  businessId: string,
  categoryId: string,
  nameAr: string,
  price: string,
  minutes: number,
  iconCode?: string,
) {
  const existing = await prisma.service.findFirst({ where: { branchId, nameAr } });
  if (existing) {
    if (iconCode && existing.iconCode !== iconCode) {
      return prisma.service.update({ where: { id: existing.id }, data: { iconCode } });
    }
    return existing;
  }
  return prisma.service.create({
    data: { businessId, branchId, categoryId, nameAr, priceEgp: price, durationMinutes: minutes, depositType: 'none', iconCode: iconCode ?? null },
  });
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed fixtures with NODE_ENV=production');
  }
  // A second lock, for the case someone runs this by hand against a database
  // that has already gone live: any account that is not a fixture means real
  // people are in here, and fixtures must not be written next to them.
  const realAccounts = await prisma.user.count({ where: { email: { not: { endsWith: '@fixture.invalid' } } } });
  if (realAccounts > 0) {
    throw new Error(`Refusing to seed: ${realAccounts} account(s) in this database are not fixtures`);
  }
  await seedCatalog();

  const admin = await upsertUser('+201000000001', 'مسؤول المنصة', 'admin@fixture.invalid');
  const customer = await upsertUser('+201000000002', 'عميل تجريبي', 'customer@fixture.invalid');
  const ownerA = await upsertUser('+201000000003', 'صاحب نشاط أ', 'owner.a@fixture.invalid');
  const ownerB = await upsertUser('+201000000004', 'صاحب نشاط ب', 'owner.b@fixture.invalid');
  const managerA1 = await upsertUser('+201000000005', 'مدير فرع أ١', 'manager.a1@fixture.invalid');
  const managerB1 = await upsertUser('+201000000006', 'مدير فرع ب١', 'manager.b1@fixture.invalid');
  const employeeA1 = await upsertUser('+201000000007', 'موظف فرع أ١', 'employee.a1@fixture.invalid');

  await grantRole(admin.id, 'platform_admin');
  await grantRole(customer.id, 'customer');

  const businessA = await upsertBusiness(`${FIXTURE_TAG} صالون النخيل`, '+205000000010', ownerA.id);
  const businessB = await upsertBusiness(`${FIXTURE_TAG} مركز الياسمين`, '+205000000020', ownerB.id);
  await grantRole(ownerA.id, 'business_owner', businessA.id);
  await grantRole(ownerB.id, 'business_owner', businessB.id);

  const branchA1 = await upsertBranch({
    businessId: businessA.id,
    nameAr: `${FIXTURE_TAG} فرع الميدان`,
    phone: '+205000000011',
    city: 'بلقاس',
    area: 'الميدان',
    addressLine: 'شارع الميدان، بلقاس',
    lat: 31.3562,
    lng: 31.3794,
  });
  const branchA2 = await upsertBranch({
    businessId: businessA.id,
    nameAr: `${FIXTURE_TAG} فرع السوق`,
    phone: '+205000000012',
    city: 'بلقاس',
    area: 'السوق',
    addressLine: 'شارع السوق، بلقاس',
    lat: 31.3581,
    lng: 31.3822,
  });
  const branchB1 = await upsertBranch({
    businessId: businessB.id,
    nameAr: `${FIXTURE_TAG} فرع المحطة`,
    phone: '+205000000021',
    city: 'بلقاس',
    area: 'المحطة',
    addressLine: 'شارع المحطة، بلقاس',
    lat: 31.3611,
    lng: 31.3701,
  });

  await grantRole(managerA1.id, 'branch_manager', businessA.id, branchA1.id);
  await grantRole(managerB1.id, 'branch_manager', businessB.id, branchB1.id);
  await grantRole(employeeA1.id, 'employee', businessA.id, branchA1.id);

  const cat = async (code: string) => prisma.category.findUnique({ where: { code } });
  const barber = await cat('barber');
  const salon = await cat('women_salon');
  const makeup = await cat('makeup');
  const care = await cat('care');

  // The 26 services the identity ships icons for. Each row carries the iconCode
  // that the app maps to an SVG in assets/vectors/services26/.
  type Svc = [string, string, string, number, string]; // nameAr, price, minutes, iconCode
  const barberServices: Svc[] = [
    ['حلاقة شعر', '80.00', 30, 'haircut'],
    ['حلاقة ذقن', '50.00', 20, 'beard'],
    ['حلاقة بالموس', '60.00', 20, 'shave'],
    ['تدريج', '90.00', 35, 'fade'],
    ['حلاقة أطفال', '60.00', 25, 'kids_cut'],
    ['مساج رأس', '70.00', 20, 'head_massage'],
    ['غسيل شعر', '40.00', 15, 'hair_wash'],
    ['شنب', '30.00', 10, 'mustache'],
  ];
  const salonServices: Svc[] = [
    ['سشوار', '120.00', 40, 'blowdry'],
    ['قص حريمي', '150.00', 45, 'cut_women'],
    ['صبغة', '400.00', 90, 'color'],
    ['هاي لايت', '600.00', 120, 'highlights'],
    ['كيراتين', '1200.00', 150, 'keratin'],
    ['برمانت', '700.00', 120, 'perm'],
    ['تسريحة عرايس', '1500.00', 120, 'bridal_style'],
    ['حمام كريم', '250.00', 45, 'hair_treatment'],
  ];
  const makeupServices: Svc[] = [
    ['ميكب نهاري', '500.00', 60, 'makeup_day'],
    ['ميكب عرايس', '2000.00', 120, 'bridal_makeup'],
    ['رموش', '200.00', 45, 'lashes'],
    ['حواجب', '80.00', 20, 'brows'],
    ['منيكير', '150.00', 45, 'nails'],
  ];
  const careServices: Svc[] = [
    ['تنظيف بشرة', '250.00', 45, 'skin_cleansing'],
    ['ترطيب', '180.00', 30, 'moisturize'],
    ['شمع', '200.00', 40, 'wax'],
    ['مساج', '300.00', 60, 'massage'],
    ['ليزر', '800.00', 45, 'laser'],
  ];

  if (barber) {
    for (const [nameAr, price, minutes, icon] of barberServices) {
      await upsertService(branchA1.id, businessA.id, barber.id, nameAr, price, minutes, icon);
    }
    await upsertService(branchA2.id, businessA.id, barber.id, 'حلاقة شعر', '80.00', 30, 'haircut');
  }
  if (salon) {
    for (const [nameAr, price, minutes, icon] of salonServices) {
      await upsertService(branchA1.id, businessA.id, salon.id, nameAr, price, minutes, icon);
    }
  }
  if (makeup) {
    for (const [nameAr, price, minutes, icon] of makeupServices) {
      await upsertService(branchA1.id, businessA.id, makeup.id, nameAr, price, minutes, icon);
    }
  }
  if (care) {
    for (const [nameAr, price, minutes, icon] of careServices) {
      await upsertService(branchB1.id, businessB.id, care.id, nameAr, price, minutes, icon);
    }
  }

  const linkCategory = async (branchId: string, categoryId: string) => {
    await prisma.branchCategory.upsert({
      where: { branchId_categoryId: { branchId, categoryId } },
      update: {},
      create: { branchId, categoryId },
    });
  };
  for (const c of [barber, salon, makeup]) {
    if (c) await linkCategory(branchA1.id, c.id);
  }
  if (barber) {
    await linkCategory(branchA2.id, barber.id);
  }
  if (care) {
    await linkCategory(branchB1.id, care.id);
  }

  for (const branch of [branchA1, branchA2, branchB1]) {
    const has = await prisma.branchWorkingHours.count({ where: { branchId: branch.id } });
    if (has === 0) {
      await prisma.branchWorkingHours.createMany({
        data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          branchId: branch.id,
          weekday,
          opensAt: weekday === 5 ? '14:00' : '10:00',
          closesAt: weekday === 5 ? '22:00' : '23:00',
          isClosed: false,
        })),
      });
    }
  }

  const employee =
    (await prisma.employee.findFirst({ where: { branchId: branchA1.id, userId: employeeA1.id } })) ??
    (await prisma.employee.create({
      data: { businessId: businessA.id, branchId: branchA1.id, userId: employeeA1.id, titleAr: 'حلاق', acceptsBookings: true },
    }));

  // Without this link the branch has no bookable employee for any service and
  // availability returns no slots, which reads as a broken booking screen.
  const branchServices = await prisma.service.findMany({ where: { branchId: branchA1.id }, select: { id: true } });
  for (const service of branchServices) {
    await prisma.employeeService.upsert({
      where: { employeeId_serviceId: { employeeId: employee.id, serviceId: service.id } },
      update: {},
      create: { employeeId: employee.id, serviceId: service.id },
    });
  }

  // Deposit fixtures. Without a service that asks for a deposit and a branch that
  // publishes where to send it, the deposit screens have nothing to show and the
  // flow cannot be exercised at all. Every value here is fake and labelled.
  const depositServices: { branchId: string; nameAr: string; type: 'fixed' | 'percent'; value: string }[] = [
    { branchId: branchA1.id, nameAr: 'ميكب عرايس', type: 'percent', value: '25' },
    { branchId: branchA1.id, nameAr: 'تسريحة عرايس', type: 'fixed', value: '200' },
    { branchId: branchA2.id, nameAr: 'حلاقة شعر', type: 'fixed', value: '20' },
    { branchId: branchB1.id, nameAr: 'ليزر', type: 'fixed', value: '100' },
  ];
  for (const service of depositServices) {
    await prisma.service.updateMany({
      where: { branchId: service.branchId, nameAr: service.nameAr },
      data: { depositType: service.type, depositValue: service.value },
    });
  }

  const paymentDetails: { branchId: string; channel: 'vodafone_cash' | 'instapay' | 'bank_transfer' | 'other'; label: string; accountValue: string; holderName: string; sortOrder: number }[] = [];
  for (const [index, branch] of [branchA1, branchA2, branchB1].entries()) {
    paymentDetails.push(
      { branchId: branch.id, channel: 'vodafone_cash', label: `${FIXTURE_TAG} محفظة فودافون كاش`, accountValue: `0100000000${index + 1}`, holderName: `${FIXTURE_TAG} حساب تجريبي`, sortOrder: 1 },
      { branchId: branch.id, channel: 'instapay', label: `${FIXTURE_TAG} إنستاباي`, accountValue: `fixture.branch${index + 1}@fixture.invalid`, holderName: `${FIXTURE_TAG} حساب تجريبي`, sortOrder: 2 },
    );
  }
  for (const detail of paymentDetails) {
    const existing = await prisma.branchPaymentDetail.findFirst({ where: { branchId: detail.branchId, channel: detail.channel } });
    if (existing) {
      await prisma.branchPaymentDetail.update({ where: { id: existing.id }, data: { ...detail, isActive: true } });
    } else {
      await prisma.branchPaymentDetail.create({ data: { ...detail, isActive: true } });
    }
  }

  // Each fixture business runs on a 14-day trial of the monthly plan, so the
  // subscription screen has something real to show.
  const monthlyPlan = await prisma.subscriptionPlan.findUnique({ where: { code: 'monthly' } });
  if (monthlyPlan) {
    for (const business of [businessA, businessB]) {
      const running = await prisma.businessSubscription.findFirst({ where: { businessId: business.id } });
      if (!running) {
        await prisma.businessSubscription.create({
          data: {
            businessId: business.id,
            planId: monthlyPlan.id,
            status: 'trialing',
            trialEndsAt: new Date(Date.now() + 14 * 86_400_000),
            priceLockedEgp: monthlyPlan.priceEgp,
          },
        });
      }
    }
  }


  // Staff on every demo branch: without an employee linked to a service the
  // availability call returns no slots and the branch looks broken. فرع الميدان
  // gets a second employee on one service so the staff picker appears there.
  const staffFixtures: {
    phone: string;
    fullName: string;
    email: string;
    businessId: string;
    branchId: string;
    titleAr: string;
    onlyServiceAr?: string;
  }[] = [
    { phone: '+201000000008', fullName: 'موظف فرع أ٢', email: 'employee.a2@fixture.invalid', businessId: businessA.id, branchId: branchA2.id, titleAr: 'حلاق' },
    { phone: '+201000000009', fullName: 'موظفة فرع ب١', email: 'employee.b1@fixture.invalid', businessId: businessB.id, branchId: branchB1.id, titleAr: 'أخصائية تجميل' },
    { phone: '+201000000010', fullName: 'موظفة فرع أ١', email: 'employee.a1b@fixture.invalid', businessId: businessA.id, branchId: branchA1.id, titleAr: 'ميكب أرتست', onlyServiceAr: 'ميكب عرايس' },
  ];
  for (const staff of staffFixtures) {
    const user = await upsertUser(staff.phone, staff.fullName, staff.email);
    await grantRole(user.id, 'employee', staff.businessId, staff.branchId);
    const employee =
      (await prisma.employee.findFirst({ where: { branchId: staff.branchId, userId: user.id } })) ??
      (await prisma.employee.create({
        data: {
          businessId: staff.businessId,
          branchId: staff.branchId,
          userId: user.id,
          titleAr: staff.titleAr,
          acceptsBookings: true,
        },
      }));
    const services = await prisma.service.findMany({
      where: { branchId: staff.branchId, isActive: true, ...(staff.onlyServiceAr ? { nameAr: staff.onlyServiceAr } : {}) },
      select: { id: true },
    });
    for (const service of services) {
      await prisma.employeeService.upsert({
        where: { employeeId_serviceId: { employeeId: employee.id, serviceId: service.id } },
        update: {},
        create: { employeeId: employee.id, serviceId: service.id },
      });
    }
  }

  // Real review rows, each on its own completed booking, so the aggregate is
  // computed from the rows instead of being typed in. Reviewers are fixture
  // accounts (@fixture.invalid), which is what marks them as demo data.
  const reviewFixtures: { branchId: string; businessId: string; ratings: number[]; comments: string[] }[] = [
    {
      branchId: branchA1.id,
      businessId: businessA.id,
      ratings: [5, 5, 4, 5, 4, 5, 4, 4],
      comments: [
        'شغل نظيف جدًا والمواعيد مظبوطة.',
        'أحسن حلاق جربته في بلقاس.',
        'الاستقبال محترم والسعر مناسب.',
        'قص الشعر طلع زي ما طلبت بالظبط.',
        'المكان نضيف بس الانتظار كان شوية.',
        'تجربة حلوة وهكررها.',
        'الموظف فاهم شغله كويس.',
        'الخدمة كويسة والميعاد كان في وقته.',
      ],
    },
    {
      branchId: branchA2.id,
      businessId: businessA.id,
      ratings: [5, 4, 4, 5, 3],
      comments: ['سريعين ومحترمين.', 'الشغل حلو والسعر معقول.', 'المكان صغير بس الخدمة كويسة.', 'تجربة مريحة.', 'الانتظار كان طويل شوية.'],
    },
    {
      branchId: branchB1.id,
      businessId: businessB.id,
      ratings: [5, 5, 5, 4, 5, 4],
      comments: ['جلسة الليزر كانت مريحة جدًا.', 'الأخصائية محترمة ومبتسرة.', 'النتيجة ظهرت بعد أول جلسة.', 'المكان هادي ونضيف.', 'حجزت تاني وأكيد هرجع.', 'السعر مناسب للخدمة.'],
    },
  ];
  for (const group of reviewFixtures) {
    const service = await prisma.service.findFirst({
      where: { branchId: group.branchId, isActive: true },
      orderBy: { nameAr: 'asc' },
      select: { id: true, priceEgp: true },
    });
    const employee = await prisma.employee.findFirst({ where: { branchId: group.branchId }, select: { id: true } });
    if (!service) continue;
    for (let i = 0; i < group.ratings.length; i += 1) {
      const key = `fixture-review-${group.branchId}-${i}`;
      const existing = await prisma.booking.findFirst({ where: { idempotencyKey: key } });
      if (existing) continue;
      const when = new Date(Date.now() - (i + 3) * 86_400_000);
      const booking = await prisma.booking.create({
        data: {
          businessId: group.businessId,
          branchId: group.branchId,
          customerUserId: customer.id,
          serviceId: service.id,
          employeeId: employee?.id ?? null,
          type: 'appointment',
          status: 'completed',
          scheduledAt: when,
          confirmedAt: when,
          priceSnapshot: service.priceEgp,
          idempotencyKey: key,
        },
      });
      await prisma.review.create({
        data: {
          businessId: group.businessId,
          branchId: group.branchId,
          bookingId: booking.id,
          customerUserId: customer.id,
          rating: group.ratings[i],
          comment: group.comments[i],
          status: 'published',
          createdAt: when,
        },
      });
    }
  }

  // The branch aggregate is derived from the published review rows, exactly the
  // way the reviews service recalculates it on every write.
  const ratingSummary: { branchId: string; nameAr: string; average: string | null; count: number }[] = [];
  for (const branch of [branchA1, branchA2, branchB1]) {
    const agg = await prisma.review.aggregate({
      where: { branchId: branch.id, status: 'published' },
      _avg: { rating: true },
      _count: { _all: true },
    });
    const average = agg._avg.rating === null ? null : agg._avg.rating.toFixed(2);
    await prisma.branch.update({
      where: { id: branch.id },
      data: { ratingAverage: average, ratingCount: agg._count._all },
    });
    ratingSummary.push({ branchId: branch.id, nameAr: branch.nameAr, average, count: agg._count._all });
  }
  // eslint-disable-next-line no-console
  console.log('Ratings recomputed from review rows:', ratingSummary);

  // Offers so the app's offers section has content, labelled demo data.
  const offerFixtures: {
    branchId: string;
    businessId: string;
    titleAr: string;
    descriptionAr: string;
    type: 'percent' | 'fixed';
    value: string;
    days: number;
  }[] = [
    {
      branchId: branchA1.id,
      businessId: businessA.id,
      titleAr: `${FIXTURE_TAG} خصم 20% على قص الشعر`,
      descriptionAr: 'عرض تجريبي على قص الشعر أيام الأحد والثلاثاء.',
      type: 'percent',
      value: '20',
      days: 14,
    },
    {
      branchId: branchA1.id,
      businessId: businessA.id,
      titleAr: `${FIXTURE_TAG} ميكب عرايس بسعر مخفض`,
      descriptionAr: 'عرض تجريبي: خصم 150 جنيه على ميكب العرايس.',
      type: 'fixed',
      value: '150',
      days: 21,
    },
    {
      branchId: branchB1.id,
      businessId: businessB.id,
      titleAr: `${FIXTURE_TAG} جلسة ليزر بخصم 25%`,
      descriptionAr: 'عرض تجريبي على جلسات الليزر حتى نهاية الشهر.',
      type: 'percent',
      value: '25',
      days: 30,
    },
  ];
  for (const offer of offerFixtures) {
    const existing = await prisma.offer.findFirst({ where: { branchId: offer.branchId, titleAr: offer.titleAr } });
    const now = new Date();
    const data = {
      businessId: offer.businessId,
      branchId: offer.branchId,
      titleAr: offer.titleAr,
      descriptionAr: offer.descriptionAr,
      discountType: offer.type,
      discountValue: offer.value,
      startsAt: new Date(now.getTime() - 86_400_000),
      endsAt: new Date(now.getTime() + offer.days * 86_400_000),
      isActive: true,
    };
    if (existing) {
      await prisma.offer.update({ where: { id: existing.id }, data });
    } else {
      await prisma.offer.create({ data });
    }
  }

  const counts = {
    users: await prisma.user.count(),
    businesses: await prisma.business.count(),
    branches: await prisma.branch.count(),
    services: await prisma.service.count(),
    roles: await prisma.role.count(),
    permissions: await prisma.permission.count(),
    plans: await prisma.subscriptionPlan.count(),
  };
  // eslint-disable-next-line no-console
  console.log('Fixture seed complete:', counts);
}

main()
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
