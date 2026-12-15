import 'package:dio/dio.dart';

import 'api_client.dart';

/// Said when the server refuses a category code it does not know or has
/// switched off. Approved by the product owner; do not reword.
const String kUnknownCategoryLine =
    'في نوع من الأنواع اللي اخترتها مش متاح دلوقتي. جرب تاني أو اختار نوع تاني.';

/// Every screen shows Arabic only. Raw exception text never reaches a customer.
String arabicError(Object error) {
  if (error is DioException) {
    // A code the server refused for a reason of its own gets that reason, not
    // the generic line: it is the only way the person can fix what he typed.
    final inner = error.error;
    if (inner is ApiError && inner.code == 'UNKNOWN_CATEGORY') {
      return kUnknownCategoryLine;
    }
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.sendTimeout:
        // The server is the one taking its time: the free host sleeps when
        // nobody uses it and needs half a minute to wake. Telling the person to
        // check his internet sends him to fix something that is fine.
        return 'السيرفر واخد وقت أطول من المعتاد. جرب تاني بعد لحظة.';
      case DioExceptionType.connectionError:
        // No answer at all. Our host is asleep far more often than the phone is
        // offline, so the wait line stands unless the device itself was checked
        // and had no way out.
        if (error.error is OfflineFailure) {
          return 'مش قادرين نوصل بالسيرفر دلوقتي. اتأكد من الإنترنت وجرب تاني.';
        }
        return 'السيرفر واخد وقت أطول من المعتاد. جرب تاني بعد لحظة.';
      case DioExceptionType.badResponse:
        final code = error.response?.statusCode ?? 0;
        if (code == 401) return 'محتاج تسجل الدخول تاني.';
        // A signed-in person who lacks a right must not be told to sign in
        // again: that sends him to do something that cannot help.
        if (code == 403) return 'الحاجة دي مش من صلاحياتك.';
        if (code == 404) return 'الحاجة دي مش موجودة دلوقتي.';
        if (code >= 500) return 'فيه مشكلة عندنا دلوقتي. جرب تاني بعد شوية.';
        return 'الطلب ماتمّش. جرب تاني.';
      default:
        return 'حصلت مشكلة في الاتصال. جرب تاني.';
    }
  }
  return 'حصلت مشكلة. جرب تاني.';
}
