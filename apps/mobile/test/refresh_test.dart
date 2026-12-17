import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/storage/token_store.dart';

/// A session kept in memory: the keychain has no place in a test.
class MemorySink implements TokenSink {
  MemorySink(this.access, this.refresh);
  String? access;
  String? refresh;
  int clears = 0;

  @override
  Future<String?> readAccessToken() async => access;
  @override
  Future<String?> readRefreshToken() async => refresh;
  @override
  Future<void> save({required String accessToken, required String refreshToken}) async {
    access = accessToken;
    refresh = refreshToken;
  }
  @override
  Future<void> clear() async {
    clears++;
    access = null;
    refresh = null;
  }
}

/// A stand-in API that behaves like ours on the two points that matter: an
/// expired access token answers 401, and the refresh rotates the pair.
class FakeApi {
  late HttpServer server;
  final List<String> calls = [];
  int meWithFresh = 0;
  int refreshRefusals = 0;
  /// When true the renewed token is still refused, which is the case that must
  /// not turn into a second refresh.
  bool meAlwaysRefused = false;

  String get base => 'http://127.0.0.1:${server.port}/api';

  Future<void> start({bool refuseRefresh = false}) async {
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    unawaited(() async {
      await for (final req in server) {
        final path = req.uri.path;
        final auth = req.headers.value('authorization') ?? '';
        calls.add('${req.method} $path');
        req.response.headers.contentType = ContentType.json;
        if (path == '/api/auth/refresh') {
          final body = jsonDecode(await utf8.decoder.bind(req).join());
          if (refuseRefresh || body['refreshToken'] != 'refresh-1') {
            refreshRefusals++;
            req.response.statusCode = 401;
            req.response.write(jsonEncode({'error': {'code': 'UNAUTHORIZED'}}));
          } else {
            req.response.write(jsonEncode({
              'accessToken': 'access-2',
              'refreshToken': 'refresh-2',
              'expiresIn': 900,
            }));
          }
        } else if (path == '/api/auth/me') {
          if (!meAlwaysRefused && auth == 'Bearer access-2') {
            meWithFresh++;
            req.response.write(jsonEncode({'user': {'fullName': 'x'}, 'roles': []}));
          } else {
            req.response.statusCode = 401;
            req.response.write(jsonEncode({'error': {'code': 'UNAUTHORIZED'}}));
          }
        } else {
          req.response.statusCode = 404;
          req.response.write('{}');
        }
        await req.response.close();
      }
    }());
  }

  Future<void> stop() => server.close(force: true);
}

void main() {
  test('an expired access token is renewed once and the call is repeated', () async {
    final api = FakeApi();
    await api.start();
    final sink = MemorySink('access-1', 'refresh-1');
    final client = ApiClient(sink, baseUrl: api.base);

    final me = await client.session();

    expect(me['user'], isNotNull);
    expect(sink.access, 'access-2', reason: 'the new access token is kept');
    expect(sink.refresh, 'refresh-2', reason: 'the rotated refresh token is kept, not the spent one');
    expect(api.calls.where((c) => c.endsWith('/auth/refresh')).length, 1);
    expect(api.meWithFresh, 1, reason: 'the original call was repeated with the new token');
    expect(sink.clears, 0);
    await api.stop();
  });

  test('a refused refresh clears the session instead of looping', () async {
    final api = FakeApi();
    await api.start(refuseRefresh: true);
    final sink = MemorySink('access-1', 'refresh-1');
    final client = ApiClient(sink, baseUrl: api.base);

    await expectLater(client.session(), throwsA(anything));

    expect(api.refreshRefusals, 1, reason: 'one attempt, not a loop');
    expect(sink.clears, 1, reason: 'the session is over, so the door back in is shown');
    expect(sink.access, isNull);
    await api.stop();
  });

  test('a retry that is refused again does not start a second refresh', () async {
    final api = FakeApi();
    await api.start();
    api.meAlwaysRefused = true;
    final sink = MemorySink('access-1', 'refresh-1');
    final client = ApiClient(sink, baseUrl: api.base);

    await expectLater(client.session(), throwsA(anything));

    expect(api.calls.where((c) => c.endsWith('/auth/refresh')).length, 1,
        reason: 'one refresh per request, and the refresh call itself is never refreshed');
    expect(api.calls.where((c) => c.endsWith('/auth/me')).length, 2,
        reason: 'the request is retried once, not in a loop');
    await api.stop();
  });

  test('many requests that 401 together share one renewal', () async {
    final api = FakeApi();
    await api.start();
    final sink = MemorySink('access-1', 'refresh-1');
    final client = ApiClient(sink, baseUrl: api.base);

    await Future.wait([
      client.session(),
      client.session(),
      client.session(),
    ]);

    expect(api.calls.where((c) => c.endsWith('/auth/refresh')).length, 1,
        reason: 'a second refresh with the spent token would end the session for nothing');
    expect(sink.refresh, 'refresh-2');
    await api.stop();
  });
}
