import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/account/account_page.dart';
import '../../features/auth/login_page.dart';
import '../../features/auth/signup_page.dart';
import '../../features/account/phone_change_page.dart';
import '../../features/bookings/bookings_page.dart';
import '../../features/business/business_home_page.dart';
import '../../features/business/staff_page.dart';
import '../../features/business/working_hours_page.dart';
import '../../features/discover/discover_page.dart';
import '../../features/favorites/favorites_page.dart';
import '../../features/home/home_shell.dart';
import 'package:flutter/material.dart';

final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(path: '/login', builder: (context, state) => const LoginPage()),
      GoRoute(path: '/signup', builder: (context, state) => const SignupPage()),
      GoRoute(path: '/account/phone', builder: (context, state) => const PhoneChangePage()),
      GoRoute(path: '/business', builder: (context, state) => const BusinessHomePage()),
      GoRoute(
        path: '/business/staff',
        builder: (context, state) {
          final args = state.extra as Map<String, dynamic>? ?? const {};
          return StaffPage(
            businessId: '${args['businessId'] ?? ''}',
            branches: ((args['branches'] as List<dynamic>?) ?? const [])
                .map((b) => (b as Map).cast<String, dynamic>())
                .toList(),
          );
        },
      ),
      GoRoute(
        path: '/business/hours',
        builder: (context, state) => WorkingHoursPage(branchId: '${(state.extra as Map?)?['branchId'] ?? ''}'),
      ),
      GoRoute(
        path: '/',
        builder: (context, state) => const HomeShell(),
        routes: [
          GoRoute(path: 'discover', builder: (context, state) => const DiscoverPage()),
          GoRoute(path: 'bookings', builder: (context, state) => const BookingsPage()),
          GoRoute(path: 'favorites', builder: (context, state) => const FavoritesPage()),
          GoRoute(path: 'account', builder: (context, state) => const AccountPage()),
        ],
      ),
    ],
    errorBuilder: (context, state) => Scaffold(
      appBar: AppBar(title: const Text('ستايلك')),
      body: Center(child: Text('المسار غير موجود: ${state.uri}')),
    ),
  );
});
