import { useEffect, useRef, useState } from 'react';
import { api, bookingAction, callNext, listBookings, listQueue, type BookingRow, type Branch, type QueueRow, errorText } from '../lib/api';
import { formatDateTime } from '../lib/format';

const STATUS_LABEL: Record<string, string> = {
  pending: 'بانتظار الموافقة',
  deposit_pending: 'مستني عربون',
  confirmed: 'مؤكد',
  approaching: 'دوره قريب',
  in_service: 'جاري الخدمة',
  completed: 'انتهى',
  cancelled: 'ملغي',
  rejected: 'مرفوض',
  no_show: 'لم يحضر',
  expired: 'انتهت مهلته',
};

const ACTIONS: Record<string, { action: 'confirm' | 'reject' | 'approaching' | 'start' | 'complete' | 'no-show'; label: string }[]> = {
  pending: [
    { action: 'confirm', label: 'تأكيد' },
    { action: 'reject', label: 'رفض' },
  ],
  confirmed: [
    { action: 'approaching', label: 'دوره قريب' },
    { action: 'start', label: 'بدأ' },
    { action: 'no-show', label: 'لم يحضر' },
  ],
  approaching: [
    { action: 'start', label: 'بدأ' },
    { action: 'no-show', label: 'لم يحضر' },
  ],
  in_service: [{ action: 'complete', label: 'انتهى' }],
};

export default function BookingsPage({ focus, onFocusDone }: { focus: { bookingId: string; branchId: string } | null; onFocusDone: () => void }) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [queue, setQueue] = useState<{ entries: QueueRow[]; waiting: number; estimatedWaitMinutes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const writePending = useRef(false);
  const queueRead = useRef(0);

  const load = async (id: string) => {
    if (!id) return;
    const read = ++queueRead.current;
    setQueue(null);
    try {
      const [bookings, q] = await Promise.all([listBookings(id), listQueue(id)]);
      if (read !== queueRead.current) return;
      setRows(bookings);
      setQueue(q);
    } catch (e) {
      if (read === queueRead.current) setError(errorText(e));
    }
  };

  useEffect(() => {
    api.branches().then((r) => {
      setBranches(r.data);
      // Arriving from the overview: open the branch that booking belongs to.
      const wanted = focus?.branchId && r.data.some((b) => b.id === focus.branchId) ? focus.branchId : r.data[0]?.id;
      if (wanted) setBranchId(wanted);
    }).catch((e) => setError(errorText(e)));
  }, []);

  // The booking that was clicked on the overview is scrolled to and outlined.
  const focusedRow = useRef<HTMLTableRowElement | null>(null);
  useEffect(() => {
    if (focus && focusedRow.current) {
      focusedRow.current.scrollIntoView({ block: 'center' });
      // The outline stays so the eye lands on the row that was clicked.
    }
  }, [rows, focus]);

  useEffect(() => {
    load(branchId);
  }, [branchId]);

  const act = async (bookingId: string, action: 'confirm' | 'reject' | 'approaching' | 'start' | 'complete' | 'no-show') => {
    if (writePending.current) return;
    writePending.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await bookingAction(bookingId, action, action === 'reject' ? 'غير متاح' : undefined);
      setNotice('تم تحديث الحجز');
      await load(branchId);
    } catch (e) {
      setError(errorText(e));
    } finally {
      writePending.current = false;
      setBusy(false);
    }
  };

  const next = async () => {
    if (!branchId || !queue?.waiting || writePending.current) return;
    writePending.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = (await callNext(branchId)) as { ticketNumber: number };
      setNotice(`تم نداء رقم ${res.ticketNumber}`);
      await load(branchId);
    } catch (e) {
      await load(branchId);
      setError(errorText(e));
    } finally {
      writePending.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <h2>الحجوزات والانتظار</h2>
      <p className="sub">الطلب المعلق بيحجز مكانه مؤقتاً، ولو انتهت مهلته بيخرج من الحساب تلقائياً.</p>
      {error && <p className="error">{error}</p>}
      {notice && <p className="hint">{notice}</p>}

      <div className="card">
        <div className="row">
          <div>
            <label>الفرع</label>
            <select value={branchId} disabled={busy} onChange={(e) => {
              ++queueRead.current;
              setRows([]);
              setQueue(null);
              setError(null);
              setNotice(null);
              setBranchId(e.target.value);
            }}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.nameAr}</option>)}
            </select>
          </div>
          <button className="btn ghost" disabled={busy} onClick={() => load(branchId)}>تحديث</button>
          {queue && <span className="hint">في الانتظار: {queue.waiting} • الوقت المتوقع: {queue.estimatedWaitMinutes} دقيقة (تقدير)</span>}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0, color: 'var(--ink)' }}>قائمة الانتظار اليوم</h3>
        <div className="row" style={{ marginBottom: 10 }}>
          <button className="btn" disabled={busy || !queue?.waiting} onClick={next}>نادِ التالي</button>
        </div>
        <table className="stack">
          <thead><tr><th>الرقم</th><th>الخدمة</th><th>الموظف</th><th>الحالة</th></tr></thead>
          <tbody>
            {queue?.entries.map((entry) => (
              <tr key={entry.id}>
                <td data-label="الرقم">{entry.ticketNumber}</td>
                <td data-label="الخدمة">{entry.booking?.service.nameAr ?? '—'}</td>
                <td data-label="الموظف">{entry.employee?.user?.fullName ?? 'بدون تحديد'}</td>
                <td data-label="الحالة"><span className="badge">{entry.status === 'done' ? STATUS_LABEL.completed : entry.status}</span></td>
              </tr>
            ))}
            {(queue?.entries.length ?? 0) === 0 && <tr><td colSpan={4} className="hint">لا أحد في الانتظار</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0, color: 'var(--ink)' }}>الحجوزات</h3>
        <table className="stack">
          <thead><tr><th>الموعد</th><th>العميل</th><th>الخدمة</th><th>الموظف</th><th>النوع</th><th>الحالة</th><th>إجراء</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr
                key={b.id}
                ref={focus?.bookingId === b.id ? focusedRow : undefined}
                className={focus?.bookingId === b.id ? 'focused' : ''}
              >
                <td dir="ltr" data-label="الموعد">{b.scheduledAt ? formatDateTime(b.scheduledAt) : 'دور'}</td>
                <td data-label="العميل">
                  {b.customer?.fullName ?? '—'}
                  {b.customer?.phone ? (
                    <span dir="ltr" style={{ display: 'block', fontSize: 12, opacity: 0.7 }}>{b.customer.phone}</span>
                  ) : null}
                </td>
                <td data-label="الخدمة">{b.service.nameAr}</td>
                <td data-label="الموظف">{b.employee?.user?.fullName ?? 'تلقائي'}</td>
                <td data-label="النوع">{b.type === 'queue' ? 'دور' : 'موعد'}</td>
                <td data-label="الحالة"><span className="badge">{STATUS_LABEL[b.status] ?? b.status}</span></td>
                <td data-label="إجراء">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(ACTIONS[b.status] ?? []).map((a) => (
                      <button key={a.action} className="badge gold" style={{ border: 0 }} disabled={busy || !queue} onClick={() => act(b.id, a.action)}>{a.label}</button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="hint">لا حجوزات بعد</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
