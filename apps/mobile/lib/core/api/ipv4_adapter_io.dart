import 'dart:io';

import 'package:dio/dio.dart';
import 'package:dio/io.dart';

/// Every connection made through this adapter is dialled to an IPv4 address.
/// Used only as a second attempt after a connect failure that happened at once,
/// which is the shape of a carrier that cannot route the address the system
/// resolver handed the app first.
HttpClientAdapter? ipv4OnlyAdapter() => IOHttpClientAdapter(
      createHttpClient: () {
        final client = HttpClient()
          ..connectionTimeout = const Duration(seconds: 20);
        client.connectionFactory = (uri, proxyHost, proxyPort) async {
          final addresses = await InternetAddress.lookup(uri.host,
              type: InternetAddressType.IPv4);
          if (addresses.isEmpty) {
            throw const SocketException('no A record');
          }
          final socket = await Socket.connect(
            addresses.first,
            uri.port == 0 ? 443 : uri.port,
            timeout: const Duration(seconds: 20),
          );
          return ConnectionTask.fromSocket(Future<Socket>.value(socket), () {});
        };
        return client;
      },
    );
