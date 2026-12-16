/// Where a branch's public page and its QR image live.
///
/// The scheme belongs to the accounts side, and the API is the only source of
/// it: nothing in the app builds a host or a path of its own, so a printed code
/// can never point at a page somebody guessed. Two names, one per thing, both
/// absolute strings on the branch payload.
class BranchPublicLink {
  const BranchPublicLink._();

  /// The page a customer lands on after scanning.
  static String? page(Map<String, dynamic> branch) => _value(branch, 'publicPageUrl');

  /// The QR image to print, a PNG.
  static String? image(Map<String, dynamic> branch) => _value(branch, 'qrImageUrl');

  /// The same image asked for at print size. The endpoint clamps to 256..2048
  /// and defaults to 1024, which is fine on the card and thin on paper.
  static String forPrint(String url, {int size = 2048}) {
    final uri = Uri.parse(url);
    return uri.replace(queryParameters: {...uri.queryParameters, 'size': '$size'}).toString();
  }

  static String? _value(Map<String, dynamic> branch, String key) {
    final value = '${branch[key] ?? ''}'.trim();
    return value.isEmpty ? null : value;
  }
}
