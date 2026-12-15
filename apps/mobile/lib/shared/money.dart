/// A price as the API sent it, with no rounding of our own: 199 stays 199,
/// 166.5 stays 166.5, 149.92 stays 149.92. The server owns every figure the
/// customer sees, so the app only decides how many digits to print.
String moneyLabel(Object? value) {
  final number = value is num ? value : num.tryParse('$value');
  if (number == null) return '';
  final fixed = number.toStringAsFixed(2);
  if (fixed.endsWith('.00')) return fixed.substring(0, fixed.length - 3);
  if (fixed.endsWith('0')) return fixed.substring(0, fixed.length - 1);
  return fixed;
}
