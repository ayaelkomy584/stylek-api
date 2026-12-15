import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_client.dart';

/// The centre's subscription, straight from the server. The state, the days
/// left and the reminder wording all come from one place: the app never
/// computes a countdown and never writes a reminder line of its own, so what
/// the owner reads here is the same sentence the mail carries.
final ownerSubscriptionProvider = FutureProvider.autoDispose<Map<String, dynamic>?>((ref) async {
  final api = ref.read(apiClientProvider);
  try {
    final me = await api.session();
    final roles = (me['roles'] as List<dynamic>? ?? const []);
    final withBusiness = roles.firstWhere(
      (r) => (r as Map<String, dynamic>)['businessId'] != null,
      orElse: () => null,
    ) as Map<String, dynamic>?;
    final id = withBusiness?['businessId'] as String?;
    if (id == null) return null;
    return await api.businessSubscription(id);
  } catch (_) {
    // No subscription read means no notice on screen; the screens themselves
    // still work, so nothing is invented to fill the gap.
    return null;
  }
});

/// Arabic counts the days it names: one day, two days, three to ten days, and
/// eleven and up go back to the singular. The server sends the number; the
/// shape of the sentence is the app's, so it reads right at every count.
String arabicDays(Object? raw) {
  final n = raw is num ? raw.toInt() : int.tryParse('${raw ?? ''}');
  if (n == null) return '';
  if (n == 1) return 'يوم';
  if (n == 2) return 'يومين';
  if (n >= 3 && n <= 10) return '$n أيام';
  return '$n يوم';
}
