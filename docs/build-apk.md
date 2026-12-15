# بناء نسخة أندرويد (APK) للتجربة

الهدف: من أي تعديل في الكود إلى APK جديد في دقيقتين تقريبًا.

## الأمر الواحد

```bash
cd apps/mobile
export PATH=/downloads/toolchain/flutter/bin:/downloads/toolchain/jdk17/bin:$PATH
export JAVA_HOME=/downloads/toolchain/jdk17
export ANDROID_HOME=/downloads/toolchain/android-sdk
export ANDROID_SDK_ROOT=$ANDROID_HOME
flutter build apk --release --target-platform android-arm64 \
  --dart-define=STYLEK_API_BASE=https://stylek-api.onrender.com/api
```

الناتج: `build/app/outputs/flutter-apk/app-release.apk` (حوالي 19.3 ميجا).

أو من جذر المستودع: `scripts/build-apk.sh` بنفس المتغيرات.

## الأدوات المستخدمة

| الأداة | الإصدار | المسار |
| --- | --- | --- |
| Flutter | 3.50.3 (stable, revision 493b58a7f9) | /downloads/toolchain/flutter |
| Dart | 3.14.3 | مع Flutter |
| JDK | 17.0.21.1 | /downloads/toolchain/jdk17 (مش الـ 11 الافتراضي في النظام) |
| Android SDK | 36.0.0 (build-tools 36.0.0) | /downloads/toolchain/android-sdk |
| Gradle | 9.5.0 | ييجي مع المشروع (gradle-wrapper) |

`android/local.properties` فيه مسارات flutter.sdk وsdk.dir، فمش محتاج تعديل.

## المتغيرات المخبوزة داخل البناء

| المتغير | القيمة | الأثر |
| --- | --- | --- |
| `STYLEK_API_BASE` | `https://stylek-api.onrender.com/api` | عنوان الـ API. لو مش موجود، الافتراضي في الكود `http://10.0.2.2:3000/api` (محاكي محلي) |
| `JAVA_HOME` | `/downloads/toolchain/jdk17` | إجباري: Flutter بيرفض JDK 11 |
| `ANDROID_HOME` / `ANDROID_SDK_ROOT` | `/downloads/toolchain/android-sdk` | للـ Gradle |
| `PATH` | flutter/bin وjdk17/bin قبل الباقي | عشان `flutter` و`java` الصح |

مفيش أي مفتاح أو سر داخل التطبيق، ولا أي dart-define تاني غير عنوان الـ API.

## التوقيع

- ملف المفتاح: `apps/mobile/android/stylek-release.jks` (مش في git، متجاهَل في .gitignore).
- الاسم المستعار: `stylek`. كلمات السر في `apps/mobile/android/key.properties` (متجاهَل في git كمان).
- الشهادة: CN=STYLEK, O=STYLEK, L=Bilqas, ST=Dakahlia, C=EG، بصمة SHA-256 تبدأ `9a3b3c71`.
- لو الملفين مش موجودين، Gradle بيوقّع بمفتاح debug بدل مفتاح الإصدار، فلازم النسخ الاحتياطي بتاعهم يتحفظ: بدونهم مش ممكن تعمل تحديث لنفس التطبيق على تليفون مستخدم.

## نسخة احتياطية من مفتاح التوقيع

المفتاح محفوظ في الـ vault باسم `stylek-android-release-keystore` (kind: login). الحقل username فيه الاسم المستعار `stylek`، والحقل password فيه نص JSON بالمفاتيح:

`format`, `file`, `alias`, `storePassword`, `keyPassword`, `jksBase64`

`jksBase64` هو ملف `stylek-release.jks` كامل بصيغة base64 (2231 بايت أصلًا، 2976 حرف base64). لاستعادة الهوية: يفك base64 ويكتب الملف باسم `apps/mobile/android/stylek-release.jks`، وتكتب كلمات السر في `key.properties`. القيم نفسها مش مكتوبة هنا عن قصد.

## فحص سريع بعد البناء

