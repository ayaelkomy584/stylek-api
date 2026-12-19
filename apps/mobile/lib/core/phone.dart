/// One phone number, or nothing.
///
/// The app used to send whatever digits a person typed, and the server then
/// invented a country code for it: a real number +201024232045 arrived in the
/// database as +102423245, nine digits, belonging to nobody. A silent wrong
/// number is worse than an error, because the account is then unreachable by
/// the person who owns it and nothing on any screen looks broken.
///
/// So every phone field goes through here. What comes out is E.164 with Egypt's
/// country code and no leading zero, or null, and a null stops the screen.
///
/// The inputs this must accept are the ones that actually happen: the number as
/// a person says it locally (01024232045), without the first zero (1024232045),
/// as it comes off a business card (+201024232045), as some systems still print
/// it (00201024232045), and any of those with a space, a dash, brackets or dots
/// in it. Egyptian mobiles are 010, 011, 012 and 015 plus eight digits, which
/// after +20 is ten digits beginning with 1.
library;

import 'package:flutter/services.dart';

/// Said whenever what was typed cannot become an Egyptian mobile. It shows the
/// shape instead of scolding, so the form stays fixable.
const String kPhoneWrong = 'الرقم مش مظبوط. اكتبه زي 01012345678.';

const String _egypt = '+20';

/// Egyptian mobile prefixes as they are written locally, after the zero.
const Set<String> _mobileSecondDigit = {'0', '1', '2', '5'};

/// Returns the canonical E.164 number, or null when what was typed cannot be
/// one. Never guesses a country code it was not given.
String? canonicalEgyptPhone(String raw) {
  // Spaces, dashes, brackets and dots are how people write numbers, not part of
  // one. Everything else that is not a digit or a leading plus is a typo.
  var value = raw.trim().replaceAll(RegExp(r'[\s\-().]'), '');
  if (value.isEmpty) return null;
  if (value.startsWith('＋')) value = '+${value.substring(1)}';
  if (!RegExp(r'^\+?[0-9]+$').hasMatch(value)) return null;

  var digits = value.startsWith('+') ? value.substring(1) : value;

  // 0020… is the international prefix as some systems still print it.
  if (digits.startsWith('0020')) digits = digits.substring(2);

  String national;
  if (digits.startsWith('20') && digits.length == 12) {
    national = digits.substring(2);
  } else if (digits.startsWith('0') && digits.length == 11) {
    national = digits.substring(1);
  } else if (digits.length == 10 && digits.startsWith('1')) {
    national = digits;
  } else {
    return null;
  }

  // Ten digits after +20, beginning with 1, and the second digit one of the
  // mobile prefixes: 010, 011, 012, 015.
  if (national.length != 10) return null;
  if (!national.startsWith('1')) return null;
  if (!_mobileSecondDigit.contains(national[1])) return null;
  return '$_egypt$national';
}

/// Keeps a phone field at the eleven digits an Egyptian mobile actually has:
/// 01 plus nine, digits only. A paste is not thrown away, it is understood: an
/// international number pasted in is rewritten to the local eleven digits, so
/// pasting +201024232045 fills the field with 01024232045 instead of a
/// truncated mess.
class EgyptPhoneInputFormatter extends TextInputFormatter {
  const EgyptPhoneInputFormatter();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final raw = newValue.text;
    var digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
    final canonical = canonicalEgyptPhone(raw);
    if (canonical != null) digits = '0${canonical.substring(3)}';
    if (digits.length > 11) digits = digits.substring(0, 11);
    if (digits == raw) return newValue;
    return TextEditingValue(
      text: digits,
      selection: TextSelection.collapsed(offset: digits.length),
    );
  }
}

/// The same rule, as a yes or no, for a field that only has to be plausible
/// (a centre's landline, which is not a mobile).
bool looksLikePhone(String raw) {
  final digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
  return digits.length >= 7 && digits.length <= 15;
}
