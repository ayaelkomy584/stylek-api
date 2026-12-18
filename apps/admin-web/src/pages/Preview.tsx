import { useEffect, useState } from 'react';
import { BASE, errorText } from '../lib/api';

type PublicBranch = {
  id: string;
  nameAr: string;
  businessName: string | null;
  avatarUrl: string | null;
  city: string;
  area: string | null;
  ratingAverage: number | null;
  ratingCount: number;
  minPriceEgp: number | null;
  acceptingBookings: boolean;
  distanceKm: number | null;
  categories: { code: string; nameAr: string }[];
};

const SORTS = [
  { value: 'nearest', label: 'الأقرب' },
  { value: 'rating', label: 'الأعلى تقييماً' },
  { value: 'price', label: 'الأقل سعراً' },
  { value: 'newest', label: 'الأحدث' },
];

/// What a customer sees in the app, rendered from the same public endpoints.
export default function PreviewPage() {
  const [rows, setRows] = useState<PublicBranch[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('rating');
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    setError(null);
    const params = new URLSearchParams({ limit: '20', sort });
    if (q.trim()) params.set('q', q.trim());
    if (available) params.set('acceptingNow', 'true');
    try {
      const res = await fetch(`${BASE}/public/branches?${params.toString()}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.code ? `${body.error.code}: ${body.error.message}` : `HTTP ${res.status}`);
      setRows(body.data ?? []);
      setTotal(body.total ?? 0);
    } catch (e) {
      setError(errorText(e));
    }
  };

  useEffect(() => {
    search();
  }, []);

  return (
    <>
      <h2>معاينة العميل</h2>
      <p className="sub">نفس ما يراه العميل في التطبيق، من نفس المسارات العامة. لا يظهر هنا إلا نشاط معتمد وفرع نشط.</p>

      <div className="card">
        <div className="row">
          <div>
            <label>بحث</label>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم محل أو خدمة" />
          </div>
          <div>
            <label>الترتيب</label>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label>متاح الآن</label>
            <select value={available ? 'yes' : 'no'} onChange={(e) => setAvailable(e.target.value === 'yes')}>
              <option value="no">الكل</option>
              <option value="yes">المتاح فقط</option>
            </select>
          </div>
          <button className="btn" onClick={search}>اعرض</button>
          <span className="hint">{total > 0 ? `${total} نتيجة` : 'مفيش نتايج. جرب تدور باسم تاني.'}</span>
        </div>
        {error && <p className="error">{error}</p>}
      </div>

      <div className="card">
        <table className="stack">
          <thead><tr><th>الفرع</th><th>النشاط</th><th>المدينة</th><th>التقييم</th><th>أقل سعر</th><th>الحالة</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td data-label="الفرع">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    {b.avatarUrl ? (
                      <img src={`${BASE.replace('/api', '')}${b.avatarUrl}`} alt="" width={34} height={34} style={{ borderRadius: 9, objectFit: 'cover' }} />
                    ) : (
                      <img src={`/vectors/categories/${b.categories[0]?.code ?? 'care'}.svg`} alt="" width={30} height={30} />
                    )}
                    {b.nameAr}
                  </span>
                </td>
                <td data-label="النشاط">{b.businessName ?? '—'}</td>
                <td data-label="المدينة">{b.city}{b.area ? ` - ${b.area}` : ''}</td>
                <td data-label="التقييم">{b.ratingAverage ? `${b.ratingAverage} (${b.ratingCount})` : '—'}</td>
                <td data-label="أقل سعر">{b.minPriceEgp ? `${b.minPriceEgp} جنيه` : '—'}</td>
                <td data-label="الحالة">{b.acceptingBookings ? <span className="badge gold">متاح</span> : <span className="badge">مغلق</span>}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="hint">لا نتائج</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
