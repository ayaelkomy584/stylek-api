# The guest smoke test

`GuestSmokeTests.swift` walks the app the way a customer does, on a simulator,
against production: the first-open sheet, the home, bookings, favourites, the
account screen, and discover. Each screen is asserted before it is photographed,
so a screen that fails to load fails the test instead of producing a picture of
the wrong thing. It covers the guest flow only; signing in needs a code sent to a
phone, and that walk happens on a real device.

## How it is run

Only by `.github/workflows/ios-screens.yml`, which is manual (`workflow_dispatch`)
and is not part of the default CI run. Nothing else invokes it.

The target is generated on the runner by `.github/scripts/add_uitest_target.rb`
rather than committed, because `Runner.xcodeproj` belongs to the app's own build
and a committed project file would collide with every bundle that touches iOS.

The workflow builds the test bundle on its own and runs it against the app that
`flutter build ios --simulator` produced and `simctl` installed. That part is not
a preference. When the test built and installed its own copy of the app, that
copy could not read the session from the keychain: the app sat on its boot
spinner for three minutes, five runs in a row, while the same build reached the
first screen in eight seconds when `simctl` started it. The app was never at
fault, and the harness now tests the real thing.

## Labels

Elements are found by exact accessibility label first, then by substring,
because Flutter reports a tab destination with more than the word on it. The
substring match is a superset of the exact one, so waiting on it is still a real
wait: a screen that does not load still fails.
