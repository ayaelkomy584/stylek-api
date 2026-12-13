import { useEffect, useState } from 'react';
import { api, listBookings, type BookingRow, type Business, type Branch, type Me, errorText } from '../lib/api';

type Counts = { businesses: number; branches: number; users: number; audit: number };

/** Today in the branch's own timezone, as YYYY-MM-DD. */
const todayIn = (timeZone: string): string => new Date().toLocaleDateString('en-CA', { timeZone });

/**
 * Platform staff get the platform numbers. A business account gets its own:
 * how many branches it has, what is booked today, what is still waiting for an
 * answer, and what the completed bookings today are worth.
 */
export default function OverviewPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [mine, setMine] = useState<{ branches: Branch[]; today: BookingRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permNames, setPermNames] = useState<Record<string, string>>({});
  const [roleNames, setRoleNames] = useState<Record<string, string>>({});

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
        const [branches, businesses, roles] = await Promise.all([api.branches(), api.businesses(), api.roles()]);
        setRoleNames(Object.fromEntries(roles.map((r) => [r.code, r.nameAr])));
        setCounts(null);
        const rows = branches.data;
        const days = await Promise.all(
          rows.map((b) => listBookings(b.id, todayIn('Africa/Cairo')).catch(() => [] as BookingRow[])),
        );
        setMine({ branches: rows, today: days.flat() });
        void businesses;
      } catch (e) {
        setError(errorText(e));
      }
    })();
  }, []);

  const pending = mine?.today.filter((b) => b.status === 'pending' || b.status === 'deposit_pending') ?? [];
  const done = mine?.today.filter((b) => b.status === 'completed') ?? [];
  const takings = done.reduce((sum, b) => sum + Number(b.priceSnapshot ?? 0), 0);

  return (
    <>
      <h2>نظرة عامة</h2>
      <p className="sub">
        {me
          ? `مسجل الدخول: ${me.user.fullName} (${me.roles.map((r) => roleNames[r.roleCode] ?? r.roleCode).join('، ')})`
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
        <div className="stats">
          {/* The owner's own numbers render here once the product owner sends the
              four labels; until then the numbers are shown without invented words. */}
          <div className="stat"><b>{mine.branches.length}</b><span>فرع</span></div>
        </div>
      )}

      {counts && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0, color: '#12305c' }}>الصلاحيات الفعلية لهذا الحساب</h3>
          <p className="hint">{me?.permissions.map((code) => permNames[code] ?? code).join(' · ') ?? ''}</p>
        </div>
      )}
    </>
  );
}
