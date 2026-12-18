import { useEffect, useState } from 'react';
import { BUSINESS_STATUS_AR, label } from '../lib/labels';
import {
  BASE,
  api,
  deleteBusinessAvatar,
  reviewBusiness,
  uploadBusinessAvatar,
  type Business,
  type BusinessSubscription,
  type Plan,
  errorText,
} from '../lib/api';

const SUB_LABEL: Record<string, string> = {
  none: 'بدون اشتراك',
  trialing: 'تجربة',
  active: 'مفعّل',
  expired: 'منتهي',
  cancelled: 'ملغي',
  grace: 'سماح',
};

const ROUTE_LABEL: { value: 'bank_transfer' | 'wallet' | 'cash' | 'other'; label: string }[] = [
  { value: 'bank_transfer', label: 'تحويل بنكي' },
  { value: 'wallet', label: 'محفظة إلكترونية' },
  { value: 'cash', label: 'كاش' },
  { value: 'other', label: 'أخرى' },
];

type ReviewAction = { decision: 'approved' | 'needs_info' | 'rejected'; label: string; gold?: boolean };

/**
 * What can be done to a business from the state it is in. An approved one has no
 * actions left: the status column already says «مقبول».
 */
export function reviewActions(status: string): ReviewAction[] {
  const approve: ReviewAction = { decision: 'approved', label: 'اعتماد', gold: true };
  const askMore: ReviewAction = { decision: 'needs_info', label: 'استكمال' };
  const reject: ReviewAction = { decision: 'rejected', label: 'رفض' };
  switch (status) {
    case 'approved':
      return [];
    case 'pending_review':
      return [approve, askMore, reject];
    case 'needs_info':
      return [approve, reject];
    case 'rejected':
      return [approve, askMore];
    case 'suspended':
      return [approve];
    default:
      return [approve, reject];
  }
}

