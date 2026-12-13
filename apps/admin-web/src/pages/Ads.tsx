import { useEffect, useState } from 'react';
import { api, errorText, uploadAdImage, type AdRow, type Business } from '../lib/api';

/** Dates are day first everywhere in this product: what he types and reads is dd/mm/yyyy. */
const toDayFirst = (value: string | null): string => {
  if (!value) return '';
  const d = new Date(value);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

/** A start day begins at 00:00 Cairo, an end day finishes at 23:59:59 Cairo. */
const toIso = (value: string, edge: 'start' | 'end'): string | null => {
  const text = value.trim();
  if (!text) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const check = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.getUTCDate() !== day) return null;
  return `${iso}T${edge === 'start' ? '00:00:00' : '23:59:59'}+02:00`;
};

/** The four state words he gave for the admin list. */
const STATE_AR: Record<AdRow['state'], string> = {
  running: 'شغال',
  scheduled: 'مجدول',
  finished: 'خلص',
  off: 'مقفول',
};

type Draft = { title: string; body: string; start: string; end: string; sort: string; businessId: string; isActive: boolean };

const emptyDraft = (): Draft => ({ title: '', body: '', start: '', end: '', sort: '0', businessId: '', isActive: true });

const draftFrom = (row: AdRow): Draft => ({
  title: row.titleAr,
  body: row.bodyAr ?? '',
  start: toDayFirst(row.startsAt),
  end: toDayFirst(row.endsAt),
  sort: String(row.sortOrder),
  businessId: row.business?.id ?? '',
  isActive: row.isActive,
});

