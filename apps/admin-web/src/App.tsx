import { useState } from 'react';
import { hasToken } from './lib/api';
import LoginPage from './pages/Login';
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

type Tab = 'overview' | 'businesses' | 'branches' | 'bookings' | 'staff' | 'preview' | 'users' | 'plans' | 'ads' | 'audit';

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'نظرة عامة' },
  { key: 'businesses', label: 'الأنشطة' },
  { key: 'branches', label: 'الفروع' },
  { key: 'bookings', label: 'الحجوزات' },
  { key: 'staff', label: 'الموظفون' },
  { key: 'preview', label: 'معاينة العميل' },
  { key: 'users', label: 'المستخدمون' },
  { key: 'plans', label: 'الأسعار' },
  { key: 'ads', label: 'الإعلانات' },
  { key: 'audit', label: 'سجل العمليات' },
];

export default function App() {
  const [signedIn, setSignedIn] = useState(hasToken());
  const [tab, setTab] = useState<Tab>('overview');

  if (!signedIn) return <LoginPage onSignedIn={() => setSignedIn(true)} />;

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>ستايلك</h1>
        <p>لوحة إدارة المنصة</p>
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </aside>
      <main className="main">
        {tab === 'overview' && <OverviewPage />}
        {tab === 'businesses' && <BusinessesPage />}
        {tab === 'branches' && <BranchesPage />}
        {tab === 'staff' && <StaffPage />}
        {tab === 'bookings' && <BookingsPage />}
        {tab === 'preview' && <PreviewPage />}
        {tab === 'users' && <UsersPage />}
        {tab === 'plans' && <PlansPage />}
        {tab === 'ads' && <AdsPage />}
        {tab === 'audit' && <AuditPage />}
      </main>
    </div>
  );
}
