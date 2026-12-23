import { useEffect, useState } from 'react';
import { api, hasToken } from './lib/api';
import LoginPage from './pages/Login';
import { BrandMark } from './components/BrandLockup';
import BusinessesPage from './pages/Businesses';
import BranchesPage from './pages/Branches';
import UsersPage from './pages/Users';
import AuditPage from './pages/Audit';
import StaffPage from './pages/Staff';
import PreviewPage from './pages/Preview';
import BookingsPage from './pages/Bookings';
import OverviewPage from './pages/Overview';
import PlansPage from './pages/Plans';
import AdsPage from './pages/Ads';
import ServicesPage from './pages/Services';

type Tab = 'overview' | 'businesses' | 'branches' | 'services' | 'bookings' | 'staff' | 'preview' | 'users' | 'plans' | 'ads' | 'audit';

/**
 * Each tab names the permission it needs, so an account only sees the screens it
 * can actually use. A branch manager has no business in الأسعار or الإعلانات.
 */
const TABS: { key: Tab; label: string; permission: string | null }[] = [
  { key: 'overview', label: 'نظرة عامة', permission: null },
  { key: 'businesses', label: 'الأنشطة', permission: 'business.read' },
  { key: 'branches', label: 'الفروع', permission: 'branch.read' },
  { key: 'services', label: 'الخدمات', permission: 'service.read' },
  { key: 'bookings', label: 'الحجوزات', permission: 'booking.read' },
  { key: 'staff', label: 'الموظفون', permission: 'user.manage' },
  { key: 'preview', label: 'معاينة العميل', permission: 'business.read' },
  { key: 'users', label: 'المستخدمون', permission: 'user.read' },
  { key: 'plans', label: 'الأسعار', permission: 'subscription.read' },
  { key: 'ads', label: 'الإعلانات', permission: 'platform.read' },
  { key: 'audit', label: 'سجل العمليات', permission: 'audit.read' },
];

export default function App() {
  const [signedIn, setSignedIn] = useState(hasToken());
  const [tab, setTab] = useState<Tab>('overview');
  const [permissions, setPermissions] = useState<string[] | null>(null);
  // Set when the overview list sends you to one booking on الحجوزات.
  const [focus, setFocus] = useState<{ bookingId: string; branchId: string } | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    api
      .me()
      .then((me) => setPermissions(me.permissions))
      .catch(() => setPermissions([]));
  }, [signedIn]);

  if (!signedIn) return <LoginPage onSignedIn={() => setSignedIn(true)} />;

  // Until the profile arrives, show only what every account can open.
  const visible = TABS.filter((t) => t.permission == null || (permissions ?? []).includes(t.permission));

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <BrandMark height={20} />
          <h1>ستايلك</h1>
        </div>
        <p>لوحة إدارة المنصة</p>
        {visible.map((t) => (
          <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </aside>
      <main className="main">
        {tab === 'overview' && (
          <OverviewPage
            onOpenBooking={(bookingId, branchId) => {
              setFocus({ bookingId, branchId });
              setTab('bookings');
            }}
          />
        )}
        {tab === 'businesses' && <BusinessesPage />}
        {tab === 'branches' && <BranchesPage />}
        {tab === 'services' && <ServicesPage />}
        {tab === 'staff' && <StaffPage />}
        {tab === 'bookings' && <BookingsPage focus={focus} onFocusDone={() => setFocus(null)} />}
        {tab === 'preview' && <PreviewPage />}
        {tab === 'users' && <UsersPage />}
        {tab === 'plans' && <PlansPage />}
        {tab === 'ads' && <AdsPage />}
        {tab === 'audit' && <AuditPage />}
      </main>
    </div>
  );
}
