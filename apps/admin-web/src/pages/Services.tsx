import { useEffect, useMemo, useState } from 'react';
import { BASE, api, errorText, type Branch, type ServiceRow } from '../lib/api';
import { printBranchCode } from '../lib/qr-sheet';

/**
 * Which services a branch shows on its public page. The toggle sends one field
 * and nothing else, so hiding a service never changes its price, its duration
 * or anything else about it.
 */
export default function ServicesPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .branches()
      .then((r) => {
        setBranches(r.data);
        if (r.data.length) setBranchId(r.data[0].id);
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  useEffect(() => {
    if (!branchId) return;
    setLoading(true);
    api
      .services(branchId)
      .then((r) => {
        setRows(r.data);
        setError(null);
      })
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, [branchId]);

  const branch = useMemo(() => branches.find((b) => b.id === branchId) ?? null, [branches, branchId]);

  const toggle = async (row: ServiceRow) => {
    setBusy(row.id);
    try {
      const updated = await api.setServiceVisibility(row.id, !row.isPublic);
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, isPublic: updated.isPublic } : r)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <h2>الخدمات</h2>
      {error && <p className="error">{error}</p>}
      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <label htmlFor="branch">الفرع</label>
        <select id="branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.nameAr}
            </option>
          ))}
        </select>
        {branch && (
          <button
            className="badge gold"
            style={{ border: 0 }}
            onClick={() =>
              printBranchCode({
                apiBase: BASE,
                businessName: branch.business?.nameAr ?? '',
                branchName: branch.nameAr,
                branchId: branch.id,
              })
            }
          >
            اطبع كود الفرع
          </button>
        )}
      </div>

      <div className="card">
        <table className="stack">
          <thead>
            <tr>
              <th>الخدمة</th>
              <th>السعر</th>
              <th>صفحة المركز</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={r.isPublic ? undefined : { opacity: 0.55 }}>
                <td data-label="الخدمة">{r.nameAr}</td>
                <td data-label="السعر">{r.priceEgp == null ? '' : `${r.priceEgp} جنيه`}</td>
                <td data-label="صفحة المركز">
                  <button
                    className={r.isPublic ? 'badge gold' : 'badge'}
                    style={{ border: 0, cursor: busy === r.id ? 'progress' : 'pointer' }}
                    disabled={busy === r.id}
                    aria-pressed={r.isPublic}
                    onClick={() => toggle(r)}
                  >
                    {r.isPublic ? 'ظاهرة في صفحة المركز' : 'مخفية من صفحة المركز'}
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !loading && !error && (
              <tr>
                <td colSpan={3} className="hint">
                  لا توجد بيانات
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