/** Platform announcements: a card strip the app shows when it opens, to any account. */
export default function AdsPage() {
  const [rows, setRows] = useState<AdRow[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [fresh, setFresh] = useState<Draft>(emptyDraft());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newImage, setNewImage] = useState<File | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = () =>
    Promise.all([api.ads(), api.businesses()])
      .then(([ads, list]) => {
        setRows(ads.data);
        setBusinesses(list.data);
        setDrafts(Object.fromEntries(ads.data.map((row) => [row.id, draftFrom(row)])));
      })
      .catch((e) => setError(errorText(e)));

  useEffect(() => {
    load();
  }, []);

  const save = async (id: string) => {
    const row = drafts[id];
    if (!row) return;
    const startsAt = toIso(row.start, 'start');
    const endsAt = toIso(row.end, 'end');
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      setError('تاريخ النهاية لازم يكون بعد تاريخ البداية.');
      return;
    }
    setBusy(id);
    setError(null);
    setDone(null);
    try {
      if (!startsAt || !endsAt) return;
      await api.updateAd(id, {
        titleAr: row.title,
        bodyAr: row.body || null,
        startsAt,
        endsAt,
        sortOrder: Number(row.sort) || 0,
        isActive: row.isActive,
        businessId: row.businessId || null,
      });
      setDone('الإعلان اتحفظ.');
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    const startsAt = toIso(fresh.start, 'start');
    const endsAt = toIso(fresh.end, 'end');
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      setError('تاريخ النهاية لازم يكون بعد تاريخ البداية.');
      return;
    }
    setBusy('new');
    setError(null);
    setDone(null);
    try {
      if (!startsAt || !endsAt) return;
      const created = await api.createAd({
        titleAr: fresh.title,
        bodyAr: fresh.body || null,
        startsAt,
        endsAt,
        sortOrder: Number(fresh.sort) || 0,
        isActive: fresh.isActive,
        businessId: fresh.businessId || null,
      });
      if (newImage) {
        await uploadAdImage(created.id, newImage);
        setNewImage(null);
      }
      setFresh(emptyDraft());
      setDone('الإعلان اتحفظ.');
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const upload = async (id: string, file: File | null) => {
    if (!file) return;
    setBusy(id);
    setError(null);
    setDone(null);
    try {
      await uploadAdImage(id, file);
      setDone('الإعلان اتحفظ.');
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setConfirmId(null);
    setBusy(id);
    setError(null);
    setDone(null);
    try {
      await api.deleteAd(id);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const venueSelect = (value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ maxWidth: 130 }}>
      <option value="">من غير مركز</option>
      {businesses.map((b) => (
        <option key={b.id} value={b.id}>
          {b.nameAr}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <h2>الإعلانات</h2>
      {confirmId && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 20,
            padding: 16,
          }}
          onClick={() => setConfirmId(null)}
        >
          <div
            className="card"
            style={{ width: 380, maxWidth: '100%', margin: 0, padding: 24, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <p style={{ margin: '0 0 20px', fontWeight: 700, fontSize: 17, color: '#12305c' }}>تحذف الإعلان؟</p>
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn" style={{ flex: 1, padding: '10px 0', background: '#a42121', color: '#fff', border: 0, borderRadius: 8 }} onClick={() => remove(confirmId)}>
                حذف
              </button>
              <button className="btn" style={{ flex: 1, padding: '10px 0', background: '#e8eef7', color: '#12305c', border: 0, borderRadius: 8 }} onClick={() => setConfirmId(null)}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}


      {error && <p className="error">{error}</p>}
      {done && <p className="hint">{done}</p>}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>إعلان جديد</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <label>
            العنوان
            <br />
            <input value={fresh.title} onChange={(e) => setFresh({ ...fresh, title: e.target.value })} style={{ width: 220 }} />
          </label>
          <label>
            نص الإعلان
            <br />
            <input value={fresh.body} onChange={(e) => setFresh({ ...fresh, body: e.target.value })} style={{ width: 260 }} />
          </label>
          <label>
            يبدأ في
            <br />
            <input
              value={fresh.start}
              placeholder="يوم/شهر/سنة"
              inputMode="numeric"
              onChange={(e) => setFresh({ ...fresh, start: e.target.value })}
              style={{ width: 130 }}
            />
          </label>
          <label>
            ينتهي في
            <br />
            <input
              value={fresh.end}
              placeholder="يوم/شهر/سنة"
              inputMode="numeric"
              onChange={(e) => setFresh({ ...fresh, end: e.target.value })}
              style={{ width: 130 }}
            />
          </label>
          <label>
            الترتيب
            <br />
            <input
              value={fresh.sort}
              onChange={(e) => setFresh({ ...fresh, sort: e.target.value })}
              style={{ width: 70 }}
            />
          </label>
          <label>
            المركز
            <br />
            {venueSelect(fresh.businessId, (v) => setFresh({ ...fresh, businessId: v }))}
          </label>
          <label>
            مفعّل
            <br />
            <input type="checkbox" checked={fresh.isActive} onChange={(e) => setFresh({ ...fresh, isActive: e.target.checked })} />
          </label>
          <label>
            الصورة
            <br />
            <label className="badge" style={{ display: 'inline-block', cursor: 'pointer' }}>
              الصورة
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => setNewImage(e.target.files?.[0] ?? null)}
              />
            </label>
            {newImage && <span className="hint" style={{ marginInlineStart: 6 }}>{newImage.name}</span>}
            {newImage && (
              <button className="badge" style={{ border: 0, marginInlineStart: 6 }} onClick={() => setNewImage(null)}>
                حذف
              </button>
            )}
          </label>
          <button className="badge gold" style={{ border: 0 }} disabled={busy === 'new'} onClick={create}>
            إعلان جديد
          </button>
        </div>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>العنوان</th>
              <th>نص الإعلان</th>
              <th>يبدأ في</th>
              <th>ينتهي في</th>
              <th>الترتيب</th>
              <th>المركز</th>
              <th>مفعّل</th>
              <th>الحالة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const draft = drafts[row.id] ?? draftFrom(row);
              const set = (patch: Partial<Draft>) => setDrafts({ ...drafts, [row.id]: { ...draft, ...patch } });
              return (
                <tr key={row.id}>
                  <td>
                    <input value={draft.title} onChange={(e) => set({ title: e.target.value })} style={{ width: 130 }} />
                  </td>
                  <td>
                    <input value={draft.body} onChange={(e) => set({ body: e.target.value })} style={{ width: 150 }} />
                  </td>
                  <td>
                    <input
                      value={draft.start}
                      placeholder="يوم/شهر/سنة"
                      inputMode="numeric"
                      onChange={(e) => set({ start: e.target.value })}
                      style={{ width: 100 }}
                    />
                  </td>
                  <td>
                    <input
                      value={draft.end}
                      placeholder="يوم/شهر/سنة"
                      inputMode="numeric"
                      onChange={(e) => set({ end: e.target.value })}
                      style={{ width: 100 }}
                    />
                  </td>
                  <td>
                    <input value={draft.sort} onChange={(e) => set({ sort: e.target.value })} style={{ width: 45 }} />
                  </td>
                  <td>{venueSelect(draft.businessId, (v) => set({ businessId: v }))}</td>
                  <td>
                    <input type="checkbox" checked={draft.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
                  </td>
                  <td>{STATE_AR[row.state]}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <label className="badge" style={{ display: 'inline-block', cursor: 'pointer', marginInlineEnd: 6 }}>
                      الصورة
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => upload(row.id, e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {row.imageUrl ? (
                      <a href={row.imageUrl} target="_blank" rel="noreferrer" className="hint" style={{ marginInlineEnd: 6 }}>
                        الصورة
                      </a>
                    ) : null}
                    <button className="badge gold" style={{ border: 0 }} disabled={busy === row.id} onClick={() => save(row.id)}>
                      حفظ
                    </button>
                    <button
                      className="badge"
                      style={{ border: 0, marginInlineStart: 6 }}
                      disabled={busy === row.id}
                      onClick={() => setConfirmId(row.id)}
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={9} className="hint">
                  مفيش إعلانات لسه.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
