import 'dart:typed_data';

import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../push/push_service.dart';
import '../storage/token_store.dart';
import 'api_base.dart';
import 'api_diagnostics.dart';
import 'ipv4_adapter.dart';
import 'network_probe.dart';

/// Base URL of the API. There is no secret key in the app: the phone number and
/// the login code are the only credentials it ever holds.
///
/// The define is set at build time. Without it a release build falls back to
/// the live API, never to the emulator loopback, which no phone can reach.
const String kApiBaseDefined = String.fromEnvironment('STYLEK_API_BASE');
const bool kReleaseBuild = bool.fromEnvironment('dart.vm.product');
const String kApiBaseUrl = kApiBaseDefined == ''
    ? (kReleaseBuild ? kLiveApiBase : kEmulatorApiBase)
    : kApiBaseDefined;

/// The platform panel lives on the web, not in the app: it has its own session
/// and its own screens, and the app only opens a browser at it. Kept here beside
/// the API base so a move is one line.
const String kAdminPanelUrl = 'https://stylek-admin.onrender.com';

/// Off unless a build turns it on. See [_ipv4Fallback].
const bool kIpv4Fallback = bool.fromEnvironment('STYLEK_IPV4_FALLBACK');

/// The API returns relative avatar paths; the app needs an absolute URL.
String absoluteMediaUrl(String path) {
  final origin = kApiBaseUrl.endsWith('/api') ? kApiBaseUrl.substring(0, kApiBaseUrl.length - 4) : kApiBaseUrl;
  return path.startsWith('http') ? path : '$origin$path';
}

/// The running API accepts a cancellation window on a branch: PATCH
/// /branches/:id takes freeCancelHours (0 to 168 whole hours, empty or null for
/// no limit), and a cancel inside the closed window answers 409
/// CANCELLATION_WINDOW_CLOSED.
const bool kCancelWindowSupported = true;

class ApiClient {
  /// One refresh at a time. Several requests can hit 401 together, and the
  /// server rotates the refresh token, so a second refresh with the old one is
  /// refused and would sign the person out for no reason.
  static Future<bool>? _refreshing;

