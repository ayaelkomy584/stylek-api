import { useEffect, useState } from 'react';
import { api, errorText, type Plan } from '../lib/api';

/**
 * Prices are rows in the plans table, not constants: what is saved here is what
 * the API and the app read on their next request, with no deploy.
 */
export default function PlansPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, { price: string; launch: string }>>({});

  const load = () =>
    api
      .plans()
      .then((rows) => {
        setPlans(rows);
        setDraft(
          Object.fromEntries(
            rows.map((p) => [p.code, { price: String(p.priceEgp), launch: p.isLaunchOffer && p.launchPriceEgp != null ? String(p.launchPriceEgp) : '' }]),
          ),
        );
      })
      .catch((e) => setError(errorText(e)));

  useEffect(() => {
    load();
  }, []);

  const save = async (code: string) => {
    const row = draft[code];
    if (!row) return;
    setBusy(code);
    setError(null);
    setDone(null);
    try {
      const res = await api.updatePlan(code, {
        priceEgp: Number(row.price),
        launchPriceEgp: row.launch.trim() === '' ? null : Number(row.launch),
      });
      setDone(`تم حفظ ${res.nameAr}: ${res.priceEgp} ج${res.launchPriceEgp != null ? ` (إطلاق ${res.launchPriceEgp} ج)` : ''}`);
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
        سعر الإطلاق مقسومًا على عدد الشهور، ولو مفيش سعر إطلاق يبقى السعر الكامل.
      </p>
      {error && <p className="error">{error}</p>}
      {done && <p className="hint">{done}</p>}
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>الخطة</th>
              <th>المدة</th>
              <th>السعر (ج)</th>
              <th>سعر الإطلاق (ج)</th>
              <th>المعادل الشهري المدفوع</th>
              <th>المعادل بالسعر الكامل</th>
              <th>الأفضل</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.code}>
                <td>{p.nameAr}</td>
                <td>{p.durationMonths} شهر</td>
                <td>
                  <input
                    style={{ width: 90 }}
                    value={draft[p.code]?.price ?? ''}
                    onChange={(e) => setDraft({ ...draft, [p.code]: { ...draft[p.code], price: e.target.value } })}
                  />
                </td>
                <td>
                  <input
                    style={{ width: 90 }}
                    placeholder="بدون"
                    value={draft[p.code]?.launch ?? ''}
                    onChange={(e) => setDraft({ ...draft, [p.code]: { ...draft[p.code], launch: e.target.value } })}
                  />
                </td>
                <td>
                  <strong>{p.payableMonthlyEquivalentEgp} ج</strong>
                  <div className="hint" style={{ fontSize: 11 }}>
                    {p.launchPriceEgp != null ? `من ${p.payablePriceEgp} ج بعد الخصم` : 'السعر الكامل'}
                  </div>
                </td>
                <td className="hint">{p.monthlyEquivalentEgp} ج</td>
                <td>{p.isBestValue ? <span className="badge gold">الأفضل</span> : ''}</td>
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
            {plans.length === 0 && !error && <tr><td colSpan={8} className="hint">لا توجد خطط</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
