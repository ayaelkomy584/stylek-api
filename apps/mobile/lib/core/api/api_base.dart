/// The live API and the emulator loopback, named once.
const String kLiveApiBase = 'https://stylek-api.onrender.com/api';
const String kEmulatorApiBase = 'http://10.0.2.2:3000/api';

/// Where the app talks to the API.
///
/// A release build can never point at the emulator's loopback: that address is
/// only reachable from a development machine, and shipping it makes every
/// request on a real phone fail at once. A define wins when it is given; with
/// no define a release build gets the live API and only a debug build gets the
/// loopback.
String resolveApiBase({required String defined, required bool release}) {
  if (defined != '') return defined;
  return release ? kLiveApiBase : kEmulatorApiBase;
}
