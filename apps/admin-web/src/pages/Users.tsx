import { useEffect, useState } from 'react';
import { BASE, api, errorText } from '../lib/api';
import { USER_STATUS_AR, label } from '../lib/labels';

type UserRow = { id: string; fullName: string; phone: string; status: string; avatarUrl: string | null };

export default function UsersPage() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.users().then((r) => setRows(r.data)).catch((e) => setError(errorText(e)));
  }, []);

  return (
    <>
      <h2>المستخدمون</h2>
      <p className="sub">هذه الصفحة متاحة لموظفي المنصة فقط، والخادم يرفضها لأي حساب آخر.</p>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <table className="stack">
          <thead><tr><th>الصورة</th><th>الاسم</th><th>الهاتف</th><th>الحالة</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td data-label="الصورة">
                  {u.avatarUrl ? (
                    <img src={`${BASE.replace('/api', '')}${u.avatarUrl}`} alt="" width={34} height={34} style={{ borderRadius: '50%', objectFit: 'cover' }} />
                  ) : (
                    <span className="badge" style={{ width: 34, height: 34, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      {u.fullName.replace('[بيانات تجريبية]', '').trim().charAt(0)}
                    </span>
                  )}
                </td>
                <td data-label="الاسم">{u.fullName}</td><td dir="ltr" data-label="الهاتف">{u.phone}</td><td data-label="الحالة"><span className="badge">{label(USER_STATUS_AR, u.status)}</span></td>
              </tr>
            ))}
            {rows.length === 0 && !error && <tr><td colSpan={4} className="hint">لا توجد بيانات</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
