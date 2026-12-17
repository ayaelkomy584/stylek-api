/// A connection that resolves A records only, for the fallback path. Null on
/// the browser build, which has no say in the address family.
library;
export 'ipv4_adapter_stub.dart' if (dart.library.io) 'ipv4_adapter_io.dart';
