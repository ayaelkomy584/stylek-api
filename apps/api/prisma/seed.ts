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
  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: { nameAr: plan.nameAr, durationMonths: plan.durationMonths, priceEgp: plan.priceEgp, launchPriceEgp: plan.launchPriceEgp },
      create: plan,
    });
  }

  const categories = [
    { code: 'barber', nameAr: 'الحلاقة الرجالي', sortOrder: 1 },
    { code: 'women_salon', nameAr: 'الكوافير الحريمي', sortOrder: 2 },
    { code: 'makeup', nameAr: 'الميكب أرتيست', sortOrder: 3 },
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

async function upsertService(branchId: string, businessId: string, categoryId: string, nameAr: string, price: string, minutes: number) {
  const existing = await prisma.service.findFirst({ where: { branchId, nameAr } });
  if (existing) return existing;
  return prisma.service.create({
    data: { businessId, branchId, categoryId, nameAr, priceEgp: price, durationMinutes: minutes, depositType: 'none' },
  });
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed fixtures with NODE_ENV=production');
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

  const barber = await prisma.category.findUnique({ where: { code: 'barber' } });
  const care = await prisma.category.findUnique({ where: { code: 'care' } });
  if (barber) {
    await upsertService(branchA1.id, businessA.id, barber.id, 'حلاقة شعر', '80.00', 30);
    await upsertService(branchA1.id, businessA.id, barber.id, 'حلاقة ذقن', '50.00', 20);
    await upsertService(branchA2.id, businessA.id, barber.id, 'حلاقة شعر', '80.00', 30);
  }
  if (care) {
    await upsertService(branchB1.id, businessB.id, care.id, 'تنظيف بشرة', '250.00', 45);
  }

  const linkCategory = async (branchId: string, categoryId: string) => {
    await prisma.branchCategory.upsert({
      where: { branchId_categoryId: { branchId, categoryId } },
      update: {},
      create: { branchId, categoryId },
    });
  };
  if (barber) {
    await linkCategory(branchA1.id, barber.id);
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

  const employee = await prisma.employee.findFirst({ where: { branchId: branchA1.id, userId: employeeA1.id } });
  if (!employee) {
    await prisma.employee.create({
      data: { businessId: businessA.id, branchId: branchA1.id, userId: employeeA1.id, titleAr: 'حلاق', acceptsBookings: true },
    });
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
