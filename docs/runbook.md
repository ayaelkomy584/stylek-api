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

## بناء APK على جهاز التطوير (بدون أي حساب أو تكلفة)

الأدوات المستخدمة في التجربة (كلها تنزيل مباشر، بدون حساب ولا دفع):
- Flutter 3.50.3 stable / Dart 3.14.3 في `/downloads/toolchain/flutter`.
- JDK 17 (Temurin 17.0.21.1) في `/downloads/toolchain/jdk17`.
- Android SDK في `/downloads/toolchain/android-sdk`: platform-tools، platforms;android-35/36، build-tools;35.0.0/36.0.0، cmake;3.22.1، ndk.

الأوامر:
```
export PATH=/downloads/toolchain/flutter/bin:/downloads/toolchain/jdk17/bin:/downloads/toolchain/android-sdk/platform-tools:/downloads/toolchain/android-sdk/cmake/3.22.1/bin:$PATH
export JAVA_HOME=/downloads/toolchain/jdk17
export ANDROID_HOME=/downloads/toolchain/android-sdk
cd apps/mobile
flutter pub get
flutter analyze
flutter build apk --debug --target-platform android-arm64
```

ملاحظات مهمة:
- الجهاز ذاكرته 2 جيجا فقط. Gradle بيفشل بخطأ "daemon disappeared" لأنه بيتقتل من نظام التشغيل، والحل في `android/gradle.properties`: `-Xmx640m` و`kotlin.compiler.execution.strategy=in-process` و`org.gradle.parallel=false`.
- لازم `cmake;3.22.1` من Android SDK، وإلا `:jni` بيفشل بـ Could not find Ninja.
- الناتج: `build/app/outputs/flutter-apk/app-debug.apk`، ARM64، توقيع debug، حجمه 85 ميجا.
- مفيش جهاز ولا محاكي هنا، فالملف اتبنى بس **ما اتركبش ولا اشتغل** على تليفون.

### ملاحظة ذاكرة مهمة عند بناء APK

الجهاز ذاكرته 2 جيجا. لو سيرفر التطوير أو قاعدة البيانات أو vite شغالين في نفس الوقت، خطوة `kernel_snapshot_program` بتفشل برسالة مبهمة `Target kernel_snapshot_program failed: Exception` من غير أي خطأ في الكود. الحل: وقّف السيرفرات الأول (`node dist/main.js`, `npx vite`, `dev-pg/start.mjs`) وبعدها ابني. لو الرسالة دي ظهرت تاني، فهي ذاكرة مش كود.

### بناء نسخة مربوطة بعنوان API مؤقت

```
flutter build apk --release --target-platform android-arm64 \
  --dart-define=STYLEK_API_BASE=https://<host>/api
```
- الرابط لازم ينتهي بـ `/api`، والتطبيق بيشيل اللاحقة دي عشان يكوّن روابط الصور (`absoluteMediaUrl` في `api_client.dart`).
- للتأكد إن الرابط اتحقن فعلاً: `unzip -p app-release.apk lib/arm64-v8a/libapp.so | strings | grep <host>`.
- **`--split-per-abi` بيفشل على الجهاز ده** (الذاكرة 2 جيجا): عملية `dart:frontend_s` بتتقتل بـ OOM. البناء لمعالج واحد `--target-platform android-arm64` بينجح، ومعاه `org.gradle.jvmargs=-Xmx512m` في `android/gradle.properties`.
