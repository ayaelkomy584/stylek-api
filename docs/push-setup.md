# Push notifications: the app half

The app is wired for Firebase Cloud Messaging and switched off. With the switch
off it never touches Firebase: no initialization, no permission prompt, no
token, no call to the API about devices. It builds and runs exactly as it did
before push existed.

Everything below is what has to happen the moment the Firebase project exists.
Nothing else in the app changes.

## What the app does when the switch is on

1. Initializes Firebase from the native config files, not from Dart.
2. Asks for permission: the Android 13+ system prompt, and the iOS prompt.
3. Gets the device token and registers it with `POST /api/devices`
   (`{ "token": ..., "platform": "android" | "ios" }`, same bearer header as
   every other call), on launch when a session is already stored, and right
   after a sign-in. A refreshed token is registered the same way.
4. Unregisters with `DELETE /api/devices` (`{ "token": ... }`) when the session
   ends. There is no sign-out button in the app today, so this runs from
   `TokenStore.clear()`, which is the one place a session is thrown away.
5. While the app is open, a push does not draw a second notification on top of
   the app. The bookings screens it concerns reload themselves.
6. A tap on a push opens: `/business/bookings` for `booking_new`, and
   `/my-bookings` for `booking_confirmed`, `booking_rejected`,
   `booking_cancelled` and `appointment_reminder`. This also works when the app
   was closed and the tap is what started it.

Every step is best effort. A refusal, a missing project, a phone without Play
services, or a failing `/api/devices` call leaves the app running with nothing
shown to the person.

## The three things to drop in

1. `android/app/google-services.json` from the Firebase project (Android app
   with the package name in `android/app/build.gradle.kts`).
2. `ios/Runner/GoogleService-Info.plist` from the same project (iOS bundle id),
   added to the Runner target in Xcode.
3. Build with `--dart-define=STYLEK_PUSH=true`. That is the whole switch
   (`lib/core/push/push_config.dart`).

## The one gradle change that goes with them

The google-services plugin refuses to build without the json file, so it is not
applied today. When the file is dropped in, apply it:

`android/settings.gradle.kts`, in the `plugins` block:

```kotlin
id("com.google.gms.google-services") version "4.4.2" apply false
```

`android/app/build.gradle.kts`, at the end of the file:

```kotlin
apply(plugin = "com.google.gms.google-services")
```

Nothing else in gradle changes. The Firebase libraries are already dependencies
of the app through `firebase_core` and `firebase_messaging`.

## iOS

Besides the plist: the Push Notifications capability on the Runner target, the
`remote-notification` background mode in `Info.plist`, and an APNs key uploaded
to the Firebase project. Android needs none of that.

## What the server has to send

A data payload with `type` and `bookingId`, where `type` is one of
`booking_new`, `booking_confirmed`, `booking_rejected`, `booking_cancelled`,
`appointment_reminder`. The visible title and body are the server's: the app
never writes them, so the Arabic in a notification comes from one place.
