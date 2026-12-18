import { useEffect, useRef, useState } from 'react';
import { api, grantStaff, listStaff, revokeStaff, type Branch, type Business, type StaffRow, errorText } from '../lib/api';

const ROLES = [
  { code: 'delegated_manager', label: 'مدير مفوض' },
  { code: 'branch_manager', label: 'مدير فرع' },
  { code: 'employee', label: 'موظف' },
];

export default function StaffPage() {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [businessId, setBusinessId] = useState('');
  const [phone, setPhone] = useState('');
  const [roleCode, setRoleCode] = useState('branch_manager');
  const [branchId, setBranchId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const staffRead = useRef(0);
  const loadStaff = async (id: string) => {
    if (!id) return;
    const read = ++staffRead.current;
    try {
      const staff = await listStaff(id);
      if (read === staffRead.current) setRows(staff);
    } catch (e) {
      if (read === staffRead.current) setError(errorText(e));
    }
  };

  useEffect(() => {
    api.businesses().then((r) => {
      setBusinesses(r.data);
      if (r.data[0]) setBusinessId(r.data[0].id);
    }).catch((e) => setError(errorText(e)));
    api.branches().then((r) => setBranches(r.data)).catch(() => undefined);
  }, []);

  useEffect(() => {
    loadStaff(businessId);
  }, [businessId]);

  const submit = async () => {
    setError(null);
    setNotice(null);
    if ((roleCode === 'branch_manager' || roleCode === 'employee') && !branchId) {
      setError(errorText(new Error('BRANCH_REQUIRED')));
      return;
    }
    try {
      await grantStaff(businessId, {
        phone,
        roleCode,
        // «كل فروع النشاط» means no branch at all, not an empty string the API
        // would reject as a malformed id.
        branchId: branchId || undefined,
      });
      setPhone('');
      setNotice('تمت إضافة الصلاحية');
      await loadStaff(businessId);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const remove = async (grantId: string) => {
    try {
      await revokeStaff(businessId, grantId);
      await loadStaff(businessId);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const businessBranches = branches.filter((b) => (b as Branch & { businessId?: string }).businessId === businessId);

  return (
    <>
      <h2>الموظفون والصلاحيات</h2>
      <p className="sub">صاحب النشاط أو المدير المفوض فقط يضيف الصلاحيات، وكل صلاحية مرتبطة بفرع أو بالنشاط كله.</p>
      {error && <p className="error">{error}</p>}
      {notice && <p className="hint">{notice}</p>}

      <div className="card">
        <div className="row">
          <div>
            <label>النشاط</label>
            <select value={businessId} onChange={(e) => {
              ++staffRead.current;
              setBusinessId(e.target.value);
              setBranchId('');
              setRows([]);
              setError(null);
              setNotice(null);
            }}>
              {businesses.map((b) => <option key={b.id} value={b.id}>{b.nameAr}</option>)}
            </select>
          </div>
          <div>
            <label>رقم هاتف الشخص</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+201000000082" dir="ltr" />
          </div>
          <div>
            <label>الدور</label>
            <select value={roleCode} onChange={(e) => setRoleCode(e.target.value)}>
              {ROLES.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
            </select>
          </div>
          <div>
            <label>الفرع</label>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">كل فروع النشاط</option>
              {businessBranches.map((b) => <option key={b.id} value={b.id}>{b.nameAr}</option>)}
            </select>
          </div>
          <button className="btn" onClick={submit} disabled={!businessId || phone.length < 7}>إضافة</button>
        </div>
        <p className="hint">الشخص لازم يكون له حساب في التطبيق الأول، وبعدها تضيفه هنا برقمه.</p>
      </div>

      <div className="card">
        <table className="stack">
          <thead><tr><th>الاسم</th><th>الهاتف</th><th>الدور</th><th>النطاق</th><th>إزالة</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td data-label="الاسم">{r.user?.fullName ?? '—'}</td>
                <td dir="ltr" data-label="الهاتف">{r.user?.phone ?? '—'}</td>
                <td data-label="الدور"><span className="badge">{r.role.nameAr}</span></td>
                <td data-label="النطاق">{r.branch?.nameAr ?? 'كل الفروع'}</td>
                <td data-label="إزالة"><button className="hint" style={{ border: 0, background: 'none', color: 'var(--error)' }} onClick={() => remove(r.id)}>إزالة</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="hint">لا يوجد موظفون بعد</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