```bash
APK=apps/mobile/build/app/outputs/flutter-apk/app-release.apk
BT=/downloads/toolchain/android-sdk/build-tools/36.0.0
$BT/apksigner verify --print-certs $APK | head -2          # موقّع بمين
$BT/aapt2 dump badging $APK | head -3                      # الحزمة والإصدار
unzip -p $APK lib/arm64-v8a/libapp.so | strings | grep -o 'stylek-api.onrender.com/api' | head -1   # العنوان اللي جوه البناء
```

## أرقام البناء الحالي

- الحزمة: `com.stylek.stylek`، الإصدار 0.1.0 (versionCode 1)، minSdk 24، targetSdk 36.
- الحجم: 20,266,556 بايت.
- SHA-256: `e02186678372d66d5f3d617fd91c69bb5eccacf0aa0a23272dc0a01921e6a47f`.

## ذاكرة Gradle والجهاز

الجهاز اللي البناء بيتم عليه 2 جيجا رام بس. أول بناء بعد إضافة أي مكتبة جديدة (زي geolocator أو image_picker) بيكمّل دقايق طويلة وبعدها بيقع بـ:

`Gradle build daemon disappeared unexpectedly (it may have been killed or may have crashed)`

ده مش خطأ في الكود، ده الـ OOM killer بيقتل الـ daemon. الإعداد اللي بيشتغل:

- `android/gradle.properties`: `org.gradle.jvmargs=-Xmx640m -XX:MaxMetaspaceSize=320m -XX:ReservedCodeCacheSize=96m`
- الجهاز فاضي: مفيش كروم ولا سيرفر ويب ولا أي بناء تاني شغال في نفس الوقت.
- لو البناء اتقتل في النص، امسح أقفال Gradle قبل ما تعيد: `rm -rf ~/.gradle/caches/journal-1 && find ~/.gradle -name "*.lock" -delete`، وإلا البناء الجديد يقع فورًا برسالة `FileAccessTimeJournal`.

بالإعداد ده البناء الكامل بيخلص في حدود دقيقتين. رفع الذاكرة فوق كده (جربت 1200m) بيرجع يقتل الـ daemon من الـ OOM.

## ملاحظات

- البناء الأول بياخد وقت أطول (Gradle بينزّل التبعيات)، بعد كده البناء الكامل حوالي 65-100 ثانية على الجهاز ده.
- البيانات التجريبية وتسجيل الدخول التجريبي موجودين في هذه النسخة عن قصد، لأنها نسخة عرض. نسخة الإطلاق هتنزل بدونهم.
- تحقق التشغيل على جهاز حقيقي مطلوب من صاحب التليفون: البيئة دي مفيش فيها محاكي ولا KVM.

## البناء على الجهاز الحالي: R8 بيقف

- الجهاز: نواة واحدة، جيجا رام، والـgradle على `-Xmx640m`. مع مكتبات Firebase في الجراف، R8 (تقليل الكود) بيعدي حد الدقيقتين كل مرة، فكان بيقطع.
- الحل المؤقت: `isMinifyEnabled` و`isShrinkResources` مقفولين في `release` (commit 121c326) فالـAPK بينزل من غير تقليل. السلوك زي ما هو، والحجم أكبر شوية (26.4 ميجا بثلاث معماريات).
- لما يبقى فيه ماكينة بناء حقيقية: الفلاجين يرجعوا `true`، والـAPK المفروض يرجع حوالي 10 ميجا لمعمارية واحدة.

## رقم النسخة

- رقم النسخة بيتكتب في مكان واحد: `version: 0.2.0+2` في `apps/mobile/pubspec.yaml`. الاسم قبل `+` والرقم بعده، والاتنين بيروحوا على الـAPK.
- كل بناء جديد بياخد رقم أكبر: 0.2.0+2، بعده 0.3.0+3، بعده 0.4.0+4. عشان اللي فاتح Settings يقدر يقول هو على أنهي نسخة.
- `android/app/build.gradle.kts` بيقرا الرقم من `pubspec.yaml` مباشرة، مش من `flutter.versionCode`. السبب إن `flutter.versionCode` بيتقرا من `android/local.properties`، والملف ده بيسيبه `flutter build apk` وراه بقيمة قديمة، والـFlutter plugin بيفضّله على الـpubspec، فكل النسخ اللي اتبعتت طلعت رقم 1.
- مفتاح التوقيع زي ما هو، فالتركيب فوق نسخة قديمة من غير مسح بيفضل شغال.
