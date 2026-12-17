import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/router/app_router.dart';

void main() {
  test('a branch link is normalised to the branch route, warm or cold', () {
    // The same call the router's redirect makes for a link that arrives while
    // the app is running, and for the one that starts it.
    expect(stylekRedirect(Uri.parse('stylek://branch/8781b578-61f5-45af-bea2-2e1b03a225f2')),
        '/branch/8781b578-61f5-45af-bea2-2e1b03a225f2');
  });

  test('a path that is already ours is not touched', () {
    expect(stylekRedirect(Uri.parse('/branch/abc')), isNull);
    expect(stylekRedirect(Uri.parse('/my-bookings')), isNull);
    expect(stylekRedirect(Uri.parse('/')), isNull);
  });

  test('a link with no branch falls back to home instead of a dead route', () {
    expect(stylekRedirect(Uri.parse('stylek://branch')), '/');
    expect(stylekRedirect(Uri.parse('stylek://')), '/');
  });

  routerWarmStart();
}

// The router itself, not only the helper: this is the warm case a person hits
// when the app is already open in the background.

void routerWarmStart() {
  testWidgets('the live router lands on the branch when a link arrives warm', (tester) async {
    // A router with the app's own redirect and a branch route that only prints
    // its id: the point here is that go_router applies the redirect to a link
    // that arrives while the app is running, not to render the real page.
    final router = GoRouter(
      initialLocation: '/',
      redirect: (context, state) => stylekRedirect(state.uri),
      routes: [
        GoRoute(path: '/', builder: (_, __) => const Text('home')),
        GoRoute(
          path: '/branch/:id',
          builder: (_, state) => Text('branch ${state.pathParameters['id']}'),
        ),
      ],
    );
    addTearDown(router.dispose);

    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pump();
    expect(find.text('home'), findsOneWidget);

    // The app is already open; the link arrives now.
    router.go('stylek://branch/abc123');
    await tester.pumpAndSettle();

    expect(find.text('branch abc123'), findsOneWidget,
        reason: 'a link while the app is running must not land on the not-found screen');
    expect(router.routerDelegate.currentConfiguration.uri.toString(), '/branch/abc123');
  });
}
