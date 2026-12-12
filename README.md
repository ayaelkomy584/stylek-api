# ستايلك | STYLEK

منصة اكتشاف وحجز لمحلات العناية الشخصية والجمال. هذا المستودع يحتوي المرحلة الأولى: الأساس التقني الكامل.

## المحتويات

| المسار | الوصف |
| --- | --- |
| `apps/api` | خادم NestJS مع PostgreSQL وPrisma، والصلاحيات وسجل التدقيق وتوثيق OpenAPI |
| `apps/admin-web` | لوحة إدارة المنصة (React + Vite)، عربية RTL |
| `apps/mobile` | تطبيق Flutter، عربي RTL من أول شاشة |
| `infra/dev-pg` | قاعدة بيانات محلية بديلة عند غياب Docker |
| `docs` | دليل التشغيل، قرارات مفتوحة، ووثيقة المرحلة الأولى |

## تشغيل سريع

```bash
npm install
# قاعدة البيانات: إما Docker
docker compose -f infra/docker-compose.yml up -d
# أو بدون Docker
cd infra/dev-pg && npm install && node start.mjs
```

```bash
cd apps/api
cp .env.example .env      # ثم عدّل DATABASE_URL وJWT_SECRET
npx prisma migrate deploy
npm run db:seed           # بيانات تجريبية فقط، ترفض العمل في الإنتاج
npm run start:dev         # http://localhost:3000/api  والتوثيق على /docs
```

```bash
npm --workspace apps/admin-web run dev     # http://localhost:5173
cd apps/mobile && flutter pub get && flutter run
```

## الحسابات التجريبية

كلها بعلامة `[بيانات تجريبية]` وبريد ينتهي بـ`@fixture.invalid`:

| الهاتف | الدور |
| --- | --- |
| +201000000001 | مسؤول المنصة |
| +201000000002 | عميل |
| +201000000003 | صاحب نشاط (النخيل) |
| +201000000005 | مدير فرع الميدان |
| +201000000006 | مدير فرع المحطة (نشاط آخر) |
| +201000000007 | موظف فرع الميدان |

رمز الدخول يظهر في سجل الخادم وفي استجابة `POST /api/auth/otp/request` في بيئة التطوير فقط (`devCode`)، لأن قناة الإرسال الافتراضية هي `console`. لا يوجد أي مزود رسائل مدفوع مربوط.

## المرحلة الثانية

- تسجيل حساب جديد برقم الهاتف ورمز التحقق: `POST /api/auth/register/request` ثم `POST /api/auth/register/verify`.
- تعديل الملف الشخصي: `PATCH /api/users/me`، وتغيير رقم الهاتف: `POST /api/users/me/phone/request` ثم `/verify` (يجدد الجلسات كلها).
- مراجعة الأنشطة: `POST /api/platform/businesses/:id/review` بحالات approved وrejected وneeds_info.
- الموظفون والصلاحيات: `GET/POST /api/businesses/:id/staff` و`DELETE /api/businesses/:id/staff/:grantId`، مع منع تصعيد الصلاحيات وحدود الفروع.
- إجازات الفروع: `GET/POST /api/branches/:id/holidays` و`DELETE /api/branches/:id/holidays/:holidayId`.

## المرحلة الثالثة

- تصفح عام بلا تسجيل: `GET /api/public/home` و`GET /api/public/categories` و`GET /api/public/branches` (بحث، تصنيف، مدينة، مسافة، ترتيب) و`GET /api/public/branches/:id`.
- لا يظهر إلا نشاط معتمد وفرع نشط، والشرط في الاستعلام نفسه.
- المفضلة: `GET /api/favorites` و`POST /api/favorites/:branchId` و`DELETE /api/favorites/:branchId`.
- لوحة الإدارة: تبويب «معاينة العميل» يعرض نفس نتائج العميل من نفس المسارات العامة.

## المرحلة الرابعة

- الأوقات المتاحة: `GET /api/public/branches/:id/availability?serviceId&date`.
- حجز موعد: `POST /api/bookings/appointments` بمفتاح تكرار اختياري، وحجز دور: `POST /api/bookings/queue`.
- قرارات المحل: `POST /api/bookings/:id/confirm|reject|approaching|start|complete|no-show|assign`.
- إلغاء العميل: `POST /api/bookings/:id/cancel`، وحجوزاته: `GET /api/bookings/mine`.
- قائمة الانتظار: `GET /api/branches/:id/queue` و`POST .../queue/next` و`POST .../queue/walk-in`.
- حجوزات الفرع: `GET /api/branches/:id/bookings`.

## الاختبارات

```bash
cd apps/api && npm run test:e2e
```

تعمل على قاعدة `stylek_test` حقيقية، وتغطي العزل بين الفروع والصلاحيات وسجل التدقيق ورمز الدخول وتوثيق OpenAPI.
