import { useEffect, useState } from 'react';
import { api, type Me, errorText } from '../lib/api';

export default function OverviewPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [counts, setCounts] = useState<{ businesses: number; branches: number; users: number; audit: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [profile, businesses, branches, users, audit] = await Promise.all([
          api.me(), api.businesses(), api.branches(), api.users(), api.audit(),
        ]);
        setMe(profile);
        setCounts({ businesses: businesses.total, branches: branches.total, users: users.total, audit: audit.total });
      } catch (e) {
        setError(errorText(e));
      }
    })();
  }, []);

  return (
    <>
      <h2>نظرة عامة</h2>
      <p className="sub">{me ? `مسجل الدخول: ${me.user.fullName} (${me.roles.map((r) => r.roleCode).join(', ')})` : 'جارٍ التحميل...'}</p>
      {error && <p className="error">{error}</p>}
      {counts && (
        <div className="stats">
          <div className="stat"><b>{counts.businesses}</b><span>نشاط</span></div>
          <div className="stat"><b>{counts.branches}</b><span>فرع</span></div>
          <div className="stat"><b>{counts.users}</b><span>مستخدم</span></div>
        </div>
      )}
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0, color: '#12305c' }}>الصلاحيات الفعلية لهذا الحساب</h3>
        <p className="hint">{me?.permissions.join(' · ') ?? ''}</p>
      </div>
    </>
  );
}
