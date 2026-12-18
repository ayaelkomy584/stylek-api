import { useEffect, useState } from 'react';
import { api, listBookings, listBookingsRange, type BookingRow, type Branch, type Me, errorText } from '../lib/api';

type Counts = { businesses: number; branches: number; users: number; audit: number };

/** Today in the branch's own timezone, as YYYY-MM-DD. */
const todayIn = (timeZone: string): string => new Date().toLocaleDateString('en-CA', { timeZone });

/** The API's YYYY-MM-DD day as the panel's day-first dd/mm/yyyy. */
const dayFirst = (isoDay: string | null | undefined): string =>
  isoDay ? isoDay.split('-').reverse().join('/') : '';

/**
 * Platform staff get the platform numbers. A business account gets its own:
 * how many branches it has, what is booked today, what is still waiting for an
 * answer, and what the completed bookings today are worth.
 */
export default function OverviewPage({ onOpenBooking }: { onOpenBooking: (bookingId: string, branchId: string) => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [mine, setMine] = useState<{ branches: Branch[]; today: BookingRow[]; month: BookingRow[]; waiting: BookingRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permNames, setPermNames] = useState<Record<string, string>>({});
  const [roleNames, setRoleNames] = useState<Record<string, string>>({});
  // The takings caveat is shown on the first visit only, then never again.
  const [noteOpen, setNoteOpen] = useState(false);
  // Only roles the panel has an Arabic name for are shown; a bare code like
  // business_owner is never printed at the owner.
  const roleLabel = me
    ? me.roles.map((r) => roleNames[r.roleCode]).filter(Boolean).join('، ')
    : '';

  useEffect(() => {
    (async () => {
      try {
        const profile = await api.me();
        setMe(profile);
        const isPlatform = profile.roles.some((r) => r.scope === 'platform' || r.roleCode.startsWith('platform'));

        if (isPlatform) {
          const [businesses, branches, users, audit, perms, roles] = await Promise.all([
            api.businesses(),
            api.branches(),
            api.users(),
            api.audit(),
            api.permissions(),
            api.roles(),
          ]);
          setPermNames(Object.fromEntries(perms.map((p) => [p.code, p.nameAr])));
          setRoleNames(Object.fromEntries(roles.map((r) => [r.code, r.nameAr])));
          setCounts({ businesses: businesses.total, branches: branches.total, users: users.total, audit: audit.total });
          return;
        }

        // A business account: only its own branches and only today's bookings.
        // The platform lists (businesses, roles) refuse a business account, so
        // they are not called here at all.
        const branches = await api.branches();
        setCounts(null);
        const rows = branches.data;
        const today = todayIn('Africa/Cairo');
        const monthStart = `${today.slice(0, 7)}-01`;
        const horizon = new Date(`${today}T00:00:00`);
        horizon.setDate(horizon.getDate() + 60);
        const horizonDay = horizon.toISOString().slice(0, 10);
        const [days, months, waiting] = await Promise.all([
          Promise.all(rows.map((b) => listBookings(b.id, today, 'appointment').catch(() => [] as BookingRow[]))),
          Promise.all(rows.map((b) => listBookingsRange(b.id, monthStart, today).catch(() => [] as BookingRow[]))),
          Promise.all(
            rows.map((b) =>
              Promise.all([
                listBookingsRange(b.id, today, horizonDay, 'pending').catch(() => [] as BookingRow[]),
                listBookingsRange(b.id, today, horizonDay, 'deposit_pending').catch(() => [] as BookingRow[]),
              ]).then(([p, d]) => [...p, ...d]),
            ),
          ),
        ]);
        setMine({ branches: rows, today: days.flat(), month: months.flat(), waiting: waiting.flat() });
        try {
          if (!localStorage.getItem('stylek.overview.takingsNoteSeen')) {
            setNoteOpen(true);
            localStorage.setItem('stylek.overview.takingsNoteSeen', '1');
          }
        } catch {
          setNoteOpen(true);
        }
      } catch (e) {
        setError(errorText(e));
      }
    })();
  }, []);

  const pending = mine?.today.filter((b) => b.status === 'pending' || b.status === 'deposit_pending') ?? [];
  const doneToday = mine?.today.filter((b) => b.status === 'completed') ?? [];
  const doneMonth = mine?.month.filter((b) => b.status === 'completed') ?? [];
  const takingsToday = doneToday.reduce((sum, b) => sum + Number(b.priceSnapshot ?? 0), 0);
  const takingsMonth = doneMonth.reduce((sum, b) => sum + Number(b.priceSnapshot ?? 0), 0);
  const dead = new Set(['cancelled', 'rejected', 'expired', 'no_show']);
  const nextToday = (mine?.today ?? [])
    .filter((b) => !dead.has(b.status) && b.scheduledAt)
    .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)))
    .slice(0, 5);
  const waiting = [...(mine?.waiting ?? [])].sort((a, b) =>
    String(a.scheduledAt ?? a.createdAt).localeCompare(String(b.scheduledAt ?? b.createdAt)),
  ).slice(0, 5);

  return (
    <>
      <h2>نظرة عامة</h2>
      <p className="sub">
        {me
          ? `مسجل الدخول: ${me.user.fullName}${roleLabel ? ` (${roleLabel})` : ''}`
          : 'جارٍ التحميل...'}
      </p>
      {error && <p className="error">{error}</p>}

      {counts && (
        <div className="stats">
          <div className="stat"><b>{counts.businesses}</b><span>نشاط</span></div>
          <div className="stat"><b>{counts.branches}</b><span>فرع</span></div>
          <div className="stat"><b>{counts.users}</b><span>مستخدم</span></div>
        </div>
      )}

      {mine && (
        <>
          <div className="stats stats-5">
            <div className="stat"><b>{mine.branches.length}</b><span>الفروع</span></div>
            <div className="stat"><b>{mine.today.length}</b><span>حجوزات النهاردة</span></div>
            <div className="stat"><b>{waiting.length}</b><span>مستنية موافقة</span></div>
            <div className="stat"><b>{takingsToday} ج</b><span>مبيعات النهاردة</span></div>
            <div className="stat"><b>{takingsMonth} ج</b><span>مبيعات الشهر</span></div>
          </div>
          {noteOpen && (
            <p className="hint" style={{ marginTop: 8 }}>
              الرقم بيحسب الحجوزات اللي اتقفلت بس، وبسعر وقت الحجز.
            </p>
          )}

          <div className="card" style={{ marginTop: 16 }}>
            <h3>حجوزات النهاردة</h3>
            {nextToday.length === 0 && <p className="hint">مفيش حجوزات النهاردة.</p>}
            {nextToday.map((b) => (
              <button key={b.id} className="rowlink" onClick={() => onOpenBooking(b.id, b.branch.id)}>
                <b dir="ltr">{b.localTime ?? ''}</b>
                <span>{b.customer?.fullName ?? '—'}</span>
                <span>{b.service?.nameAr ?? ''}</span>
              </button>
            ))}
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h3>مستنية موافقة</h3>
            {waiting.length === 0 && <p className="hint">مفيش طلبات مستنية.</p>}
            {waiting.map((b) => (
              <button key={b.id} className="rowlink" onClick={() => onOpenBooking(b.id, b.branch.id)}>
                <b dir="ltr">{dayFirst(b.localDate)} {b.localTime ?? ''}</b>
                <span>{b.customer?.fullName ?? '—'}</span>
                <span>{b.service?.nameAr ?? ''}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {counts && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0, color: 'var(--ink)' }}>الصلاحيات الفعلية لهذا الحساب</h3>
          <p className="hint">{me?.permissions.map((code) => permNames[code] ?? code).join(' · ') ?? ''}</p>
        </div>
      )}
    </>
  );
}
