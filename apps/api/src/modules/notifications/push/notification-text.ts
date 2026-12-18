/**
 * The words a push carries, so the phone can draw it while the app is closed.
 *
 * These sentences are the product owner's own, copied verbatim from the app's
 * notification_text.dart (and its dates.dart helpers) rather than written here:
 * a banner has to say the same thing the app's list says, and the owner wrote
 * that wording. The app keeps its copy for the rows it draws; this one exists
 * because Android draws nothing for a data-only message once the app is not in
 * the foreground.
 *
 * The bidi isolates around a Latin run (a date, a clock) are not decoration: an
 * Arabic paragraph reorders bare digits, so 19-12-2026 came out as 2026-12-19.
 */
const LRI = '\u2066';
const PDI = '\u2069';

export type NotificationWords = { title: string; body: string };

const pick = (data: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const value = data[key];
    if (value != null && String(value).trim().length > 0) {
      // A fixture row tags its own names; a sentence is not the place for the tag.
      return String(value).replaceAll('[بيانات تجريبية]', '').trim();
    }
  }
  return '';
};

/** dd-mm-yyyy, from the ISO day the API already speaks. */
const dateOnly = (value: string): string => {
  const datePart = value.length >= 10 ? value.slice(0, 10) : value;
  const parts = datePart.split('-');
  if (parts.length !== 3) return datePart;
  if (parts[0].length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return datePart;
};

const ddMmYyyy = (value: string): string => `${LRI}${dateOnly(value)}${PDI}`;

/** `15:00` -> `3:00`, `00:20` -> `12:20`, `12:05` -> `12:05`. */
const clockTime = (time: string): string => {
  const parts = time.split(':');
  const hour = Number.parseInt(parts[0] ?? '', 10);
  if (Number.isNaN(hour)) return time;
  const minute = parts.length > 1 ? parts[1] : '00';
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}:${minute}`;
};

const partOfDay = (time: string): string => {
  const hour = Number.parseInt(time.split(':')[0] ?? '', 10) || 0;
  return hour < 12 ? 'صباحاً' : 'مساءً';
};

export const notificationText = (type: string, data: Record<string, unknown>): NotificationWords | null => {
  const customer = pick(data, ['customerName', 'customer', 'customerFullName']);
  const business = pick(data, ['businessName', 'business', 'centerName']);
  const service = pick(data, ['serviceName', 'service']);
  const branch = pick(data, ['branchName', 'branch']);
  const rawDate = pick(data, ['localDate', 'date']);
  const date = rawDate === '' ? '' : ddMmYyyy(rawDate);
  const rawTime = pick(data, ['localTime', 'time']);
  const clock = rawTime.length >= 5 ? rawTime.slice(0, 5) : rawTime;
  const time = clock === '' ? '' : `${LRI}${clockTime(clock)}${PDI}`;
  const part = clock === '' ? '' : ` ${partOfDay(clock)}`;
  const when = date === '' ? '' : `${date} الساعة ${time}${part}`;
  const at = date === '' ? `${time}${part}` : `الساعة ${time}${part}`;

  switch (type) {
    case 'booking_new': {
      const where = branch === '' ? '' : ` في ${branch}`;
      return { title: 'حجز جديد', body: `${customer} حجز ${service}${where}، ${when}` };
    }
    case 'booking_confirmed':
      return { title: 'حجزك اتأكد', body: `${business} أكد حجزك، ${when}` };
    case 'booking_rejected':
      return { title: 'الحجز مرفوض', body: `${business} رفض حجز ${service}، ${when}` };
    case 'booking_cancelled': {
      const byCustomer = String(data.cancelledBy ?? '').trim() === 'customer';
      return byCustomer
        ? { title: 'العميل لغى حجزه', body: `${customer} لغى حجز ${service}، ${when}` }
        : { title: 'الحجز اتلغى', body: `${business} لغى حجزك، ${when}` };
    }
    case 'booking_expired': {
      const where = branch === '' ? '' : ` في ${branch}`;
      const day = date === '' ? '' : ` يوم ${date}`;
      const clockPart = time === '' ? '' : ` الساعة ${time}`;
      return {
        title: 'طلب الحجز اتلغى',
        body: `المركز مردش على طلبك${where}${day}${clockPart}، فالطلب اتلغى. جرّب تحجز ميعاد تاني.`,
      };
    }
    case 'appointment_reminder': {
      const two = String(data.moment ?? '').trim() === 'h2';
      return two
        ? { title: 'فاضل ساعتين على ميعادك', body: `حجزك في ${business} ${at}` }
        : { title: 'فاضل يوم على ميعادك', body: `حجزك في ${business} بكرة ${at}` };
    }
    case 'subscription_reminder': {
      const raw = data.daysLeft ?? data.days;
      const days = typeof raw === 'number' ? Math.trunc(raw) : Number.parseInt(String(raw ?? ''), 10);
      const title = 'الاشتراك قرب يخلص';
      if (Number.isNaN(days)) return { title, body: '' };
      if (days <= 0) return { title, body: 'اشتراكك انتهى' };
      if (days === 1) return { title, body: 'فاضل يوم على انتهاء اشتراكك' };
      if (days === 2) return { title, body: 'فاضل يومين على انتهاء اشتراكك' };
      if (days <= 10) return { title, body: `فاضل ${days} أيام على انتهاء اشتراكك` };
      return { title, body: `فاضل ${days} يوم على انتهاء اشتراكك` };
    }
    default:
      return null;
  }
};
