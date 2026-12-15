/// The one switch between this app and Firebase.
///
/// False means the app never touches Firebase at all: no initialization, no
/// permission prompt, no token, no call to the API about devices. It compiles
/// out, so the build is the same app it was before push existed.
///
/// To turn push on, three things happen together (see docs/push-setup.md):
///   1. android/app/google-services.json and ios/Runner/GoogleService-Info.plist
///      are dropped in from the Firebase project.
///   2. The google-services gradle plugin is applied, because it refuses to
///      build without that json file.
///   3. The app is built with --dart-define=STYLEK_PUSH=true.
const bool kPushConfigured = bool.fromEnvironment('STYLEK_PUSH');
