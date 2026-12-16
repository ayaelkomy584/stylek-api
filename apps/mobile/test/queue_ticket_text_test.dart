import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/features/business/queue_ticket_text.dart';

void main() {
  test('a list of services reads as all the names, joined with a comma', () {
    final line = queueServiceLine(<String, dynamic>{
      'service': {'nameAr': 'برمانت'},
      'serviceNames': ['برمانت', 'مساج رأس', 'قص دقن'],
    });
    expect(line, 'برمانت، مساج رأس، قص دقن');
  });

  test('without a list the single service still prints', () {
    expect(queueServiceLine(<String, dynamic>{'service': {'nameAr': 'مساج رأس'}}), 'مساج رأس');
  });

  test('an empty or missing booking gives an empty line, never a placeholder', () {
    expect(queueServiceLine(null), '');
    expect(queueServiceLine(<String, dynamic>{}), '');
    expect(queueServiceLine(<String, dynamic>{'serviceNames': <dynamic>[]}), '');
  });

  test('a repeated name is printed once', () {
    final line = queueServiceLine(<String, dynamic>{
      'serviceNames': ['مساج رأس', 'مساج رأس'],
    });
    expect(line, 'مساج رأس');
  });

  test('the fixture marker is stripped from every name', () {
    final line = queueServiceLine(<String, dynamic>{
      'serviceNames': ['مساج رأس [بيانات تجريبية]', 'قص دقن'],
    });
    expect(line, 'مساج رأس، قص دقن');
  });
}
