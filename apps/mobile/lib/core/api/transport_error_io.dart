import 'dart:io';

/// `socket-<errno>`, `handshake` or `tls`, with a short cleaned message.
/// Quoted hosts are removed before anything is shown: the line is a diagnostic
/// for us, not a place a customer's network details end up.
String? describeTransport(Object? error) {
  if (error is HandshakeException) return 'handshake';
  if (error is TlsException) return 'tls';
  if (error is SocketException) {
    final errno = error.osError?.errorCode;
    final text = _clean(error.osError?.message ?? error.message);
    if (errno != null) {
      return text.isEmpty ? 'socket-$errno' : 'socket-$errno $text';
    }
    return text.isEmpty ? 'socket' : 'socket $text';
  }
  return null;
}

String _clean(String message) {
  final withoutHost = message
      .replaceAll(RegExp(r"'[^']*'"), '')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  return withoutHost.length > 32 ? withoutHost.substring(0, 32).trim() : withoutHost;
}
