import 'package:flutter/foundation.dart';

/// A counter the bell listens to.
///
/// The server writes a notification when an event happens, so after a booking
/// action the number on the bell is already out of date. Whoever acts bumps
/// this, and the bell reads the count again instead of waiting for the next
/// time the app is opened.
final ValueNotifier<int> bellTick = ValueNotifier<int>(0);

void ringBell() => bellTick.value++;
