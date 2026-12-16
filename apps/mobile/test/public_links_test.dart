import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/public_links.dart';

void main() {
  test('the page and the code come from the two names the API promises', () {
    final branch = <String, dynamic>{
      'id': 'b1',
      'publicPageUrl': 'https://example.invalid/b/b1',
      'qrImageUrl': 'https://example.invalid/qr/b1.png',
    };
    expect(BranchPublicLink.page(branch), 'https://example.invalid/b/b1');
    expect(BranchPublicLink.image(branch), 'https://example.invalid/qr/b1.png');
  });

  test('a missing or blank field is null, so no host is ever invented', () {
    expect(BranchPublicLink.image(<String, dynamic>{}), isNull);
    expect(BranchPublicLink.image(<String, dynamic>{'qrImageUrl': '   '}), isNull);
    expect(BranchPublicLink.page(<String, dynamic>{}), isNull);
  });

  test('print size is added to the image url, keeping what is already there', () {
    expect(
      BranchPublicLink.forPrint('https://example.invalid/qr/b1.png'),
      'https://example.invalid/qr/b1.png?size=2048',
    );
    expect(
      BranchPublicLink.forPrint('https://example.invalid/qr/b1.png?v=3'),
      'https://example.invalid/qr/b1.png?v=3&size=2048',
    );
    expect(
      BranchPublicLink.forPrint('https://example.invalid/qr/b1.png?size=1024'),
      'https://example.invalid/qr/b1.png?size=2048',
    );
  });

  test('a spelling the API does not promise is not picked up', () {
    expect(BranchPublicLink.image(<String, dynamic>{'qrUrl': 'https://example.invalid/x.png'}), isNull);
    expect(BranchPublicLink.page(<String, dynamic>{'publicUrl': 'https://example.invalid/p'}), isNull);
  });
}
