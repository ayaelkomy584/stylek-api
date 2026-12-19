/// Text that must not be reordered by the Arabic paragraph around it.
///
/// A phone number, a date, a time, an amount or a code is a left-to-right run
/// inside a right-to-left sentence, and the paragraph direction wins unless the
/// run says otherwise: «+201024232045» is drawn as «201024232045+» because the
/// plus is a neutral character at the end of a right-to-left line. The digits
/// were never wrong; the direction was.
///
/// The fix is one function rather than a rule per screen. Unicode's isolate
/// characters (LRI … PDI) tell the layout engine "this run is left-to-right, do
/// not reorder it", and every number in the app goes through here.
library;

const String _lri = '\u2066'; // LEFT-TO-RIGHT ISOLATE
const String _pdi = '\u2069'; // POP DIRECTIONAL ISOLATE

/// Wraps a value so it reads in its own direction, whatever surrounds it.
String ltr(String value) => value.isEmpty ? value : '$_lri$value$_pdi';

/// A phone number, which is the case that started this.
String ltrPhone(String value) => ltr(value);
