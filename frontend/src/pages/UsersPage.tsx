import React, { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, UserCog, Users, X } from 'lucide-react';
import { companiesApi, usersApi } from '../services/endpoints';
import { Alert, Badge, ConfirmModal, Field, Modal, PageHeader, SkeletonRows, Switch, useToast } from '../components/ui';
import { fmtDate, type CompanyDto, type RoleDto, type UserDto } from '../types';

interface AssignRow { companyId: string; roleKey: string; isActive: boolean }
interface UserForm { email: string; fullName: string; phoneNumber: string; password: string; isActive: boolean; isSuperAdmin: boolean; assignments: AssignRow[] }

const empty: UserForm = { email: '', fullName: '', phoneNumber: '', password: '', isActive: true, isSuperAdmin: false, assignments: [] };
const FALLBACK_ROLES = [
  { key: 'CompanyAdmin', name: 'مدير الشركة' },
  { key: 'DepartmentManager', name: 'مدير قسم' },
  { key: 'Analyst', name: 'محلل' },
];

export default function UsersPage() {
  const toast = useToast();
  const [users, setUsers] = useState<UserDto[]>([]);
  const [companies, setCompanies] = useState<CompanyDto[]>([]);
  const [roleMap, setRoleMap] = useState<Record<string, RoleDto[]>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<UserDto | null>(null);
  const [form, setForm] = useState<UserForm>({ ...empty });
  const [saving, setSaving] = useState(false);
  const [removeAssign, setRemoveAssign] = useState<{ user: UserDto; companyId: string } | null>(null);

  const load = async (q = search) => {
    setLoading(true); setError('');
    try {
      const [u, c] = await Promise.all([usersApi.list(q || undefined), companiesApi.list()]);
      setUsers(u); setCompanies(c);
      const map: Record<string, RoleDto[]> = {};
      await Promise.all(c.map(async co => {
        try { map[co.id] = await companiesApi.roles(co.id); } catch { map[co.id] = []; }
      }));
      setRoleMap(map);
    } catch (e: any) { setError(e?.message || 'فشل تحميل المستخدمين'); }
    finally { setLoading(false); }
  };
  useEffect(() => { const t = setTimeout(() => load(search), 300); return () => clearTimeout(t); }, [search]);

  const rolesFor = (companyId: string) => {
    const custom = (roleMap[companyId] || []).filter(r => !r.isSystem || ['CompanyAdmin', 'DepartmentManager', 'Analyst'].includes(r.key));
    if (custom.length > 0) return custom.map(r => ({ key: r.key, name: r.name }));
    return FALLBACK_ROLES;
  };

  const openCreate = () => { setEditing(null); setForm({ ...empty, assignments: [] }); setModal(true); };
  const openEdit = (u: UserDto) => {
    setEditing(u);
    setForm({
      email: u.email, fullName: u.fullName, phoneNumber: u.phoneNumber || '', password: '', isActive: u.isActive, isSuperAdmin: u.isSuperAdmin,
      assignments: u.assignments.map(a => ({ companyId: a.companyId, roleKey: a.roleKey, isActive: a.isActive })),
    });
    setModal(true);
  };

  const addAssignment = () => {
    const free = companies.find(c => !form.assignments.some(a => a.companyId === c.id) && c.status !== 'Archived');
    if (!free) { toast.info('كل الشركات مضافة بالفعل لهذا المستخدم'); return; }
    setForm({ ...form, assignments: [...form.assignments, { companyId: free.id, roleKey: 'Analyst', isActive: true }] });
  };

  const save = async () => {
    if (!form.email.trim() || !form.fullName.trim()) { toast.error('البريد الإلكتروني والاسم الكامل مطلوبان'); return; }
    if (!editing && form.password && form.password.length < 8) { toast.error('كلمة المرور يجب أن تكون 8 أحرف على الأقل'); return; }
    if (form.assignments.some(a => !a.companyId || !a.roleKey)) { toast.error('أكمل بيانات جميع التعيينات'); return; }
    setSaving(true);
    try {
      const body = {
        email: form.email.trim(), fullName: form.fullName.trim(), phoneNumber: form.phoneNumber || null,
        password: form.password || null, isActive: form.isActive, isSuperAdmin: form.isSuperAdmin,
        assignments: form.assignments.map(a => ({ companyId: a.companyId, roleKey: a.roleKey, isActive: a.isActive })),
      };
      if (editing) await usersApi.update(editing.id, body);
      else await usersApi.create(body);
      toast.success(editing ? 'تم تحديث المستخدم' : 'تم إنشاء المستخدم بنجاح');
      setModal(false); await load();
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
    finally { setSaving(false); }
  };

  const doRemoveAssignment = async () => {
    if (!removeAssign) return;
    try {
      await usersApi.removeAssignment(removeAssign.user.id, removeAssign.companyId);
      toast.success('تم إلغاء تعيين المستخدم من الشركة');
      setRemoveAssign(null); await load();
      if (modal) setForm(f => ({ ...f, assignments: f.assignments.filter(a => a.companyId !== removeAssign.companyId) }));
    } catch (e: any) { toast.error(e?.message || 'فشل الحذف'); setRemoveAssign(null); }
  };

  const adminsCount = useMemo(() => users.filter(u => u.isSuperAdmin).length, [users]);

  return (
    <>
      <PageHeader
        title="المستخدمون والصلاحيات"
        icon={<Users size={22} />}
        sub={`إدارة مستخدمي المنصة وتعيينهم على الشركات بأدوار مختلفة — ${adminsCount} مدير منصة`}
        actions={<><button className="btn btn-outline" onClick={() => load()}><RefreshCw size={16} />تحديث</button><button className="btn btn-primary" onClick={openCreate}><Plus size={16} />مستخدم جديد</button></>}
      />
      {error && <Alert kind="error">{error}</Alert>}
      <div className="card card-pad mb-3">
        <div className="row-wrap">
          <div className="topbar-search" style={{ display: 'block', width: 'min(340px, 100%)', position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
            <input className="input" style={{ paddingInlineStart: 36, borderRadius: 999 }} placeholder="ابحث بالاسم أو البريد أو الهاتف..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <span className="text-sm muted" style={{ marginInlineStart: 'auto' }}>{users.length} مستخدم</span>
        </div>
      </div>

      {loading ? <SkeletonRows rows={6} /> : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>المستخدم</th><th>الهاتف</th><th>الدور والشركات</th><th>الحالة</th><th>آخر دخول</th><th></th></tr></thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td>
                      <div className="row">
                        <span className="user-avatar" style={{ width: 34, height: 34, fontSize: 13 }}>{u.fullName.slice(0, 1)}</span>
                        <div><div className="fw-bold">{u.fullName} {u.isSuperAdmin && <Badge color="purple">مدير المنصة</Badge>}</div><div className="text-xs muted" dir="ltr">{u.email}</div></div>
                      </div>
                    </td>
                    <td dir="ltr" className="num">{u.phoneNumber || '—'}</td>
                    <td>
                      <div className="row-wrap">
                        {u.isSuperAdmin && <Badge color="purple">وصول كامل للمنصة</Badge>}
                        {u.assignments.map(a => <Badge key={a.companyId} color="blue">{a.companyName} · {a.roleName}</Badge>)}
                        {!u.isSuperAdmin && u.assignments.length === 0 && <span className="muted text-xs">بدون تعيين</span>}
                      </div>
                    </td>
                    <td>{u.isActive ? <Badge color="green">نشط</Badge> : <Badge color="red">معطل</Badge>}</td>
                    <td className="text-sm muted nowrap">{fmtDate(u.lastLoginAt)}</td>
                    <td><div className="actions"><button className="btn btn-outline btn-sm" onClick={() => openEdit(u)}><UserCog size={14} />إدارة</button></div></td>
                  </tr>
                ))}
                {users.length === 0 && <tr><td colSpan={6} className="table-empty">لا يوجد مستخدمون مطابقون.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modal} title={editing ? `تعديل المستخدم: ${editing.fullName}` : 'إنشاء مستخدم جديد'} icon={<UserCog size={18} />} onClose={() => setModal(false)} size="wide"
        footer={<><button className="btn btn-outline" onClick={() => setModal(false)} disabled={saving}>إلغاء</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}حفظ</button></>}>
        <div className="form-grid">
          <Field label="الاسم الكامل" required><input className="input" value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="البريد الإلكتروني" required><input className="input" dir="ltr" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="رقم الهاتف"><input className="input" dir="ltr" value={form.phoneNumber} onChange={e => setForm({ ...form, phoneNumber: e.target.value })} /></Field>
          <Field label={editing ? 'كلمة مرور جديدة (اتركها فارغة لعدم التغيير)' : 'كلمة المرور'} hint="8 أحرف على الأقل؛ إن تُركت فارغة عند الإنشاء تُستخدم Admin@12345">
            <input className="input" dir="ltr" type="text" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder={editing ? '••••••••' : 'Admin@12345'} autoComplete="new-password" />
          </Field>
          <div className="field span-2">
            <div className="row-wrap" style={{ gap: 18 }}>
              <Switch checked={form.isActive} onChange={v => setForm({ ...form, isActive: v })} label="الحساب نشط" />
              <Switch checked={form.isSuperAdmin} onChange={v => setForm({ ...form, isSuperAdmin: v })} label="مدير منصة (Super Admin) — وصول كامل لكل الشركات" />
            </div>
          </div>
        </div>

        <div className="divider" />
        <div className="row-between mb-2">
          <div>
            <b>تعيينات الشركات والأدوار</b>
            <div className="text-xs muted">يمكن منح المستخدم دورًا مختلفًا في كل شركة. الأدوار تُحدد الصلاحيات ضمن سياق الشركة النشطة فقط.</div>
          </div>
          <button className="btn btn-outline btn-sm" type="button" onClick={addAssignment}><Plus size={14} />إضافة تعيين</button>
        </div>
        {form.assignments.length === 0 && <div className="alert info">لا توجد تعيينات — أضف تعيينًا واحدًا على الأقل لتمكين المستخدم من الوصول إلى مساحة عمل شركة.</div>}
        {form.assignments.map((a, i) => (
          <div key={i} className="option-row" style={{ flexWrap: 'wrap' }}>
            <select className="select input-sm" style={{ flex: '1 1 190px' }} value={a.companyId}
              onChange={e => { const n = [...form.assignments]; n[i] = { ...n[i], companyId: e.target.value, roleKey: rolesFor(e.target.value)[0]?.key || 'Analyst' }; setForm({ ...form, assignments: n }); }}>
              {companies.filter(c => c.status !== 'Archived').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="select input-sm" style={{ flex: '1 1 150px' }} value={a.roleKey}
              onChange={e => { const n = [...form.assignments]; n[i] = { ...n[i], roleKey: e.target.value }; setForm({ ...form, assignments: n }); }}>
              {rolesFor(a.companyId).map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
            </select>
            <Switch checked={a.isActive} onChange={v => { const n = [...form.assignments]; n[i] = { ...n[i], isActive: v }; setForm({ ...form, assignments: n }); }} label="نشط" />
            <button type="button" className="btn btn-danger-soft btn-sm btn-icon" title="إزالة" onClick={() => {
              if (editing) setRemoveAssign({ user: editing, companyId: a.companyId });
              setForm({ ...form, assignments: form.assignments.filter((_, idx) => idx !== i) });
            }}><X size={14} /></button>
          </div>
        ))}
      </Modal>

      <ConfirmModal open={!!removeAssign} title="إلغاء التعيين" danger confirmText="إلغاء التعيين"
        message={<>سيتم إزالة وصول <b>{removeAssign?.user.fullName}</b> إلى شركة <b>{companies.find(c => c.id === removeAssign?.companyId)?.name || ''}</b>. يمكن إعادة التعيين لاحقًا.</>}
        onConfirm={doRemoveAssignment} onClose={() => setRemoveAssign(null)} />
    </>
  );
}
