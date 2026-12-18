import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/phone.dart';

/// The cases that actually happen here, as the owner's own number went wrong:
/// it reached the database as +102423245, nine digits, because the app sent
/// whatever was typed and the server invented the rest.
void main() {
  const canonical = '+201024232045';

  test('every way a person writes a local number becomes one E.164 number', () {
    expect(canonicalEgyptPhone('01024232045'), canonical, reason: 'as it is said');
    expect(canonicalEgyptPhone('1024232045'), canonical, reason: 'without the first zero');
    expect(canonicalEgyptPhone('+201024232045'), canonical, reason: 'as it comes off a card');
    expect(canonicalEgyptPhone('00201024232045'), canonical, reason: 'with the 0020 prefix');
    expect(canonicalEgyptPhone('20 102 423 2045'), canonical, reason: 'with spaces');
    expect(canonicalEgyptPhone('010-2423-2045'), canonical, reason: 'with dashes');
    expect(canonicalEgyptPhone(' 01024232045 '), canonical, reason: 'with padding');
    expect(canonicalEgyptPhone('(010) 2423 2045'), canonical, reason: 'with brackets');
  });

  test('the other mobile prefixes are accepted', () {
    for (final prefix in ['010', '011', '012', '015']) {
      expect(canonicalEgyptPhone('${prefix}12345678'), '+20${prefix.substring(1)}12345678');
    }
  });

  test('what cannot be one Egyptian mobile is refused, never guessed', () {
    expect(canonicalEgyptPhone(''), isNull);
    expect(canonicalEgyptPhone('0102423204'), isNull, reason: 'one digit short');
    expect(canonicalEgyptPhone('010242320451'), isNull, reason: 'one digit long');
    expect(canonicalEgyptPhone('01312345678'), isNull, reason: 'not a mobile prefix');
    expect(canonicalEgyptPhone('+15551234567'), isNull, reason: 'another country is not guessed at');
    expect(canonicalEgyptPhone('abc'), isNull);
    expect(canonicalEgyptPhone('+20102423204a'), isNull);
    // The number that reached the database for his account.
    expect(canonicalEgyptPhone('+102423245'), isNull, reason: 'nine digits is not a phone number');
  });

  test('a landline is not forced into a mobile shape but must look like a phone', () {
    expect(looksLikePhone('0502223344'), isTrue);
    expect(looksLikePhone('050 222 3344'), isTrue);
    expect(looksLikePhone('12345'), isFalse);
    expect(looksLikePhone(''), isFalse);
  });
}
