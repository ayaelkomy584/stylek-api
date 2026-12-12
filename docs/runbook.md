# دليل التشغيل

## المتطلبات
Node.js 20 أو أحدث، PostgreSQL 14 أو أحدث، npm. لتطبيق الموبايل: Flutter 3.22 أو أحدث.

## 1. قاعدة البيانات
- مع Docker: `docker compose -f infra/docker-compose.yml up -d`
- بدون Docker: `cd infra/dev-pg && npm install && node start.mjs` (يستمع على المنفذ 5433)

## 2. الخادم
```bash
cd apps/api
cp .env.example .env
# DATABASE_URL و JWT_SECRET مطلوبان. JWT_SECRET لا يقل عن 32 حرفاً في الإنتاج.
npx prisma migrate deploy
npm run db:seed
npm run start:dev
```
- الصحة: `GET /api/health`
- التوثيق: `GET /docs` و`GET /docs-json`

## 3. لوحة الإدارة
```bash
npm --workspace apps/admin-web run dev
```
تفتح على `http://localhost:5173`. الدخول برقم الهاتف ورمز التحقق. في التطوير يظهر الرمز في الشاشة.

## 4. تطبيق الموبايل
```bash
cd apps/mobile
flutter pub get
flutter run --dart-define=STYLEK_API_BASE=http://10.0.2.2:3000/api
```
`10.0.2.2` هو عنوان الجهاز المضيف من محاكي أندرويد. على iOS استخدم `http://localhost:3000/api`.

## 5. الاختبارات
```bash
cd apps/api && npm run test:e2e
```
تتطلب قاعدة بيانات على `TEST_DATABASE_URL` أو الافتراضي `postgresql://stylek:stylek@127.0.0.1:5433/stylek_test`.

## 6. النشر (لاحقاً)
- بناء الخادم: `npm --workspace apps/api run build` ثم `node apps/api/dist/main.js`.
- المتغيرات المطلوبة في الإنتاج: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `OTP_CHANNEL`.
- `ALLOW_DEV_AUTH` يجب أن يبقى `false` في الإنتاج، والخادم يرفض `dev-token` هناك.
- نسخة احتياطية يومية: `pg_dump` إلى تخزين خارجي، مع اختبار استعادة شهري.

## 7. قناة إرسال رمز الدخول
`OTP_CHANNEL` يقبل قائمة مرتبة مثل `email,console`:
- `console`: يكتب الرمز في السجل ويعيده في الاستجابة، للتطوير فقط.
- `email`: يستخدم إعدادات SMTP المجانية التي تضعها في `.env`.
- `sms`: غير مهيأة بقصد، ومكانها جاهز لمزود محلي بعد اعتماد عرض السعر.
