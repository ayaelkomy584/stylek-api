import { useEffect, useState } from 'react';
import { api, type AuditRow, errorText } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { ENTITY_AR, ENTITY_REMOVED_AR, auditSentence } from '../lib/labels';

export default function AuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.audit().then((r) => setRows(r.data)).catch((e) => setError(errorText(e)));
  }, []);

  return (
    <>
      <h2>سجل العمليات</h2>
      <p className="sub">كل تغيير يُسجَّل مع الفاعل والكيان والوقت، داخل نفس معاملة الحفظ.</p>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <table className="stack">
          <thead><tr><th>الوقت</th><th>العملية</th><th>الحساب</th><th>العنوان</th><th>الكيان</th><th>المعرّف</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td dir="ltr" data-label="الوقت">{formatDateTime(r.createdAt)}</td>
                <td data-label="العملية">
                  {auditSentence(r.action, r.before, r.after)}
                  {typeof r.after?.reason === 'string' && (
                    <span className="hint" dir="ltr">
                      {' (' + r.after.reason + ')'}
                    </span>
                  )}
                </td>
                <td dir="ltr" data-label="الحساب">{r.actorPhone ?? '—'}</td>
                <td dir="ltr" data-label="العنوان">{r.ip ?? '—'}</td>
                <td data-label="الكيان">{ENTITY_AR[r.entityType] ?? r.entityType}</td>
                <td dir="ltr" style={{ fontSize: 12 }} data-label="المعرّف">
                  {r.entityMissing ? <span style={{ direction: 'rtl' }}>{ENTITY_REMOVED_AR[r.entityType] ?? '—'}</span> : (r.entityId?.slice(0, 8) ?? '—')}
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
