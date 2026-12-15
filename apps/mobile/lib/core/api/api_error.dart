import 'package:dio/dio.dart';

import 'api_client.dart';

/// Said when the server refuses a category code it does not know or has
/// switched off. Approved by the product owner; do not reword.
const String kUnknownCategoryLine =
    'في نوع من الأنواع اللي اخترتها مش متاح دلوقتي. جرب تاني أو اختار نوع تاني.';

/// A refused photo upload says which rule it broke, because each one has a
/// different fix: a smaller picture, a free slot, or just try again.
String photoError(Object error) {
  if (error is DioException) {
    final inner = error.error;
    final code = inner is ApiError ? inner.code : '';
    final status = error.response?.statusCode ?? 0;
    if (code == 'PHOTO_TOO_LARGE' || status == 413) {
      return 'الصورة كبيرة أوي. جرب صورة تانية.';
    }
    if (code == 'PHOTO_LIMIT_REACHED' || status == 409) {
      return 'تقدر تضيف 8 صور بالكتير.';
    }
    if (code == 'PERMISSION_DENIED' || status == 403) {
      return 'الشاشة دي مش متاحة لحسابك.';
    }
    if (code == 'PHOTO_INVALID_IMAGE' ||
        code == 'PHOTO_EMPTY' ||
        code == 'PHOTO_NOT_FOUND' ||
        status == 400 ||
        status == 404) {
      return 'مقدرناش نرفع الصورة. جرب تاني.';
    }
  }
  return 'مقدرناش نرفع الصورة. جرب تاني.';
}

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
        // A refused screen is not a slow one: it says so and stops, and the
        // wording is about the screen rather than about a single action.
        if (code == 403) return 'الشاشة دي مش متاحة لحسابك.';
        if (code == 404) return 'الحاجة دي مش موجودة دلوقتي.';
        if (code >= 500) return 'فيه مشكلة عندنا دلوقتي. جرب تاني بعد شوية.';
        return 'الطلب ماتمّش. جرب تاني.';
      default:
        return 'حصلت مشكلة في الاتصال. جرب تاني.';
    }
  }
  return 'حصلت مشكلة. جرب تاني.';
}
