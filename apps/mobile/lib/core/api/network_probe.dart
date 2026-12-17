/// Whether the phone itself has no way out, as opposed to our server being
/// slow. A screen tells the customer to check his internet only when this says
/// so; otherwise the honest cause is our own host waking up.
library;
export 'network_probe_stub.dart' if (dart.library.io) 'network_probe_io.dart';
