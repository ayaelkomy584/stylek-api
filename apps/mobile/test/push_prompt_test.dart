import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/push/push_permission.dart';
import 'package:stylek/shared/push_prompt.dart';

/// Stands in for the phone. The real gate reads Firebase and the system
/// settings page, neither of which exists in a test.
class _FakeGate extends PushPermissionGate {
  _FakeGate(this.state, {this.answer = PushPermission.granted});

  PushPermission state;
  final PushPermission answer;
  int asked = 0;
  int opened = 0;

  @override
  Future<PushPermission> query() async => state;

  @override
  Future<PushPermission> ask() async {
    asked++;
    state = answer;
    return answer;
  }

  @override
  Future<void> openSettings() async {
    opened++;
  }
}

const _line = 'تفعيل الإشعارات عشان تعرف بالحجوزات الجديدة أول ما تيجي.';

void main() {
  Future<void> pump(WidgetTester tester, _FakeGate gate, {Future<void> Function()? onGranted}) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PushPrompt(
            gate: gate,
            onGranted: onGranted,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('not asked: the line and the button, and a yes registers and hides it', (tester) async {
    final gate = _FakeGate(PushPermission.notAsked);
    var registered = 0;
    await pump(tester, gate, onGranted: () async => registered++);

    expect(find.text(_line), findsOneWidget);
    expect(find.text('تفعيل الإشعارات'), findsOneWidget);

    await tester.tap(find.text('تفعيل الإشعارات'));
    await tester.pumpAndSettle();

    expect(gate.asked, 1, reason: 'the button asks the phone');
    expect(registered, 1, reason: 'a granted token is registered with the API');
    expect(find.text(_line), findsNothing, reason: 'the card is gone once the phone says yes');
  });

  testWidgets('refused once: the button asks again', (tester) async {
    final gate = _FakeGate(PushPermission.refused, answer: PushPermission.refused);
    await pump(tester, gate);

    expect(find.text(_line), findsOneWidget);
    await tester.tap(find.text('تفعيل الإشعارات'));
    await tester.pumpAndSettle();

    expect(gate.asked, 1);
    expect(gate.opened, 0, reason: 'a first no is not the settings page');
    expect(find.text(_line), findsOneWidget, reason: 'the line stays until the answer is yes');
  });

  testWidgets('refused for good: the same place opens the system settings', (tester) async {
    final gate = _FakeGate(PushPermission.refusedForGood);
    await pump(tester, gate);

    expect(find.text(_line), findsOneWidget);
    await tester.tap(find.text('تفعيل الإشعارات'));
    await tester.pumpAndSettle();

    expect(gate.opened, 1, reason: 'the dialog cannot return, so the settings page must open');
    expect(gate.asked, 0, reason: 'asking again would do nothing at all');
  });

  testWidgets('granted: nothing is drawn', (tester) async {
    final gate = _FakeGate(PushPermission.granted);
    await pump(tester, gate);

    expect(find.text(_line), findsNothing);
    expect(find.text('تفعيل الإشعارات'), findsNothing);
  });

  testWidgets('permission yes but the API call failed: the card stays and the button retries', (tester) async {
    final gate = _FakeGate(PushPermission.granted);
    var calls = 0;
    await pump(tester, gate, onGranted: () async {
      calls++;
      if (calls == 1) throw Exception('api down');
    });

    expect(find.text(_line), findsOneWidget, reason: 'a phone that cannot be notified must not look like one that can');
    expect(gate.asked, 0, reason: 'nothing is asked of the person: the phone already said yes');

    await tester.tap(find.text('تفعيل الإشعارات'));
    await tester.pumpAndSettle();

    expect(calls, 2, reason: 'the press retried the API call');
    expect(find.text(_line), findsNothing, reason: 'it is gone once the token reached the API');
  });
}
