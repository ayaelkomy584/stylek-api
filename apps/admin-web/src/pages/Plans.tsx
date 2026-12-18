import { useEffect, useMemo, useState } from 'react';
import { api, errorText, type Plan } from '../lib/api';

type Draft = { price: string; launch: string; end: string };

/** Dates are day first everywhere in this product: what he types and reads is dd/mm/yyyy. */
const toDayFirst = (value: string | null): string => {
  if (!value) return '';
  const d = new Date(value);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${d.getFullYear()}`;
};

/** Turns dd/mm/yyyy into the YYYY-MM-DD the API stores, or null for an empty field. */
const fromDayFirst = (value: string): { ok: true; value: string | null } | { ok: false } => {
  const text = value.trim();
  if (text === '') return { ok: true, value: null };
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!m) return { ok: false };
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return { ok: false };
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const check = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.getUTCDate() !== day) return { ok: false };
  return { ok: true, value: iso };
};

/**
 * Prices are rows in the plans table, not constants: what is saved here is what
 * the API and the app read on their next request, with no deploy. The launch
 * discount is a window with an end date, so it cannot discount forever by
 * accident.
 */
export default function PlansPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, Draft>>({});

  const load = () =>
    api
      .plans()
      .then((rows) => {
        setPlans(rows);
        setDraft(
          Object.fromEntries(
            rows.map((p) => [
              p.code,
              {
                price: String(p.priceEgp),
                launch: p.launchPriceEgp != null ? String(p.launchPriceEgp) : '',
                end: toDayFirst(p.launchEndsAt),
              },
            ]),
          ),
        );
      })
      .catch((e) => setError(errorText(e)));

  useEffect(() => {
    load();
  }, []);

  const openWindow = useMemo(
    () => plans.filter((p) => p.launchPriceEgp != null && p.launchEndsAt == null),
    [plans],
  );

  const save = async (code: string) => {
    const row = draft[code];
    if (!row) return;
    const end = fromDayFirst(row.end);
    if (!end.ok) {
      // A date that cannot be read is a field problem, and that sentence is his.
      setError(errorText(new Error('VALIDATION_FAILED: bad date')));
      setDone(null);
      return;
    }
    setBusy(code);
    setError(null);
    setDone(null);
    try {
      const res = await api.updatePlan(code, {
        priceEgp: Number(row.price),
        launchPriceEgp: row.launch.trim() === '' ? null : Number(row.launch),
        launchEndsAt: end.value,
      });
      setDone(
        `تم حفظ ${res.nameAr}: ${res.priceEgp} ج${res.launchPriceEgp != null ? ` (إطلاق ${res.launchPriceEgp} ج)` : ''}` +
          `${res.launchEndsAt ? ` — العرض لحد ${toDayFirst(res.launchEndsAt)}` : ' — مفيش نهاية للعرض'}`,
      );
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <h2>الأسعار</h2>
      <p className="sub">
        الأسعار محفوظة في قاعدة البيانات، وأي تغيير هنا يظهر في التطبيق فورًا بدون إعادة نشر. «المعادل الشهري المدفوع» هو الرقم اللي يظهر في التطبيق:
        سعر الإطلاق مقسومًا على عدد الشهور، ولو مفيش سعر إطلاق أو العرض خلص يبقى السعر الكامل.
      </p>

      {openWindow.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--gold)', background: 'var(--gold-tint)' }}>
          <strong>تنبيه: عرض الإطلاق من غير تاريخ انتهاء</strong>
          <p style={{ margin: '6px 0 0' }}>
            الخصم شغال دلوقتي على {openWindow.map((p) => p.nameAr).join(' و')} من غير تاريخ نهاية، يعني هيفضل يخصم للأبد لحد ما تحدد آخر يوم.
            حدد تاريخ انتهاء العرض قبل الإطلاق. لو التاريخ عدي، التطبيق والإدارة هيورّكوا السعر الكامل تلقائيًا.
          </p>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {done && <p className="hint">{done}</p>}
      <div className="card">
        <table className="stack">
          <thead>
            <tr>
              <th>الخطة</th>
              <th>المدة</th>
              <th>السعر (ج)</th>
              <th>سعر الإطلاق (ج)</th>
              <th>آخر يوم للعرض</th>
              <th>المعادل الشهري المدفوع</th>
              <th>المعادل بالسعر الكامل</th>
              <th>الأفضل</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.code}>
                <td data-label="الخطة">{p.nameAr}</td>
                <td data-label="المدة">{p.durationMonths} شهر</td>
                <td data-label="السعر (ج)">
                  <input
                    style={{ width: 90 }}
                    value={draft[p.code]?.price ?? ''}
                    onChange={(e) => setDraft({ ...draft, [p.code]: { ...draft[p.code], price: e.target.value } })}
                  />
                </td>
                <td data-label="سعر الإطلاق (ج)">
                  <input
                    style={{ width: 90 }}
                    placeholder="بدون"
                    value={draft[p.code]?.launch ?? ''}
                    onChange={(e) => setDraft({ ...draft, [p.code]: { ...draft[p.code], launch: e.target.value } })}
                  />
                </td>
                <td data-label="آخر يوم للعرض">
                  <input
                    style={{ width: 130 }}
                    placeholder="يوم/شهر/سنة"
                    inputMode="numeric"
                    value={draft[p.code]?.end ?? ''}
                    onChange={(e) => setDraft({ ...draft, [p.code]: { ...draft[p.code], end: e.target.value } })}
                  />
                  <div className="hint" style={{ fontSize: 11 }}>
                    {draft[p.code]?.launch?.trim() === ''
                      ? 'مفيش عرض'
                      : p.launchWindowOpen
                        ? p.launchEndsAtMissing
                          ? 'مفتوح بدون نهاية'
                          : 'العرض شغال'
                        : 'العرض خلص — السعر الكامل'}
                  </div>
                </td>
                <td data-label="المعادل الشهري المدفوع">
                  <strong>{p.payableMonthlyEquivalentEgp} ج</strong>
                  <div className="hint" style={{ fontSize: 11 }}>
                    {p.launchWindowOpen ? `من ${p.payablePriceEgp} ج بعد الخصم` : 'السعر الكامل'}
                  </div>
                </td>
                <td className="hint" data-label="المعادل بالسعر الكامل">{p.monthlyEquivalentEgp} ج</td>
                <td data-label="الأفضل">{p.isBestValue ? <span className="badge gold">الأوفر</span> : ''}</td>
                <td>
                  <button
                    className="badge gold"
                    style={{ border: 0 }}
                    disabled={busy === p.code || !draft[p.code]?.price?.trim()}
                    onClick={() => save(p.code)}
                  >
                    حفظ
                  </button>
                </td>
              </tr>
            ))}
            {plans.length === 0 && !error && <tr><td colSpan={9} className="hint">لا توجد خطط</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
