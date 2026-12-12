import { useEffect, useState } from 'react';
import { BASE, api, deleteBusinessAvatar, reviewBusiness, uploadBusinessAvatar, type Business, errorText } from '../lib/api';

export default function BusinessesPage() {
  const [rows, setRows] = useState<Business[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => api.businesses().then((r) => setRows(r.data)).catch((e) => setError(errorText(e)));

  useEffect(() => {
    load();
  }, []);

  const onPick = async (id: string, file: File | null) => {
    if (!file) return;
    setBusyId(id);
    setError(null);
    try {
      await uploadBusinessAvatar(id, file);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const onReview = async (id: string, decision: 'approved' | 'rejected' | 'needs_info') => {
    setBusyId(id);
    setError(null);
    try {
      await reviewBusiness(id, decision, decision === 'needs_info' ? 'يرجى استكمال بيانات الموقع والمواعيد' : undefined);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const onRemove = async (id: string) => {
    setBusyId(id);
    try {
      await deleteBusinessAvatar(id);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <h2>الأنشطة</h2>
      <p className="sub">كل نشاط يبدأ في حالة «قيد المراجعة» حتى تعتمده إدارة المنصة.</p>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <table>
          <thead><tr><th>الصورة</th><th>الاسم</th><th>الهاتف</th><th>الحالة</th><th>الفروع</th><th>المراجعة</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {b.avatarUrl ? (
                      <img src={`${BASE.replace('/api', '')}${b.avatarUrl}`} alt="" width={40} height={40} style={{ borderRadius: 10, objectFit: 'cover' }} />
                    ) : (
                      <img src="/vectors/categories/care.svg" alt="" width={36} height={36} />
                    )}
                    <label className="hint" style={{ cursor: 'pointer', margin: 0 }}>
                      {b.avatarUrl ? 'استبدال' : 'إضافة'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: 'none' }}
                        disabled={busyId === b.id}
                        onChange={(e) => onPick(b.id, e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {b.avatarUrl && (
                      <button className="hint" style={{ border: 0, background: 'none', color: '#a42121' }} onClick={() => onRemove(b.id)} disabled={busyId === b.id}>
                        حذف
                      </button>
                    )}
                  </div>
                </td>
                <td>{b.nameAr}</td>
                <td dir="ltr">{b.phone}</td>
                <td><span className={b.status === 'approved' ? 'badge gold' : 'badge'}>{b.status}</span></td>
                <td>{b._count?.branches ?? 0}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="badge gold" style={{ border: 0 }} disabled={busyId === b.id} onClick={() => onReview(b.id, 'approved')}>اعتماد</button>
                    <button className="badge" style={{ border: 0 }} disabled={busyId === b.id} onClick={() => onReview(b.id, 'needs_info')}>استكمال</button>
                    <button className="badge" style={{ border: 0 }} disabled={busyId === b.id} onClick={() => onReview(b.id, 'rejected')}>رفض</button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !error && <tr><td colSpan={6} className="hint">لا توجد بيانات</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
