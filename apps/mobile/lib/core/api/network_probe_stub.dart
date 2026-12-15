/// The browser build cannot look at the network from inside the page, so it
/// never claims the device is offline: it lets the server line stand.
Future<bool> isOffline() async => false;
