import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../storage/token_store.dart';

/// Base URL of the API. There is no secret key in the app: the phone number and
/// the login code are the only credentials it ever holds.
const String kApiBaseUrl = String.fromEnvironment(
  'STYLEK_API_BASE',
  defaultValue: 'http://10.0.2.2:3000/api',
);

/// The API returns relative avatar paths; the app needs an absolute URL.
String absoluteMediaUrl(String path) {
  final origin = kApiBaseUrl.endsWith('/api') ? kApiBaseUrl.substring(0, kApiBaseUrl.length - 4) : kApiBaseUrl;
  return path.startsWith('http') ? path : '$origin$path';
}

class ApiClient {
  ApiClient(this._tokens)
      : _dio = Dio(
          BaseOptions(
            baseUrl: kApiBaseUrl,
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(seconds: 20),
            headers: {'content-type': 'application/json'},
          ),
        ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _tokens.readAccessToken();
          if (token != null) {
            options.headers['authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) {
          final data = error.response?.data;
          if (data is Map && data['error'] is Map) {
            final code = data['error']['code'];
            final message = data['error']['message'];
            return handler.reject(
              DioException(
                requestOptions: error.requestOptions,
                response: error.response,
                type: error.type,
                error: ApiError(code: '$code', message: '$message'),
              ),
            );
          }
          handler.next(error);
        },
      ),
    );
  }

  final TokenStore _tokens;
  final Dio _dio;

  Future<Map<String, dynamic>> requestLoginCode(String phone) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/otp/request', data: {'phone': phone});
    return res.data ?? <String, dynamic>{};
  }

  Future<void> verifyLoginCode(String phone, String code) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/otp/verify', data: {'phone': phone, 'code': code});
    final access = res.data?['accessToken'] as String?;
    final refresh = res.data?['refreshToken'] as String?;
    if (access == null || refresh == null) {
      throw const ApiError(code: 'AUTH_INVALID_RESPONSE', message: 'استجابة غير مكتملة من الخادم');
    }
    await _tokens.save(accessToken: access, refreshToken: refresh);
  }

  Future<Map<String, dynamic>> registerRequest(String phone) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/register/request', data: {'phone': phone});
    return res.data ?? <String, dynamic>{};
  }

  Future<void> registerVerify({required String phone, required String code, required String fullName, String? email}) async {
    final res = await _dio.post<Map<String, dynamic>>('/auth/register/verify', data: {
      'phone': phone,
      'code': code,
      'fullName': fullName,
      if (email != null && email.isNotEmpty) 'email': email,
    });
    final access = res.data?['accessToken'] as String?;
    final refresh = res.data?['refreshToken'] as String?;
    if (access == null || refresh == null) {
      throw const ApiError(code: 'AUTH_INVALID_RESPONSE', message: 'استجابة غير مكتملة من الخادم');
    }
    await _tokens.save(accessToken: access, refreshToken: refresh);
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

  Future<Map<String, dynamic>> branch(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/branches/$branchId');
    return res.data ?? <String, dynamic>{};
  }

  Future<List<dynamic>> branchServices(String branchId) async {
    final res = await _dio.get<Map<String, dynamic>>('/branches/$branchId/services');
    return (res.data?['data'] as List<dynamic>?) ?? <dynamic>[];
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

  Future<List<dynamic>> myBookings() async {
    final res = await _dio.get<List<dynamic>>('/bookings/mine');
    return res.data ?? <dynamic>[];
  }

  Future<Map<String, dynamic>> cancelBooking(String bookingId, {String? reason}) async {
    final res = await _dio.post<Map<String, dynamic>>('/bookings/$bookingId/cancel', data: {if (reason != null) 'reason': reason});
    return res.data ?? <String, dynamic>{};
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

  Future<List<dynamic>> categories() async {
    final res = await _dio.get<List<dynamic>>('/categories');
    return res.data ?? <dynamic>[];
  }
}

class ApiError implements Exception {
  const ApiError({required this.code, required this.message});
  final String code;
  final String message;

  @override
  String toString() => message;
}

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient(TokenStore()));