  ApiClient(this._tokens, {String? baseUrl})
      : _dio = Dio(
          BaseOptions(
            baseUrl: baseUrl ?? kApiBaseUrl,
            // The free host sleeps when idle and the first request after that
            // measured 22.9s from outside. Anything shorter fails while it is
            // still waking up, which is what a customer reads as "no internet".
            connectTimeout: const Duration(seconds: 45),
            // A cold start on the free host can spend a minute before it
            // answers at all. A read that gives up sooner fails while the
            // server is still waking, which reads to a customer as a dead app.
            receiveTimeout: const Duration(seconds: 90),
            sendTimeout: const Duration(seconds: 45),
            headers: {'content-type': 'application/json'},
          ),
        ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          // The clock starts once, at the first attempt, so a retried read
          // reports the whole wait the person actually sat through.
          options.extra['t0'] ??= DateTime.now().millisecondsSinceEpoch;
          final token = await _tokens.readAccessToken();
          if (token != null) {
            options.headers['authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          var failure = error;
          // The access token lives fifteen minutes. When it runs out the server
          // answers 401, and the app has to renew it with the refresh token it
          // kept, once, and repeat the call. Only a refused refresh ends the
          // session, because only then is there nothing left to renew with.
          if (failure.response?.statusCode == 401 &&
              failure.requestOptions.extra['authRetried'] != true &&
              !failure.requestOptions.path.contains('/auth/refresh')) {
            final renewed = await _renewSession();
            if (renewed) {
              final retry = failure.requestOptions;
              retry.extra['authRetried'] = true;
              final token = await _tokens.readAccessToken();
              if (token != null) retry.headers['authorization'] = 'Bearer $token';
              try {
                final again = await _dio.fetch<dynamic>(retry);
                return handler.resolve(again);
              } on DioException catch (second) {
                failure = second;
              }
            }
          }
          if (_isNetworkFailure(error) && _mayRetry(error.requestOptions) &&
              error.requestOptions.extra['retried'] != true) {
            // One silent second attempt, only for a read: a booking sent twice
            // would be two bookings.
            error.requestOptions.extra['retried'] = true;
            try {
              final again = await _dio.fetch<dynamic>(error.requestOptions);
              return handler.resolve(again);
            } on DioException catch (second) {
              failure = second;
            } catch (_) {
              // Keeps the original failure, which is the honest one.
            }
          }
          if (kIpv4Fallback &&
              _isNetworkFailure(failure) &&
              _mayRetry(failure.requestOptions) &&
              failure.requestOptions.extra['ipv4Tried'] != true &&
              _failedFast(failure)) {
            // A connect failure that happened at once is the shape of an
            // address the carrier will not route. One more try, over IPv4.
            failure.requestOptions.extra['ipv4Tried'] = true;
            final adapter = ipv4OnlyAdapter();
            if (adapter != null) {
              try {
                final v4 = Dio()..httpClientAdapter = adapter;
                final again = await v4.fetch<dynamic>(failure.requestOptions);
                return handler.resolve(again);
              } on DioException catch (second) {
                failure = second;
              } catch (_) {
                // The first failure stays the one reported.
              }
            }
          }
          recordFailure(failure);
          final data = failure.response?.data;
          if (data is Map && data['error'] is Map) {
            final code = data['error']['code'];
            // The server's own text is English. Every screen that knows the
            // code shows its own Arabic reason; anything it does not recognise
            // lands on this one line instead of English reaching the screen.
            const message = 'اتأكد من البيانات اللي كتبتها وجرب تاني.';
            return handler.reject(
              DioException(
                requestOptions: failure.requestOptions,
                response: failure.response,
                type: failure.type,
                error: ApiError(code: '$code', message: message),
              ),
            );
          }
          // A failure with no answer at all is our host refusing to pick up,
          // unless the phone itself is off the network: that is the one case
          // where the customer is told to look at his connection.
          if (_isNetworkFailure(failure) && await isOffline()) {
            return handler.reject(
              DioException(
                requestOptions: failure.requestOptions,
                response: failure.response,
                type: failure.type,
                error: const OfflineFailure(),
              ),
            );
          }
          handler.next(failure);
        },
      ),
    );
  }

  /// One silent retry for a read that failed without an answer. Writes are
  /// never retried: a booking sent twice is two bookings, and a customer who
  /// waits out a timeout can decide for himself what to do next.
  static bool _isNetworkFailure(DioException e) =>
      e.type == DioExceptionType.connectionTimeout ||
      e.type == DioExceptionType.receiveTimeout ||
      e.type == DioExceptionType.sendTimeout ||
      e.type == DioExceptionType.connectionError;

  /// Under three seconds from the first attempt: too quick to be a server
  /// thinking, quick enough to be a connection refused or a dead route.
  static bool _failedFast(DioException failure) {
    final started = failure.requestOptions.extra['t0'];
    if (started is! int) return false;
    final ms = DateTime.now().millisecondsSinceEpoch - started;
    return ms < 3000;
  }

  static bool _mayRetry(RequestOptions options) {
    final method = options.method.toUpperCase();
    return method == 'GET' || method == 'HEAD';
  }

  final TokenSink _tokens;
  final Dio _dio;

  /// The phone's address for push notifications. Registering it is best
  /// effort: the app works the same if this fails, and nothing is shown.
  Future<void> registerDevice(String token, String platform) async {
    await _dio.post<void>('/devices', data: {'token': token, 'platform': platform});
  }

  /// Called when the session ends, so a phone that signed out stops receiving
  /// the notifications of the person who left.
  Future<void> unregisterDevice(String token) async {
    await _dio.delete<void>('/devices', data: {'token': token});
  }

  /// The caller's own notifications, newest first. Each row is a type plus the
  /// facts behind it; the Arabic is written in the app, never sent by the API.
  Future<Map<String, dynamic>> notifications({int limit = 30, String? before}) async {
    final res = await _dio.get<Map<String, dynamic>>('/notifications', queryParameters: {
      'limit': limit,
      if (before != null && before.isNotEmpty) 'before': before,
    });
    return res.data ?? <String, dynamic>{};
  }

  /// How many are unread, for the number on the bell. When the count endpoint
  /// is not there the first page answers instead, so the bell is never wrong.
  Future<int> unreadNotifications() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/notifications/unread-count');
      final data = res.data ?? const <String, dynamic>{};
      final raw = data['count'] ?? data['unread'] ?? data['unreadCount'];
      final count = raw is num ? raw.toInt() : int.tryParse('$raw');
      if (count != null) return count;
    } catch (_) {
      // Falls through to counting the page below.
    }
    final page = await notifications(limit: 30);
    final rows = (page['data'] as List<dynamic>?) ?? const [];
    return rows.where((row) => row is Map && row['readAt'] == null).length;
  }

  Future<void> markNotificationRead(String id) async {
    await _dio.post<void>('/notifications/$id/read');
  }

  Future<void> markAllNotificationsRead() async {
    await _dio.post<void>('/notifications/read-all');
  }

  /// The owner's own branches, with the phone of each one: this endpoint carries
  /// it, the public one does not.
  /// The business this account belongs to. A screen opened without an id in
  /// its arguments asks for it here instead of sending a request with an empty
  /// one, which the API answers 400 to.
  Future<String?> myBusinessId() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/auth/me');
      final roles = (res.data?['roles'] as List<dynamic>?) ?? const [];
      for (final role in roles) {
        if (role is Map && '${role['businessId'] ?? ''}'.isNotEmpty) {
          return '${role['businessId']}';
        }
      }
    } catch (_) {
      // Falls through to null, and the screen shows its own empty state.
    }
    return null;
  }

  Future<List<Map<String, dynamic>>> ownerBranches(String businessId) async {
    final res = await _dio.get<Map<String, dynamic>>(
      '/businesses/$businessId/branches',
      queryParameters: {'limit': 50},
    );
    final rows = (res.data?['data'] as List<dynamic>?) ?? const [];
    return [
      for (final row in rows)
        if (row is Map) Map<String, dynamic>.from(row),
    ];
  }

  /// Change one branch. Only the fields given are sent, so the working hours
  /// stay as they are unless the screen sends them too.
  Future<void> updateBranch(String branchId, Map<String, dynamic> fields) async {
    await _dio.patch<Map<String, dynamic>>('/branches/$branchId', data: fields);
  }

  Future<Map<String, dynamic>> requestLoginCode(String phone) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/otp/request', data: {'phone': phone});
    return res.data ?? <String, dynamic>{};
  }

  Future<void> verifyLoginCode(String phone, String code) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/otp/verify', data: {'phone': phone, 'code': code});
    final access = res.data?['accessToken'] as String?;
    final refresh = res.data?['refreshToken'] as String?;
    if (access == null || refresh == null) {
      throw const ApiError(code: 'AUTH_INVALID_RESPONSE', message: 'السيرفر مش راضي يرد. جرب تاني.');
    }
    await _tokens.save(accessToken: access, refreshToken: refresh);
    unawaited(PushService.instance.sessionChanged());
  }

  Future<Map<String, dynamic>> registerRequest({
    required String phone,
    required String email,
    required String accountType,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/auth/register/request',
      data: {'phone': phone, 'email': email, 'accountType': accountType},
    );
    return res.data ?? <String, dynamic>{};
  }

  Future<void> registerVerify({
    required String phone,
    required String code,
    required String firstName,
    required String lastName,
    required String gender,
    required String dateOfBirth,
    String? inviteCode,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/register/verify', data: {
      'phone': phone,
      'code': code,
      'firstName': firstName,
      'lastName': lastName,
      'gender': gender,
      'dateOfBirth': dateOfBirth,
      if (inviteCode != null && inviteCode.isNotEmpty) 'inviteCode': inviteCode,
    });
    final access = res.data?['accessToken'] as String?;
    final refresh = res.data?['refreshToken'] as String?;
    if (access == null || refresh == null) {
      throw const ApiError(code: 'AUTH_INVALID_RESPONSE', message: 'السيرفر مش راضي يرد. جرب تاني.');
    }
    await _tokens.save(accessToken: access, refreshToken: refresh);
    unawaited(PushService.instance.sessionChanged());
  }

  /// A centre signs up as an account first, then creates its business. The
  /// branches go in the same request: the API writes the business and its
  /// branches in one transaction, and a branch is the only place an address
  /// exists. Verified against the running endpoint: branches takes up to ten
  /// rows of nameAr, phone and addressLine, with workingHours as weekday 0-6
  /// plus opensAt/closesAt "HH:MM".
  Future<Map<String, dynamic>> createBusiness({
    required String nameAr,
    required String phone,
    String? activityType,
    List<String> categoryCodes = const [],
    String? ownerName,
    String? ownerPhone,
    int? staffCount,
    List<Map<String, dynamic>> branches = const [],
  }) async {
    final res = await _dio.post<Map<String, dynamic>>('/businesses', data: {
      'nameAr': nameAr,
      'phone': phone,
      if (activityType != null && activityType.isNotEmpty) 'activityType': activityType,
      if (categoryCodes.isNotEmpty) 'categoryCodes': categoryCodes,
      if (ownerName != null && ownerName.isNotEmpty) 'ownerName': ownerName,
      if (ownerPhone != null && ownerPhone.isNotEmpty) 'ownerPhone': ownerPhone,
      if (staffCount != null) 'staffCount': staffCount,
      if (branches.isNotEmpty) 'branches': branches,
    });
    return res.data ?? <String, dynamic>{};
  }

  /// The business's subscription: status trialing or active or expired, how
  /// many days are left, the plan it is on, and whether it can be reactivated.
  /// A business with no row yet answers with a trial row, so this never guesses.
  Future<Map<String, dynamic>?> businessSubscription(String businessId) async {
    final res = await _dio.get<dynamic>('/businesses/$businessId/subscription');
    final data = res.data;
    return data is Map ? data.cast<String, dynamic>() : null;
  }

  /// The ID card goes up as the raw image body, not as a multipart form.
  /// The centre's own record, the row the owner edits. The public branch
  /// payload carries a trimmed copy; this one has the social links on it.
  /// The centre's logo, as raw bytes: the server re-encodes it, so the app
  /// only has to send a reasonable image.
  Future<Map<String, dynamic>> uploadBusinessAvatar(
      String businessId, List<int> bytes, String mime) async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/businesses/$businessId/avatar',
      data: bytes,
      options: Options(contentType: mime, headers: {'content-length': bytes.length}),
    );
    return res.data ?? <String, dynamic>{};
  }

  Future<void> deleteBusinessAvatar(String businessId) async {
    await _dio.delete<void>('/businesses/$businessId/avatar');
  }

  /// The shop photos, in the order the centre arranged them. The server may
  /// answer with the list itself or with it under a key, and an empty answer
  /// means the centre has none yet rather than a failure.
  static List<Map<String, dynamic>> _photoList(dynamic data) {
    final raw = data is List ? data : (data is Map ? (data['photos'] ?? data['items']) : null);
    if (raw is! List) return const [];
    return [
      for (final row in raw)
        if (row is Map) row.cast<String, dynamic>(),
    ];
  }

  Future<List<Map<String, dynamic>>> businessPhotos(String businessId) async {
    final res = await _dio.get<dynamic>('/businesses/$businessId/photos');
    return _photoList(res.data);
  }

  Future<Map<String, dynamic>> uploadBusinessPhoto(
      String businessId, List<int> bytes, String mime) async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/businesses/$businessId/photos',
      data: bytes,
      options: Options(contentType: mime, headers: {'content-length': bytes.length}),
    );
    return res.data ?? <String, dynamic>{};
  }

  /// Removing a photo answers with what is left, which is the new grid: no
  /// second read is needed to know what the centre holds.
  Future<List<Map<String, dynamic>>> deleteBusinessPhoto(
      String businessId, String photoId) async {
    final res = await _dio.delete<dynamic>('/businesses/$businessId/photos/$photoId');
    return _photoList(res.data);
  }

  Future<Map<String, dynamic>> business(String businessId) async {
    final res = await _dio.get<Map<String, dynamic>>('/businesses/$businessId');
    return res.data ?? <String, dynamic>{};
  }

  /// What the owner may change on his own record. A field left out is left as
  /// it was; an empty social clears that one, which is how the server reads it.
  /// A centre works in more than one category. `categoryCodes` is the whole set:
  /// the server replaces what it holds with what is sent, and a set that is not
  /// sent leaves it alone, so an empty list must never be sent by accident.
  Future<void> updateBusiness(
    String businessId, {
    String? nameAr,
    String? phone,
    Map<String, String>? socials,
    List<String>? categoryCodes,
  }) async {
    await _dio.patch<Map<String, dynamic>>('/businesses/$businessId', data: {
      if (nameAr != null) 'nameAr': nameAr,
      if (phone != null) 'phone': phone,
      if (socials != null) 'socials': socials,
      if (categoryCodes != null && categoryCodes.isNotEmpty) 'categoryCodes': categoryCodes,
    });
  }

  /// The profile photo: raw image body, 2 MB at most, and the server stores it
  /// as a 512x512 WebP. Removing it is its own call, so a photo can always be
  /// taken back.
  Future<void> uploadAvatar(List<int> bytes, String mimeType) async {
    await _dio.post<void>(
      '/users/me/avatar',
      data: bytes,
      options: Options(headers: {'content-type': mimeType}),
    );
  }

  /// Whether this account may be deleted at all, and why not when it may not.
  /// Lives on GET /users/me, which is not the session call the screens make, so
  /// it is asked for on its own when the account screen opens.
  Future<Map<String, dynamic>> accountDeletion() async {
    final res = await _dio.get<Map<String, dynamic>>('/users/me');
    final data = res.data ?? <String, dynamic>{};
    final rule = data['accountDeletion'];
    return rule is Map<String, dynamic> ? rule : <String, dynamic>{};
  }

  /// Deletes the account. The server wants the account's own number typed back
  /// as confirmation; the screen has already asked twice by the time this runs.
  /// A reason is optional and must be one of the codes the server accepts.
  Future<void> deleteAccount(String confirmPhone, {String? reason, String? reasonNote}) async {
    await _dio.delete<void>('/users/me', data: {
      'confirmPhone': confirmPhone,
      if (reason != null && reason.isNotEmpty) 'reason': reason,
      if (reasonNote != null && reasonNote.isNotEmpty) 'reasonNote': reasonNote,
    });
  }

  Future<void> removeAvatar() async {
    await _dio.delete<void>('/users/me/avatar');
  }

  /// Puts a finished centre into the review queue. Called once, after the
  /// business exists and both card sides are on file: submitting earlier would
  /// queue a centre the server will refuse to approve.
  Future<void> submitBusiness(String businessId) async {
    await _dio.post<void>('/businesses/$businessId/submit');
  }

  /// One side of the ID card: `front` by default, `back` for the second photo.
  /// The API stores them separately, and the front alone is a complete upload.
  Future<void> uploadIdCard(String businessId, List<int> bytes, String mimeType, {String side = 'front'}) async {
    await _dio.post<void>(
      '/businesses/$businessId/id-card',
      data: bytes,
      queryParameters: {'side': side},
      options: Options(headers: {'content-type': mimeType}),
    );
  }

  /// The live endpoint requires nameAr, phone and governorate as well as the
  /// position: a request with only lat/lng/address/city/area comes back 400
  /// VALIDATION_FAILED naming those three.
  Future<Map<String, dynamic>> createBranch(
    String businessId, {
    required String nameAr,
    required String phone,
    required String governorate,
    required double lat,
    required double lng,
    required String addressLine,
    required String city,
    String? area,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>('/businesses/$businessId/branches', data: {
      'nameAr': nameAr,
      'phone': phone,
      'governorate': governorate,
      'lat': lat,
      'lng': lng,
      'addressLine': addressLine,
      'city': city,
      if (area != null && area.isNotEmpty) 'area': area,
    });
    return res.data ?? <String, dynamic>{};
  }

  /// The branch's services as the owner sees them: active and stopped alike.
  /// Verified against the running API: GET /branches/:id/services answers
  /// {data: [...]} with priceEgp as a string and durationMinutes as an int.
  Future<List<dynamic>> ownerServices(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/branches/$branchId/services');
    return (res.data?['data'] as List<dynamic>?) ?? <dynamic>[];
  }

  /// Renews the session with the stored refresh token and keeps the rotated
  /// pair. Returns false when the refresh is refused, which is the one case
  /// that really means signed out.
  Future<bool> _renewSession() {
    final inFlight = _refreshing;
    if (inFlight != null) return inFlight;
    final attempt = _renewSessionOnce();
    _refreshing = attempt;
    return attempt.whenComplete(() {
      if (identical(_refreshing, attempt)) _refreshing = null;
    });
  }

  Future<bool> _renewSessionOnce() async {
    final refresh = await _tokens.readRefreshToken();
    if (refresh == null || refresh.isEmpty) return false;
    try {
      // A bare client: the interceptor that calls this must not see its own
      // request, or a refused refresh would loop.
      final bare = Dio(BaseOptions(baseUrl: _dio.options.baseUrl, headers: {'content-type': 'application/json'}));
      final res = await bare.post<Map<String, dynamic>>('/auth/refresh', data: {'refreshToken': refresh});
      final access = res.data?['accessToken'] as String?;
      final rotated = res.data?['refreshToken'] as String? ?? refresh;
      if (access == null || access.isEmpty) return false;
      await _tokens.save(accessToken: access, refreshToken: rotated);
      return true;
    } on DioException catch (e) {
      final code = e.response?.statusCode;
      if (code == 401 || code == 400 || code == 403) {
        // The refresh itself was refused: the session is over, and the app
        // should show the door back in rather than a retry that cannot work.
        await _tokens.clear();
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  Future<void> createService(
    String branchId, {
    required String nameAr,
    double? priceEgp,
    required int durationMinutes,
  }) async {
    await _dio.post('/branches/$branchId/services', data: {
      'nameAr': nameAr,
      if (priceEgp != null) 'priceEgp': priceEgp,
      'durationMinutes': durationMinutes,
    });
  }

  Future<void> updateService(
    String serviceId, {
    String? nameAr,
    double? priceEgp,
    int? durationMinutes,
    bool? isActive,
  }) async {
    await _dio.patch('/services/$serviceId', data: {
      if (nameAr != null) 'nameAr': nameAr,
      if (priceEgp != null) 'priceEgp': priceEgp,
      if (durationMinutes != null) 'durationMinutes': durationMinutes,
      if (isActive != null) 'isActive': isActive,
    });
  }

  /// Soft delete: hidden from every list and from customers, past bookings kept.
  /// 409 SERVICE_HAS_FUTURE_BOOKINGS comes back when the service still has
  /// appointments ahead of it.
  Future<void> deleteService(String serviceId) async {
    await _dio.delete('/services/$serviceId');
  }

  /// Soft delete for a branch. 409 BRANCH_HAS_FUTURE_BOOKINGS when it still has
  /// bookings ahead.
  Future<void> deleteBranch(String branchId) async {
    await _dio.delete('/branches/$branchId');
  }

  /// How many hours before the appointment a customer may still cancel.
  /// Null means no window: he can cancel at any time.
  Future<void> setCancelWindowHours(String branchId, int? hours) async {
    await _dio.patch('/branches/$branchId', data: {'freeCancelHours': hours});
  }

  /// Stop or resume taking bookings at a branch. Verified live: PATCH
  /// /branches/:id accepts acceptingBookings as a boolean.
  Future<void> setBranchAccepting(String branchId, bool accepting) async {
    await _dio.patch('/branches/$branchId', data: {'acceptingBookings': accepting});
  }

  /// hours: [{weekday: 0-6, opensAt: "HH:mm", closesAt: "HH:mm", isClosed: bool}]
  Future<void> setWorkingHours(String branchId, List<Map<String, dynamic>> hours) async {
    await _dio.put<void>('/branches/$branchId/working-hours', data: {'hours': hours});
  }

  /// The branch's current subscription, or null when the branch has none yet.
  /// The route is /branches/:branchId/subscription and returns a single row.
  Future<Map<String, dynamic>?> branchSubscription(String branchId) async {
    final res = await _dio.get<dynamic>('/branches/$branchId/subscription');
    final data = res.data;
    return data is Map ? data.cast<String, dynamic>() : null;
  }

  Future<Map<String, dynamic>> requestPhoneChange(String phone) async {
    final res = await _dio.post<Map<String, dynamic>>('/users/me/phone/request', data: {'phone': phone});
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> verifyPhoneChange(String phone, String code) async {
    final res = await _dio.post<Map<String, dynamic>>('/users/me/phone/verify', data: {'phone': phone, 'code': code});
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateProfile({String? fullName, String? email}) async {
    final res = await _dio.patch<Map<String, dynamic>>('/users/me', data: {
      if (fullName != null) 'fullName': fullName,
      if (email != null) 'email': email,
    });
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> me() async {
    final res = await _dio.get<Map<String, dynamic>>('/auth/me');
    return res.data ?? <String, dynamic>{};
  }

  /// The public branch page. The paths under /branches are admin paths that
  /// need branch.read, which a customer never holds, so the app must not use
  /// them here. The public payload already carries the branch's services.
  /// The bytes behind an absolute URL the API handed us, so a picture can be
  /// shared or saved without going through the browser.
  Future<Uint8List> rawBytes(String url) async {
    final res = await _dio.get<List<int>>(
      url,
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(res.data ?? const <int>[]);
  }

  Future<Map<String, dynamic>> branch(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/public/branches/$branchId');
    return res.data ?? <String, dynamic>{};
  }

  Future<List<dynamic>> branchServices(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/public/branches/$branchId');
    return (res.data?['services'] as List<dynamic>?) ?? <dynamic>[];
  }

  Future<List<dynamic>> branches() async {
    final res = await _dio.get<Map<String, dynamic>>('/branches?limit=20');
    return (res.data?['data'] as List<dynamic>?) ?? <dynamic>[];
  }

  Future<Map<String, dynamic>> publicHome({double? lat, double? lng}) async {
    final res = await _dio.get<Map<String, dynamic>>('/public/home', queryParameters: {
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
    });
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> publicBranches({
    String? q,
    String? category,
    String? city,
    double? lat,
    double? lng,
    double? radiusKm,
    bool? acceptingNow,
    String? sort,
    int limit = 20,
  }) async {
    final res = await _dio.get<Map<String, dynamic>>('/public/branches', queryParameters: {
      if (q != null && q.isNotEmpty) 'q': q,
      if (category != null) 'category': category,
      if (city != null) 'city': city,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      if (radiusKm != null) 'radiusKm': radiusKm,
      if (acceptingNow != null) 'acceptingNow': acceptingNow,
      if (sort != null) 'sort': sort,
      'limit': limit,
    });
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> publicBranch(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/public/branches/$branchId');
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> availability(String branchId, String serviceId, String date, {String? employeeId}) async {
    final res = await _dio.get<Map<String, dynamic>>('/public/branches/$branchId/availability', queryParameters: {
      'serviceId': serviceId,
      'date': date,
      if (employeeId != null) 'employeeId': employeeId,
    });
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> bookAppointment({
    required String branchId,
    required String serviceId,
    required String startsAt,
    String? employeeId,
    String? idempotencyKey,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>('/bookings/appointments', data: {
      'branchId': branchId,
      'serviceId': serviceId,
      'startsAt': startsAt,
      if (employeeId != null) 'employeeId': employeeId,
      if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
    });
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> joinQueue({required String branchId, required String serviceId, required String date}) async {
    final res = await _dio.post<Map<String, dynamic>>('/bookings/queue', data: {
      'branchId': branchId,
      'serviceId': serviceId,
      'date': date,
    });
    return res.data ?? <String, dynamic>{};
  }

  /// What the running server lets the login screen draw. GET /auth/config
  /// answers {demoLogin, appDemoLogin}: the first is the platform panel's old
  /// path, the second is this app's demo entry. Only the second one is ours.
  Future<bool> appDemoLoginAvailable() async {
    final res = await _dio.get<Map<String, dynamic>>('/auth/config');
    return res.data?['appDemoLogin'] == true;
  }

  /// Demo only. The server mints a session for the three seeded demo phones and
  /// nothing else, and only while its app demo path is on; any other phone, or
  /// an account holding a platform role, is refused with 403.
  Future<void> demoLogin(String role) async {
    const phones = {
      'owner': '+201000000003',
      'customer': '+201000000002',
      'employee': '+201000000007',
    };
    final res = await _dio.post<Map<String, dynamic>>('/auth/app-demo-login',
        data: {'phone': phones[role] ?? phones['customer']});
    final token = res.data?['accessToken'] as String?;
    final refresh = res.data?['refreshToken'] as String? ?? '';
    if (token == null) throw StateError('no token');
    await _tokens.save(accessToken: token, refreshToken: refresh);
    unawaited(PushService.instance.sessionChanged());
  }

  Future<Map<String, dynamic>> depositInfo(String bookingId) async {
    final res = await _dio.get<Map<String, dynamic>>('/bookings/$bookingId/deposit');
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> claimDeposit(String bookingId) async {
    final res = await _dio.post<Map<String, dynamic>>('/bookings/$bookingId/deposit-sent', data: const {});
    return res.data ?? <String, dynamic>{};
  }

  Future<List<dynamic>> myBookings() async {
    final res = await _dio.get<List<dynamic>>('/bookings/mine');
    return res.data ?? <dynamic>[];
  }

  /// The signed-in account with its roles and the permissions it actually
  /// holds. Verified live: GET /auth/me answers {user, roles, permissions}.
  Future<Map<String, dynamic>> session() async {
    final res = await _dio.get<Map<String, dynamic>>('/auth/me');
    return res.data ?? <String, dynamic>{};
  }

  /// Every booking of one branch, for its owner. The row carries the customer's
  /// name, the service, the branch-local date and time, and the status.
  Future<List<dynamic>> branchBookings(String branchId) async {
    final res = await _dio.get<List<dynamic>>('/branches/$branchId/bookings');
    return res.data ?? <dynamic>[];
  }

  /// Today's queue at one branch: the tickets, how many are waiting, and a wait
  /// estimate the API itself marks as an estimate.
  Future<Map<String, dynamic>> branchQueue(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/branches/$branchId/queue');
    return res.data ?? <String, dynamic>{};
  }

  /// The owner adds someone standing at the shop. A ticket number is issued at
  /// once, so the next «التالي» can be theirs.
  Future<Map<String, dynamic>> addWalkIn(
    String branchId, {
    required String serviceId,
    String name = '',
  }) async {
    final res = await _dio.post<Map<String, dynamic>>(
      '/branches/$branchId/queue/walk-in',
      data: {
        'serviceId': serviceId,
        if (name.trim().isNotEmpty) 'name': name.trim(),
      },
    );
    return res.data ?? <String, dynamic>{};
  }

  /// Calls the next waiting ticket. The API answers QUEUE_EMPTY when nobody is
  /// waiting, which is an answer and not a failure.
  Future<Map<String, dynamic>> callNext(String branchId) async {
    final res = await _dio.post<Map<String, dynamic>>('/branches/$branchId/queue/next');
    return res.data ?? <String, dynamic>{};
  }

  /// Owner actions on a booking: confirm, reject, start, complete, no-show.
  /// Verified live: all five routes exist on the running API.
  Future<void> bookingAction(String bookingId, String action, {String? reason}) async {
    await _dio.post('/bookings/$bookingId/$action', data: {
      if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
  }

  /// One review per completed booking. Verified live: the route exists and
  /// takes {rating 1..5, comment?}.
  Future<Map<String, dynamic>> reviewBooking(
    String bookingId, {
    required int rating,
    String? comment,
  }) async {
    final res = await _dio.post<Map<String, dynamic>>('/bookings/$bookingId/review', data: {
      'rating': rating,
      if (comment != null && comment.trim().isNotEmpty) 'comment': comment.trim(),
    });
    return res.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> cancelBooking(String bookingId, {String? reason}) async {
    final res = await _dio.post<Map<String, dynamic>>('/bookings/$bookingId/cancel', data: {if (reason != null) 'reason': reason});
    return res.data ?? <String, dynamic>{};
  }

  /// Active subscription plans with their launch prices.
  Future<List<dynamic>> subscriptionPlans() async {
    final res = await _dio.get<List<dynamic>>('/subscription-plans');
    return res.data ?? const [];
  }

  Future<List<dynamic>> favorites() async {
    final res = await _dio.get<List<dynamic>>('/favorites');
    return res.data ?? <dynamic>[];
  }

  Future<void> addFavorite(String branchId) => _dio.post('/favorites/$branchId');

  Future<void> removeFavorite(String branchId) => _dio.delete('/favorites/$branchId');

  Future<List<dynamic>> staff(String businessId, {String? branchId}) async {
    final res = await _dio.get<List<dynamic>>('/businesses/$businessId/staff', queryParameters: {
      if (branchId != null) 'branchId': branchId,
    });
    return res.data ?? <dynamic>[];
  }

  Future<void> grantStaff(String businessId, {required String phone, required String roleCode, String? branchId}) =>
      _dio.post('/businesses/$businessId/staff', data: {
        'phone': phone,
        'roleCode': roleCode,
        if (branchId != null) 'branchId': branchId,
      });

  Future<void> revokeStaff(String businessId, String grantId) =>
      _dio.delete('/businesses/$businessId/staff/$grantId');

  Future<void> saveWorkingHours(String branchId, List<Map<String, dynamic>> hours) =>
      _dio.put('/branches/$branchId/working-hours', data: {'hours': hours});

  /// Live ads for the home strip. Public: answers without a token, already
  /// filtered and ordered by the server, so the client neither sorts nor filters.
  Future<List<dynamic>> publicAds() async {
    final res = await _dio.get<Map<String, dynamic>>('/public/ads');
    return (res.data?['data'] as List<dynamic>?) ?? <dynamic>[];
  }

  Future<List<dynamic>> categories() async {
    final res = await _dio.get<List<dynamic>>('/public/categories');
    return res.data ?? <dynamic>[];
  }
}

/// Marks a failure that happened while the phone itself had no connectivity,
/// so the one line that mentions the internet is used only when it is true.
class OfflineFailure {
  const OfflineFailure();
}

class ApiError implements Exception {
  const ApiError({required this.code, required this.message});
  final String code;
  final String message;

  @override
  String toString() => message;
}

/// A fire-and-forget knock on the API the moment the process starts, before
/// any screen makes its own call. On the free host the first request is what
/// wakes the server, so starting it here buys the whole splash screen of time.
/// Nothing waits on it and no failure is shown: the screen's own call reports.
void warmUpServer() {
  final dio = Dio(BaseOptions(
    baseUrl: kApiBaseUrl,
    connectTimeout: const Duration(seconds: 45),
    receiveTimeout: const Duration(seconds: 90),
  ));
  unawaited(dio
      .get<dynamic>('/auth/config')
      .then((_) {}, onError: (Object _) {})
      .whenComplete(dio.close));
}

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient(TokenStore()));