export default function BusinessesPage() {
  const [rows, setRows] = useState<Business[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subs, setSubs] = useState<Record<string, BusinessSubscription>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ planCode: string; paymentRoute: 'bank_transfer' | 'wallet' | 'cash' | 'other'; paymentReference: string }>({
    planCode: '',
    paymentRoute: 'wallet',
    paymentReference: '',
  });
  const [done, setDone] = useState<string | null>(null);
  const [subsFailed, setSubsFailed] = useState(false);

  const load = () =>
    api
      .businesses()
      .then(async (r) => {
        setRows(r.data);
        const entries = await Promise.all(
          r.data.map((b) => api.businessSubscription(b.id).then((sub) => [b.id, sub] as const).catch(() => null)),
        );
        const good = entries.filter((e): e is readonly [string, BusinessSubscription] => e != null);
        setSubs(Object.fromEntries(good));
        // A failed subscription call is not «بدون اشتراك»: say the data did not
        // load instead of telling the operator a paying business has no plan.
        setSubsFailed(good.length !== r.data.length);
      })
      .catch((e) => setError(errorText(e)));

  useEffect(() => {
    load();
    api.plans().then(setPlans).catch(() => setPlans([]));
  }, []);

  const openActivate = (id: string) => {
    setOpenId(openId === id ? null : id);
    setDone(null);
    setForm({ planCode: plans[0]?.code ?? '', paymentRoute: 'wallet', paymentReference: '' });
  };

  const onActivate = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await api.activateBusinessSubscription(id, form);
      setDone(`تم التفعيل: ${res.planCode} حتى ${res.endsAt ? new Date(res.endsAt).toLocaleDateString('ar-EG') : '-'}`);
      setOpenId(null);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const onPick = async (id: string, file: File | null) => {
    if (!file) return;
    setBusyId(id);
    setError(null);
    try {
      await uploadBusinessAvatar(id, file);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const onReview = async (id: string, decision: 'approved' | 'rejected' | 'needs_info') => {
    setBusyId(id);
    setError(null);
    try {
      await reviewBusiness(id, decision, decision === 'needs_info' ? 'يرجى استكمال بيانات الموقع والمواعيد' : undefined);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const onRemove = async (id: string) => {
    setBusyId(id);
    try {
      await deleteBusinessAvatar(id);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <h2>الأنشطة</h2>
      <p className="sub">كل نشاط يبدأ في حالة «قيد المراجعة» حتى تعتمده إدارة المنصة.</p>
      {error && <p className="error">{error}</p>}
      {subsFailed && <p className="error">{errorText(new Error('NETWORK'))}</p>}
      {done && <p className="hint">{done}</p>}
      <div className="card">
        <table className="stack stack">
          <thead><tr><th>الصورة</th><th>الاسم</th><th>الهاتف</th><th>الحالة</th><th>الاشتراك</th><th>الفروع</th><th>المراجعة</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td data-label="الصورة">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {b.avatarUrl ? (
                      <img src={`${BASE.replace('/api', '')}${b.avatarUrl}`} alt="" width={40} height={40} style={{ borderRadius: 10, objectFit: 'cover' }} />
                    ) : (
                      <img src="/vectors/categories/care.svg" alt="" width={36} height={36} />
                    )}
                    <label className="hint" style={{ cursor: 'pointer', margin: 0 }}>
                      {b.avatarUrl ? 'استبدال' : 'إضافة'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: 'none' }}
                        disabled={busyId === b.id}
                        onChange={(e) => onPick(b.id, e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {b.avatarUrl && (
                      <button className="hint" style={{ border: 0, background: 'none', color: 'var(--error)' }} onClick={() => onRemove(b.id)} disabled={busyId === b.id}>
                        حذف
                      </button>
                    )}
                  </div>
                </td>
                <td data-label="الاسم">{b.nameAr}</td>
                <td data-label="الهاتف" dir="ltr">{b.phone}</td>
                <td data-label="الحالة"><span className={b.status === 'approved' ? 'badge gold' : 'badge'}>{label(BUSINESS_STATUS_AR, b.status)}</span></td>
                <td data-label="الاشتراك">
                  {(() => {
                    const sub = subs[b.id];
                    const status = sub?.status;
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className={status === 'active' ? 'badge gold' : 'badge'}>
                          {status ? SUB_LABEL[status] ?? status : '—'}
                          {sub?.daysLeft != null ? ` · ${sub.daysLeft} يوم` : ''}
                        </span>
                        {sub?.plan && <span className="hint">{sub.plan.nameAr}</span>}
                        <button className="hint" style={{ border: 0, background: 'none', color: 'var(--gold-text)' }} onClick={() => openActivate(b.id)} disabled={busyId === b.id}>
                          تفعيل بعد التحويل
                        </button>
                        {openId === b.id && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 190 }}>
                            <select value={form.planCode} onChange={(e) => setForm({ ...form, planCode: e.target.value })}>
                              {plans.map((p) => (
                                <option key={p.code} value={p.code}>
                                  {p.nameAr} · {p.payableMonthlyEquivalentEgp} ج/شهر{p.isBestValue ? ' (الأفضل)' : ''}
                                </option>
                              ))}
                            </select>
                            <select value={form.paymentRoute} onChange={(e) => setForm({ ...form, paymentRoute: e.target.value as typeof form.paymentRoute })}>
                              {ROUTE_LABEL.map((r) => (
                                <option key={r.value} value={r.value}>{r.label}</option>
                              ))}
                            </select>
                            <input
                              placeholder="رقم مرجع التحويل"
                              value={form.paymentReference}
                              onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
                            />
                            <button
                              className="badge gold"
                              style={{ border: 0 }}
                              disabled={busyId === b.id || !form.planCode || form.paymentReference.trim().length < 3}
                              onClick={() => onActivate(b.id)}
                            >
                              تأكيد التفعيل
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </td>
                <td data-label="الفروع">{b._count?.branches ?? 0}</td>
                <td data-label="المراجعة">
                  {/* Only the actions that make sense from this state, so an
                      approved row never offers اعتماد again and nobody presses
                      it twice wondering whether the first press landed. */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {reviewActions(b.status).map((action) => (
                      <button
                        key={action.decision}
                        className={action.gold ? 'badge gold' : 'badge'}
                        style={{ border: 0 }}
                        disabled={busyId === b.id}
                        onClick={() => onReview(b.id, action.decision)}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !error && <tr><td colSpan={7} className="hint">لا توجد بيانات</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
