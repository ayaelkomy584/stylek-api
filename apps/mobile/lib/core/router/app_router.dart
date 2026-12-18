import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/login_page.dart';
import '../../features/auth/signup_page.dart';
import '../../features/account/phone_change_page.dart';
import '../../features/business/business_account_page.dart';
import '../../features/subscriptions/plans_page.dart';
import '../../features/subscriptions/subscription_page.dart';
import '../../features/bookings/bookings_page.dart';
import '../../features/business/branch_bookings_page.dart';
import '../../features/business/branch_qr_page.dart';
import '../../features/business/queue_page.dart';
import '../../features/business/branch_page.dart';
import '../../features/business/branches_page.dart';
import '../../features/business/branch_setup_page.dart';
import '../../features/business/services_page.dart';
import '../../features/business/business_home_page.dart';
import '../../features/business/invite_page.dart';
import '../../features/business/staff_page.dart';
import '../../features/business/working_hours_page.dart';
import '../../features/discover/discover_page.dart';
import '../../features/home/home_shell.dart';
import '../../features/notifications/notifications_page.dart';
import 'package:flutter/material.dart';

/// `stylek://branch/<id>` is how a branch link reaches the app: the scheme is
/// ours and `branch` is the host, so the branch id is the first path segment.
///
/// This runs as the router's redirect, so it covers both ways a link arrives:
/// at boot, when the platform hands the URI over as the starting route, and
/// while the app is already running, which is the case that matters because a
/// customer with the app installed usually has it in the background. A path
/// that is already ours is left alone.
String? stylekRedirect(Uri uri) {
  if (uri.scheme != 'stylek') return null;
  if (uri.host == 'branch') {
    final id = uri.pathSegments.isEmpty ? '' : uri.pathSegments.first;
    return id.isEmpty ? '/' : '/branch/$id';
  }
  return uri.path.isEmpty ? '/' : uri.path;
}

final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/',
    // One place for links, cold start and warm start alike.
    redirect: (context, state) => stylekRedirect(state.uri),
    routes: [
      GoRoute(path: '/login', builder: (context, state) => const LoginPage()),
      GoRoute(path: '/signup', builder: (context, state) => const SignupPage()),
      GoRoute(path: '/account/phone', builder: (context, state) => const PhoneChangePage()),
      GoRoute(path: '/account/business', builder: (context, state) => const BusinessAccountPage()),
      GoRoute(path: '/business', builder: (context, state) => const BusinessHomePage()),
      GoRoute(path: '/business/invite', builder: (context, state) => const InvitePage()),
      GoRoute(path: '/plans', builder: (context, state) => const PlansPage()),
      GoRoute(path: '/subscription', builder: (context, state) => const SubscriptionPage()),
      GoRoute(
        path: '/business/branches',
        builder: (context, state) {
          final args = state.extra as Map?;
          return BranchesPage(businessId: '${args?['businessId'] ?? ''}');
        },
      ),
      GoRoute(
        path: '/business/branch',
        builder: (context, state) {
          final args = state.extra as Map?;
          return BranchSetupPage(
            businessId: '${args?['businessId'] ?? ''}',
            initialLat: (args?['initialLat'] as num?)?.toDouble(),
            initialLng: (args?['initialLng'] as num?)?.toDouble(),
            branch: (args?['branch'] as Map?)?.cast<String, dynamic>(),
            popOnSave: args?['popOnSave'] == true,
          );
        },
      ),
      // A branch is a real place with a link, so it gets a route instead of
      // existing only behind a tap in a list.
      GoRoute(
        path: '/branch/:id',
        builder: (context, state) => BranchPage(branchId: state.pathParameters['id'] ?? ''),
      ),
      GoRoute(
        path: '/my-bookings',
        builder: (context, state) {
          final args = state.extra as Map<String, dynamic>? ?? const {};
          return BookingsPage(focusBookingId: '${args['focusBookingId'] ?? ''}');
        },
      ),
      GoRoute(path: '/notifications', builder: (context, state) => const NotificationsPage()),
      GoRoute(
        path: '/business/bookings',
        builder: (context, state) {
          final args = state.extra as Map<String, dynamic>? ?? const {};
          return BranchBookingsPage(
            branchId: '${args['branchId'] ?? ''}',
            branchName: '${args['branchName'] ?? ''}',
            focusBookingId: '${args['focusBookingId'] ?? ''}',
          );
        },
      ),
      GoRoute(
        path: '/business/qr',
        builder: (context, state) {
          final args = state.extra as Map<String, dynamic>? ?? const {};
          return BranchQrPage(
            branchId: '${args['branchId'] ?? ''}',
            branchName: '${args['branchName'] ?? ''}',
          );
        },
      ),
      GoRoute(
        path: '/business/queue',
        builder: (context, state) {
          final args = state.extra as Map<String, dynamic>? ?? const {};
          return QueuePage(
            branchId: '${args['branchId'] ?? ''}',
            branchName: '${args['branchName'] ?? ''}',
          );
        },
      ),
      GoRoute(
        path: '/business/services',
        builder: (context, state) {
          final args = state.extra as Map<String, dynamic>? ?? const {};
          return ServicesPage(
            branchId: '${args['branchId'] ?? ''}',
            branchName: '${args['branchName'] ?? ''}',
          );
        },
      ),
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
        ],
      ),
    ],
    errorBuilder: (context, state) => Scaffold(
      appBar: AppBar(title: const Text('ستايلك')),
      body: const Center(child: Text('الصفحة دي مش موجودة.')),
    ),
  );
});
