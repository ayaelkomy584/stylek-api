import 'dart:io';

/// Two independent checks, either of which proves the phone has a way out:
/// the name server answering, or a TCP connect to a public address. Only when
/// both fail is the device treated as having no connectivity. Both are short
/// so a dead network does not add a wait on top of the failure that is already
/// on screen.
Future<bool> isOffline() async {
  try {
    final addresses = await InternetAddress.lookup('cloudflare.com')
        .timeout(const Duration(seconds: 3));
    if (addresses.isNotEmpty) return false;
  } catch (_) {
    // Falls through to the socket below.
  }
  try {
    final socket = await Socket.connect('1.1.1.1', 53,
        timeout: const Duration(seconds: 3));
    socket.destroy();
    return false;
  } catch (_) {
    return true;
  }
}
