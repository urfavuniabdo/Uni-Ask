import React, { useEffect, useMemo, useState } from 'react';
import { Building2, FolderTree, Plus, RefreshCw, Tag, Trash2, Pencil, FolderPlus } from 'lucide-react';
import { taxonomyApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, ConfirmModal, EmptyState, Field, Modal, PageHeader, SkeletonRows, Switch, Tabs, useToast } from '../components/ui';
import type { CategoryDto, DepartmentDto } from '../types';

const COLORS = ['#0e6b5c', '#c06b3e', '#3d7f8f', '#b08a3e', '#a34d63', '#2f7d63', '#8a6f4d', '#4d6b82', '#6b7f5e'];

export default function Categories() {
  const toast = useToast();
  const { hasPerm } = useAuth();
  const [tab, setTab] = useState('categories');
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [tags, setTags] = useState<{ id: string; name: string; color: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [catModal, setCatModal] = useState(false);
  const [catEdit, setCatEdit] = useState<CategoryDto | null>(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', parentId: '', color: '#0e6b5c', icon: '', weight: '1', sortOrder: '0', isActive: true, customFieldsJson: '' });
  const [catDel, setCatDel] = useState<CategoryDto | null>(null);

  const [depModal, setDepModal] = useState(false);
  const [depEdit, setDepEdit] = useState<DepartmentDto | null>(null);
  const [depForm, setDepForm] = useState({ name: '', code: '', description: '', isActive: true });
  const [depDel, setDepDel] = useState<DepartmentDto | null>(null);

  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [c, d, t] = await Promise.all([taxonomyApi.categories(), taxonomyApi.departments(), taxonomyApi.tags().catch(() => [])]);
      setCategories(c); setDepartments(d); setTags(t);
    } catch (e: any) { setError(e?.message || 'فشل تحميل البيانات'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const roots = useMemo(() => categories.filter(c => !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ar')), [categories]);
  const childrenOf = (id: string) => categories.filter(c => c.parentId === id).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ar'));

  const openCatCreate = (parentId?: string) => {
    setCatEdit(null);
    setCatForm({ name: '', description: '', parentId: parentId || '', color: parentId ? '#c06b3e' : '#0e6b5c', icon: '', weight: '1', sortOrder: '0', isActive: true, customFieldsJson: '' });
    setCatModal(true);
  };
  const openCatEdit = (c: CategoryDto) => {
    setCatEdit(c);
    setCatForm({ name: c.name, description: c.description || '', parentId: c.parentId || '', color: c.color || '#0e6b5c', icon: c.icon || '', weight: String(c.weight), sortOrder: String(c.sortOrder), isActive: c.isActive, customFieldsJson: c.customFieldsJson || '' });
    setCatModal(true);
  };
  const saveCat = async () => {
    if (!catForm.name.trim()) { toast.error('اسم التصنيف مطلوب'); return; }
    if (catForm.customFieldsJson.trim()) {
      try { JSON.parse(catForm.customFieldsJson); } catch { toast.error('الحقول المخصصة يجب أن تكون JSON صالحًا'); return; }
    }
    setBusy(true);
    try {
      const body = {
        name: catForm.name.trim(), description: catForm.description || null, parentId: catForm.parentId || null,
        color: catForm.color, icon: catForm.icon || null, weight: Number(catForm.weight) || 1, sortOrder: Number(catForm.sortOrder) || 0,
        isActive: catForm.isActive, customFieldsJson: catForm.customFieldsJson.trim() || null,
      };
      if (catEdit) await taxonomyApi.updateCategory(catEdit.id, body); else await taxonomyApi.createCategory(body);
      toast.success(catEdit ? 'تم تحديث التصنيف' : 'تم إنشاء التصنيف');
      setCatModal(false); await load();
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
    finally { setBusy(false); }
  };
  const doDeleteCat = async () => {
    if (!catDel) return;
    setBusy(true);
    try { await taxonomyApi.deleteCategory(catDel.id); toast.success('تم حذف التصنيف'); setCatDel(null); await load(); }
    catch (e: any) { toast.error(e?.message || 'فشل الحذف'); }
    finally { setBusy(false); }
  };

  const openDepCreate = () => { setDepEdit(null); setDepForm({ name: '', code: '', description: '', isActive: true }); setDepModal(true); };
  const openDepEdit = (d: DepartmentDto) => { setDepEdit(d); setDepForm({ name: d.name, code: d.code || '', description: d.description || '', isActive: d.isActive }); setDepModal(true); };
  const saveDep = async () => {
    if (!depForm.name.trim()) { toast.error('اسم الإدارة مطلوب'); return; }
    setBusy(true);
    try {
      const body = { name: depForm.name.trim(), code: depForm.code.trim() || null, description: depForm.description || null, isActive: depForm.isActive };
      if (depEdit) await taxonomyApi.updateDepartment(depEdit.id, body); else await taxonomyApi.createDepartment(body);
      toast.success(depEdit ? 'تم تحديث الإدارة' : 'تم إنشاء الإدارة');
      setDepModal(false); await load();
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
    finally { setBusy(false); }
  };
  const doDeleteDep = async () => {
    if (!depDel) return;
    setBusy(true);
    try { await taxonomyApi.deleteDepartment(depDel.id); toast.success('تم حذف الإدارة'); setDepDel(null); await load(); }
    catch (e: any) { toast.error(e?.message || 'فشل الحذف'); }
    finally { setBusy(false); }
  };

  const canManageCats = hasPerm('categories.manage');
  const canManageDeps = hasPerm('departments.manage');

  const node = (c: CategoryDto, depth: number): React.ReactNode => {
    const kids = childrenOf(c.id);
    return (
      <React.Fragment key={c.id}>
        <div className="card card-pad" style={{ padding: '11px 14px', marginBottom: 8, marginInlineStart: depth * 24, borderInlineStart: `4px solid ${c.color || 'var(--brand)'}` }}>
          <div className="row-wrap">
            <span className="dot" style={{ background: c.color || 'var(--brand)', width: 11, height: 11 }} />
            <b style={{ fontSize: '0.94rem' }}>{c.name}</b>
            {!c.isActive && <Badge color="red">معطل</Badge>}
            {c.weight !== 1 && <Badge color="purple">وزن التحليل {c.weight}</Badge>}
            <Badge color="blue">{c.questionCount} سؤال</Badge>
            {kids.length > 0 && <Badge>{kids.length} تصنيف فرعي</Badge>}
            <div style={{ marginInlineStart: 'auto' }} className="row">
              {canManageCats && <>
                <button className="btn btn-ghost btn-sm" onClick={() => openCatCreate(c.id)} title="إضافة تصنيف فرعي"><FolderPlus size={14} />فرعي</button>
                <button className="btn btn-outline btn-sm btn-icon" onClick={() => openCatEdit(c)} title="تعديل"><Pencil size={14} /></button>
                <button className="btn btn-danger-soft btn-sm btn-icon" onClick={() => setCatDel(c)} title="حذف"><Trash2 size={14} /></button>
              </>}
            </div>
          </div>
          {c.description && <div className="text-sm muted" style={{ marginTop: 3 }}>{c.description}</div>}
        </div>
        {kids.map(k => node(k, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <>
      <PageHeader title="التصنيفات والإدارات" icon={<FolderTree size={22} />} sub="هيكل التصنيف الهرمي للأسئلة، الإدارات التنظيمية، والوسوم التحليلية"
        actions={<>
          <button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button>
          {tab === 'categories' && canManageCats && <button className="btn btn-primary" onClick={() => openCatCreate()}><Plus size={16} />تصنيف رئيسي</button>}
          {tab === 'departments' && canManageDeps && <button className="btn btn-primary" onClick={openDepCreate}><Plus size={16} />إدارة جديدة</button>}
        </>} />

      {error && <Alert kind="error">{error}</Alert>}

      <Tabs active={tab} onChange={setTab} tabs={[
        { key: 'categories', label: `التصنيفات (${categories.length})`, icon: <FolderTree size={15} /> },
        { key: 'departments', label: `الإدارات (${departments.length})`, icon: <Building2 size={15} /> },
        { key: 'tags', label: `الوسوم (${tags.length})`, icon: <Tag size={15} /> },
      ]} />

      {loading ? <SkeletonRows rows={5} /> : tab === 'categories' ? (
        roots.length === 0 ? <div className="card"><EmptyState icon={<FolderTree size={26} />} title="لا توجد تصنيفات بعد" text="أنشئ تصنيفات رئيسية ثم فرعية لتنظيم الأسئلة والتحليلات حسب المجال التنظيمي." action={canManageCats ? <button className="btn btn-primary mt-2" onClick={() => openCatCreate()}><Plus size={16} />إنشاء تصنيف</button> : undefined} /></div>
          : <>{roots.map(r => node(r, 0))}
            <Alert kind="info">يمكن ربط كل سؤال بتصنيف رئيسي واحد وعدة تصنيفات ثانوية ووسوم متعددة. وزن التحليل يرفع تأثير التصنيف في مؤشرات المشكلات والأولويات.</Alert></>
      ) : tab === 'departments' ? (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>الإدارة</th><th>الكود</th><th>الوصف</th><th>المشاركون</th><th>الحالة</th><th></th></tr></thead>
              <tbody>
                {departments.map(d => (
                  <tr key={d.id}>
                    <td className="fw-bold">{d.name}</td>
                    <td><span className="mono">{d.code || '—'}</span></td>
                    <td className="text-sm muted">{d.description || '—'}</td>
                    <td className="num">{d.participantCount}</td>
                    <td>{d.isActive ? <Badge color="green">نشطة</Badge> : <Badge color="red">معطلة</Badge>}</td>
                    <td><div className="actions">
                      {canManageDeps && <>
                        <button className="btn btn-outline btn-sm btn-icon" onClick={() => openDepEdit(d)} title="تعديل"><Pencil size={14} /></button>
                        <button className="btn btn-danger-soft btn-sm btn-icon" onClick={() => setDepDel(d)} title="حذف"><Trash2 size={14} /></button>
                      </>}
                    </div></td>
                  </tr>
                ))}
                {departments.length === 0 && <tr><td colSpan={6} className="table-empty">لا توجد إدارات بعد.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card card-pad">
          {tags.length === 0 ? <EmptyState icon={<Tag size={26} />} title="لا توجد وسوم بعد" text="تُنشأ الوسوم تلقائيًا عند إضافة وسوم للأسئلة من بنك الأسئلة أو منشئ النماذج أو الاستيراد الذكي." /> : (
            <div className="row-wrap">{tags.map(t => <span key={t.id} className="badge blue" style={{ padding: '6px 12px', fontSize: '0.8rem' }}><Tag size={12} />{t.name}</span>)}</div>
          )}
        </div>
      )}

      {/* Category modal */}
      <Modal open={catModal} title={catEdit ? `تعديل التصنيف: ${catEdit.name}` : 'تصنيف جديد'} icon={<FolderTree size={18} />} onClose={() => setCatModal(false)} size="wide"
        footer={<><button className="btn btn-outline" onClick={() => setCatModal(false)} disabled={busy}>إلغاء</button><button className="btn btn-primary" onClick={saveCat} disabled={busy}>{busy && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}حفظ</button></>}>
        <div className="form-grid">
          <Field label="اسم التصنيف" required><input className="input" value={catForm.name} onChange={e => setCatForm({ ...catForm, name: e.target.value })} /></Field>
          <Field label="التصنيف الأب" hint="اتركه فارغًا لتصنيف رئيسي">
            <select className="select" value={catForm.parentId} onChange={e => setCatForm({ ...catForm, parentId: e.target.value })}>
              <option value="">— تصنيف رئيسي —</option>
              {categories.filter(c => c.id !== catEdit?.id && !c.parentId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="الوصف" className="span-2"><textarea className="textarea" style={{ minHeight: 64 }} value={catForm.description} onChange={e => setCatForm({ ...catForm, description: e.target.value })} /></Field>
          <div className="field"><label>اللون</label><div className="row-wrap">{COLORS.map(c => <button key={c} type="button" onClick={() => setCatForm({ ...catForm, color: c })} style={{ width: 28, height: 28, borderRadius: '50%', background: c, border: catForm.color === c ? '3px solid var(--ink)' : '2px solid transparent', cursor: 'pointer' }} aria-label={c} />)}</div></div>
          <Field label="الأيقونة (اختياري)" hint="اسم أيقونة أو رمز نصي"><input className="input" value={catForm.icon} onChange={e => setCatForm({ ...catForm, icon: e.target.value })} placeholder="مثال: headset" /></Field>
          <Field label="وزن التحليل" hint="أعلى = تأثير أكبر في مؤشرات المشكلات (افتراضي 1)"><input className="input" type="number" min={0.1} step={0.1} value={catForm.weight} onChange={e => setCatForm({ ...catForm, weight: e.target.value })} dir="ltr" /></Field>
          <Field label="ترتيب العرض"><input className="input" type="number" value={catForm.sortOrder} onChange={e => setCatForm({ ...catForm, sortOrder: e.target.value })} dir="ltr" /></Field>
          <Field label="الحقول المخصصة (JSON)" className="span-2" hint='مثال: {"owner":"فريق الجودة","sla":"24h"}'>
            <textarea className="textarea" style={{ minHeight: 58 }} dir="ltr" value={catForm.customFieldsJson} onChange={e => setCatForm({ ...catForm, customFieldsJson: e.target.value })} placeholder='{"owner":"..."}' />
          </Field>
          <Field label="الحالة"><Switch checked={catForm.isActive} onChange={v => setCatForm({ ...catForm, isActive: v })} label={catForm.isActive ? 'نشط' : 'معطل'} /></Field>
        </div>
      </Modal>
      <ConfirmModal open={!!catDel} title="حذف التصنيف" danger busy={busy} confirmText="حذف"
        message={<>سيتم حذف التصنيف <b>{catDel?.name}</b>. لن يُسمح بالحذف إذا كان يحتوي على أسئلة أو تصنيفات فرعية.</>}
        onConfirm={doDeleteCat} onClose={() => setCatDel(null)} />

      {/* Department modal */}
      <Modal open={depModal} title={depEdit ? `تعديل الإدارة: ${depEdit.name}` : 'إدارة جديدة'} icon={<Building2 size={18} />} onClose={() => setDepModal(false)}
        footer={<><button className="btn btn-outline" onClick={() => setDepModal(false)} disabled={busy}>إلغاء</button><button className="btn btn-primary" onClick={saveDep} disabled={busy}>{busy && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}حفظ</button></>}>
        <Field label="اسم الإدارة" required><input className="input" value={depForm.name} onChange={e => setDepForm({ ...depForm, name: e.target.value })} /></Field>
        <div className="form-grid">
          <Field label="الكود"><input className="input" dir="ltr" value={depForm.code} onChange={e => setDepForm({ ...depForm, code: e.target.value.toUpperCase() })} placeholder="CS" /></Field>
          <Field label="الحالة"><Switch checked={depForm.isActive} onChange={v => setDepForm({ ...depForm, isActive: v })} label={depForm.isActive ? 'نشطة' : 'معطلة'} /></Field>
        </div>
        <Field label="الوصف"><textarea className="textarea" style={{ minHeight: 64 }} value={depForm.description} onChange={e => setDepForm({ ...depForm, description: e.target.value })} /></Field>
      </Modal>
      <ConfirmModal open={!!depDel} title="حذف الإدارة" danger busy={busy} confirmText="حذف"
        message={<>سيتم حذف إدارة <b>{depDel?.name}</b> إن لم تكن مرتبطة بمشاركين أو جلسات. يمكنك تعطيلها بدلًا من ذلك.</>}
        onConfirm={doDeleteDep} onClose={() => setDepDel(null)} />
    </>
  );
}
