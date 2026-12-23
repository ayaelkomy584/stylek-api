import { useEffect, useState } from 'react';
import { api, errorText, setToken } from '../lib/api';
import { BrandLockup } from '../components/BrandLockup';

const DEMO_ACCOUNTS = [
  { phone: '+201000000001', label: 'دخول تجريبي كمسؤول المنصة' },
  { phone: '+201000000003', label: 'دخول تجريبي كصاحب نشاط' },
];


/** The app's shape: eleven digits starting 01, sent as +20 and nine more. */
const toE164 = (raw: string) => {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('0')) return `+20${digits.slice(1)}`;
  if (digits.startsWith('20')) return `+${digits}`;
  return `+20${digits}`;
};
const EGYPT_MOBILE = /^\+201\d{9}$/;
/** The same sentence the API and the app use, so one mistake gets one answer. */
const PHONE_INVALID = 'الرقم مش مظبوط. اكتبه زي 01012345678.';

export default function LoginPage({ onSignedIn }: { onSignedIn: () => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [channel, setChannel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Asked of the API, not the build: the buttons exist only while the demo route
  // is actually enabled on this deployment.
  const [demoEnabled, setDemoEnabled] = useState(false);

  useEffect(() => {
    api
      .config()
      .then((c) => {
        setDemoEnabled(c.demoLogin);
        // The demo phone is only pre-filled while the demo route exists.
        if (c.demoLogin) setPhone('+201000000001');
      })
      .catch(() => setDemoEnabled(false));
  }, []);

  const request = async () => {
    setBusy(true);
    setError(null);
    if (!EGYPT_MOBILE.test(toE164(phone))) {
      setError(PHONE_INVALID);
      setBusy(false);
      return;
    }
    try {
      const res = await api.requestOtp(toE164(phone));
      setChannel(res.channel);
      setDevCode(res.devCode ?? null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    if (!EGYPT_MOBILE.test(toE164(phone))) {
      setError(PHONE_INVALID);
      setBusy(false);
      return;
    }
    try {
      const res = await api.verifyOtp(toE164(phone), code);
      setToken(res.accessToken);
      onSignedIn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const demo = async (demoPhone: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.demoLogin(demoPhone);
      setToken(res.accessToken);
      onSignedIn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login card">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: 'var(--ink)', marginBottom: 8 }}>
        <BrandLockup height={30} />
        <div style={{ color: 'var(--gold)', fontSize: 13, marginTop: 6 }}>ستايلك</div>
      </div>
      <h2 style={{ color: 'var(--ink)', marginTop: 0 }}>ستايلك | لوحة إدارة المنصة</h2>

      {demoEnabled && (
        <div style={{ marginBottom: 18 }}>
          <p className="sub" style={{ marginTop: 0 }}>نسخة تجريبية: ادخل بضغطة واحدة.</p>
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.phone}
              className="btn"
              style={{ width: '100%', marginBottom: 8 }}
              onClick={() => demo(account.phone)}
              disabled={busy}
            >
              {account.label}
            </button>
          ))}
          <div style={{ borderTop: '1px solid var(--line)', margin: '16px 0' }} />
        </div>
      )}

      <p className="sub">الدخول برقم الهاتف ورمز التحقق.</p>
      <label>رقم الهاتف</label>
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        dir="ltr"
        inputMode="tel"
        placeholder="01012345678"
        style={{ width: '100%' }}
      />
      <p className="hint">01012345678</p>
      <div style={{ height: 12 }} />
      <button className="btn ghost" onClick={request} disabled={busy}>أرسل الرمز</button>
      {channel && <p className="hint">قناة الإرسال: {channel}</p>}
      {devCode && <p className="hint">رمز التطوير: <b dir="ltr">{devCode}</b></p>}
      <div style={{ height: 12 }} />
      <label>الرمز</label>
      <input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" style={{ width: '100%' }} />
      <div style={{ height: 12 }} />
      <button className="btn" onClick={verify} disabled={busy || code.length < 4}>دخول</button>
      {error && <p className="error">{error}</p>}
      {demoEnabled && (
        <p className="hint">حسابات تجريبية: ‎+201000000001 مسؤول المنصة، ‎+201000000003 صاحب نشاط.</p>
      )}
      <p
        className="hint"
        style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--line)', textAlign: 'center' }}
      >
        ستايلك، منصة حجز مواعيد الصالونات. الدخول للمصرّح لهم فقط.
      </p>
    </div>
  );
}
