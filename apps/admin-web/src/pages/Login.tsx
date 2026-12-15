import { useEffect, useState } from 'react';
import { api, errorText, setToken } from '../lib/api';

const DEMO_ACCOUNTS = [
  { phone: '+201000000001', label: 'دخول تجريبي كمسؤول المنصة' },
  { phone: '+201000000003', label: 'دخول تجريبي كصاحب نشاط' },
];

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
    try {
      const res = await api.requestOtp(phone);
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
    try {
      const res = await api.verifyOtp(phone, code);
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
      <div style={{ textAlign: 'center', marginBottom: 8 }}>
        <img src="/vectors/brand/stylek-lockup.svg" alt="STYLEK" height={34} style={{ maxWidth: '100%' }} />
        <div style={{ color: '#C89A52', fontSize: 13, marginTop: 4 }}>ستايلك</div>
      </div>
      <h2 style={{ color: '#4B3024', marginTop: 0 }}>ستايلك | لوحة إدارة المنصة</h2>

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
          <div style={{ borderTop: '1px solid #e6ebf2', margin: '16px 0' }} />
        </div>
      )}

      <p className="sub">أو الدخول برقم الهاتف ورمز التحقق.</p>
      <label>رقم الهاتف</label>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" style={{ width: '100%' }} />
      <div style={{ height: 12 }} />
      <button className="btn ghost" onClick={request} disabled={busy}>أرسل الرمز</button>
      {channel && <p className="hint">قناة الإرسال: {channel}</p>}
      {devCode && <p className="hint">رمز التطوير: <b dir="ltr">{devCode}</b></p>}
      <div style={{ height: 12 }} />
      <label>الرمز</label>
      <input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" style={{ width: '100%' }} />
      <div style={{ height: 12 }} />
      <button className="btn ghost" onClick={verify} disabled={busy || code.length < 4}>دخول</button>
      {error && <p className="error">{error}</p>}
      {demoEnabled && (
        <p className="hint">حسابات تجريبية: ‎+201000000001 مسؤول المنصة، ‎+201000000003 صاحب نشاط.</p>
      )}
      <p
        className="hint"
        style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid #e6ebf2', textAlign: 'center' }}
      >
        ستايلك، منصة حجز مواعيد الصالونات. الدخول للمصرّح لهم فقط.
      </p>
    </div>
  );
}
