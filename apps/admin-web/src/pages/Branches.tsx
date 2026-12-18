import { useEffect, useState } from 'react';
import { BASE, api, type Branch, errorText } from '../lib/api';
import { BRANCH_STATUS_AR, label } from '../lib/labels';

export default function BranchesPage() {
  const [rows, setRows] = useState<Branch[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.branches().then((r) => setRows(r.data)).catch((e) => setError(errorText(e)));
  }, []);

  return (
    <>
      <h2>الفروع</h2>
      <p className="sub">تظهر هنا الفروع التي يسمح لك نطاقك برؤيتها فقط.</p>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <table className="stack">
          <thead><tr><th>الفرع</th><th>الصورة</th><th>التصنيف</th><th>المدينة</th><th>التقييم</th><th>الحالة</th><th>استقبال الحجوزات</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td data-label="الفرع">{b.nameAr}</td>
                <td data-label="الصورة">
                  {b.business?.avatarUrl ? (
                    <img src={`${BASE.replace('/api', '')}${b.business.avatarUrl}`} alt="" width={34} height={34} style={{ borderRadius: 9, objectFit: 'cover' }} />
                  ) : (
                    <img src={`/vectors/categories/${b.categories?.[0]?.category.code ?? 'care'}.svg`} alt="" width={30} height={30} />
                  )}
                </td>
                <td data-label="التصنيف">
                  {b.categories && b.categories.length > 0 ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <img src={`/vectors/categories/${b.categories[0].category.code}.svg`} alt="" width={26} height={26} />
                      {b.categories[0].category.nameAr}
                    </span>
                  ) : '—'}
                </td>
                <td data-label="المدينة">{b.city}</td>
                <td data-label="التقييم">{b.ratingAverage ? `${b.ratingAverage} (${b.ratingCount})` : '—'}</td>
                <td data-label="الحالة"><span className="badge">{label(BRANCH_STATUS_AR, b.status)}</span></td>
                <td data-label="استقبال الحجوزات">{b.acceptingBookings ? 'مفتوح' : 'مغلق'}</td>
              </tr>
            ))}
            {rows.length === 0 && !error && <tr><td colSpan={7} className="hint">لا توجد بيانات</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
