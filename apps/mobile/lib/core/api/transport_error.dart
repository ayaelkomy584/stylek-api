/// Names the transport failure as precisely as the platform allows, without
/// ever printing a hostname: class and errno only.
library;
export 'transport_error_stub.dart' if (dart.library.io) 'transport_error_io.dart';
