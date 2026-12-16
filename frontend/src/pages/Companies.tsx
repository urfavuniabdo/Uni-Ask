import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, Check, ImagePlus, LogIn, Pencil, Plus, Power, RefreshCw, Settings2, ShieldCheck, Trash2, Archive, Upload, X,
} from 'lucide-react';
import { useAuth } from '../state/AuthContext';
import { companiesApi } from '../services/endpoints';
import { ConfirmModal, Field, Modal, PageHeader, SkeletonRows, useToast, Alert, Badge } from '../components/ui';
import { fmtDate, PERMISSIONS_LIST, type CompanyDto, type CompanyComparison, type RoleDto } from '../types';

const STATUS_COLOR: Record<string, string> = { Active: 'green', Suspended: 'amber', Archived: 'purple' };
const STATUS_LABEL: Record<string, string> = { Active: 'نشطة', Suspended: 'موقوفة', Archived: 'مؤرشفة' };

const emptyForm = { name: '', code: '', description: '', logoUrl: '', primaryColor: '#2563eb', secondaryColor: '#f97316', contactName: '', contactEmail: '', contactPhone: '' };

export default function Companies() {
  const toast = useToast();
  const navigate = useNavigate();
  const { switchCompany, refreshUser } = useAuth();
  const [list, setList] = useState<CompanyDto[]>([]);
  const [compare, setCompare] = useState<Record<string, CompanyComparison>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyDto | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const logoInputRef = useRef<HTMLInputElement>(null);
  const logoBlobRef = useRef('');

  const [confirm, setConfirm] = useState<{ company: CompanyDto; action: 'suspend' | 'activate' | 'archive' } | null>(null);

  const [settingsFor, setSettingsFor] = useState<CompanyDto | null>(null);
  const [settings, setSettings] = useState<Record<string, string | null>>({});
  const [rolesFor, setRolesFor] = useState<CompanyDto | null>(null);
  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [roleEdit, setRoleEdit] = useState<RoleDto | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [c, cmp] = await Promise.all([companiesApi.list(), companiesApi.compare().catch(() => [])]);
      setList(c);
      setCompare(Object.fromEntries(cmp.map(x => [x.companyId, x])));
    } catch (e: any) { setError(e?.message || 'فشل تحميل الشركات'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const clearLogoPreview = () => {
    if (logoBlobRef.current) { URL.revokeObjectURL(logoBlobRef.current); logoBlobRef.current = ''; }
  };
  useEffect(() => () => { clearLogoPreview(); }, []);

  const openCreate = () => {
    clearLogoPreview(); setEditing(null); setLogoFile(null); setLogoPreview(''); setForm({ ...emptyForm }); setFormOpen(true);
  };
  const openEdit = (c: CompanyDto) => {
    clearLogoPreview(); setEditing(c); setLogoFile(null); setLogoPreview(c.logoUrl || '');
    setForm({ name: c.name, code: c.code, description: c.description || '', logoUrl: c.logoUrl || '', primaryColor: c.primaryColor || '#2563eb', secondaryColor: c.secondaryColor || '#f97316', contactName: c.contactName || '', contactEmail: c.contactEmail || '', contactPhone: c.contactPhone || '' });
    setFormOpen(true);
  };

  const pickLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      toast.error('صيغة الصورة غير مدعومة. استخدم PNG أو JPG أو WebP أو GIF'); return;
    }
    if (file.size > 5 * 1024 * 1024) { toast.error('حجم الصورة يجب ألا يتجاوز 5 ميجابايت'); return; }
    clearLogoPreview();
    const url = URL.createObjectURL(file);
    logoBlobRef.current = url;
    setLogoFile(file); setLogoPreview(url);
  };

  const removeLogo = () => {
    clearLogoPreview(); setLogoFile(null); setLogoPreview(''); setForm(f => ({ ...f, logoUrl: '' }));
  };

  const setLogoUrl = (value: string) => {
    clearLogoPreview(); setLogoFile(null); setLogoPreview(value.trim()); setForm({ ...form, logoUrl: value });
  };

  const save = async () => {
    if (!form.name.trim() || !form.code.trim()) { toast.error('اسم الشركة وكودها مطلوبان'); return; }
    setSaving(true);
    try {
      if (editing) {
        await companiesApi.update(editing.id, form);
        if (logoFile) await companiesApi.uploadLogo(editing.id, logoFile);
        toast.success(logoFile ? 'تم تحديث بيانات الشركة وشعارها' : 'تم تحديث بيانات الشركة');
      } else {
        const created = await companiesApi.create({ ...form, logoUrl: form.logoUrl });
        if (logoFile) await companiesApi.uploadLogo(created.id, logoFile);
        toast.success(logoFile ? 'تم إنشاء الشركة بنجاح مع شعارها' : 'تم إنشاء الشركة بنجاح');
      }
      setFormOpen(false); await load(); await refreshUser();
      window.dispatchEvent(new CustomEvent('uniask:companies-changed'));
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
    finally { setSaving(false); }
  };

  const doStatus = async () => {
    if (!confirm) return;
    const { company, action } = confirm;
    try {
      if (action === 'archive') await companiesApi.archive(company.id);
      else await companiesApi.setStatus(company.id, action === 'suspend' ? 'Suspended' : 'Active');
      toast.success(action === 'suspend' ? 'تم إيقاف الشركة مؤقتًا' : action === 'archive' ? 'تمت أرشفة الشركة' : 'تم تنشيط الشركة');
      setConfirm(null); await load();
    } catch (e: any) { toast.error(e?.message || 'فشل تنفيذ الإجراء'); setConfirm(null); }
  };

  const enterWorkspace = async (c: CompanyDto) => {
    try {
      await switchCompany(c.id);
      await refreshUser();
      navigate('/dashboard');
    } catch (e: any) { toast.error(e?.message || 'تعذر تبديل مساحة العمل'); }
  };

  const openSettings = async (c: CompanyDto) => {
    setSettingsFor(c); setSettings({});
    try { setSettings(await companiesApi.settings(c.id)); } catch (e: any) { toast.error(e?.message || 'فشل تحميل الإعدادات'); }
  };
  const saveSettings = async () => {
    if (!settingsFor) return;
    try { const s = await companiesApi.updateSettings(settingsFor.id, settings); setSettings(s); toast.success('تم حفظ إعدادات الشركة'); setSettingsFor(null); }
    catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
  };

  const openRoles = async (c: CompanyDto) => {
    setRolesFor(c); setRoleEdit(null); setRoles([]);
    try { setRoles(await companiesApi.roles(c.id)); } catch (e: any) { toast.error(e?.message || 'فشل تحميل الأدوار'); }
  };
  const startNewRole = () => setRoleEdit({ id: '', key: '', name: '', description: '', isSystem: false, companyId: rolesFor?.id, permissions: ['forms.view'] });
  const saveRole = async () => {
    if (!rolesFor || !roleEdit) return;
    if (!roleEdit.name.trim()) { toast.error('اسم الدور مطلوب'); return; }
    setRoleBusy(true);
    try {
      if (roleEdit.id) await companiesApi.updateRole(rolesFor.id, roleEdit.id, roleEdit);
      else await companiesApi.createRole(rolesFor.id, roleEdit);
      toast.success('تم حفظ الدور'); setRoleEdit(null);
      setRoles(await companiesApi.roles(rolesFor.id));
      await load();
    } catch (e: any) { toast.error(e?.message || 'فشل حفظ الدور'); }
    finally { setRoleBusy(false); }
  };
  const deleteRole = async (r: RoleDto) => {
    if (!rolesFor) return;
    try { await companiesApi.deleteRole(rolesFor.id, r.id); toast.success('تم حذف الدور'); setRoles(await companiesApi.roles(rolesFor.id)); }
    catch (e: any) { toast.error(e?.message || 'فشل الحذف'); }
  };

  return (
    <>
      <PageHeader
        title="إدارة الشركات"
        icon={<Building2 size={22} />}
        sub="إنشاء الشركات وإدارة حالتها ومساحات العمل والأدوار المخصصة"
        actions={<><button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button><button className="btn btn-primary" onClick={openCreate}><Plus size={16} />شركة جديدة</button></>}
      />
      {error && <Alert kind="error">{error}</Alert>}
      {loading ? <SkeletonRows rows={5} /> : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>الشركة</th><th>الكود</th><th>الحالة</th><th>النماذج</th><th>المستخدمون</th><th>الجلسات</th><th>نسبة الإكمال</th><th>تاريخ الإنشاء</th><th></th></tr></thead>
              <tbody>
                {list.map(c => (
                  <tr key={c.id}>
                    <td>
                      <div className="row">
                        <span className="company-avatar" style={{ width: 38, height: 38, background: c.logoUrl ? '#fff' : c.primaryColor, color: '#fff' }}>
                          {c.logoUrl ? <img src={c.logoUrl} alt={`شعار ${c.name}`} /> : c.name.slice(0, 1)}
                        </span>
                        <div>
                          <div className="fw-bold">{c.name}</div>
                          {c.contactEmail && <div className="text-xs muted" dir="ltr">{c.contactEmail}</div>}
                        </div>
                      </div>
                    </td>
                    <td><span className="mono">{c.code}</span></td>
                    <td><Badge color={STATUS_COLOR[c.status]}>{STATUS_LABEL[c.status]}</Badge></td>
                    <td className="num">{c.formsCount}</td>
                    <td className="num">{c.usersCount}</td>
                    <td className="num">{c.sessionsCount}</td>
                    <td className="num">{compare[c.id] ? `${compare[c.id].completionRate.toFixed(1)}%` : '—'}</td>
                    <td className="text-sm muted nowrap">{fmtDate(c.createdAt)}</td>
                    <td>
                      <div className="actions">
                        <button className="btn btn-soft btn-sm" title="دخول لمساحة العمل" onClick={() => enterWorkspace(c)}><LogIn size={14} />دخول</button>
                        <button className="btn btn-outline btn-sm btn-icon" title="تعديل" onClick={() => openEdit(c)}><Pencil size={14} /></button>
                        <button className="btn btn-outline btn-sm btn-icon" title="الأدوار" onClick={() => openRoles(c)}><ShieldCheck size={14} /></button>
                        <button className="btn btn-outline btn-sm btn-icon" title="الإعدادات" onClick={() => openSettings(c)}><Settings2 size={14} /></button>
                        {c.status === 'Active'
                          ? <button className="btn btn-outline btn-sm btn-icon" title="إيقاف مؤقت" onClick={() => setConfirm({ company: c, action: 'suspend' })}><Power size={14} /></button>
                          : c.status === 'Suspended' && <button className="btn btn-outline btn-sm btn-icon" title="تنشيط" onClick={() => setConfirm({ company: c, action: 'activate' })}><Check size={14} /></button>}
                        {c.status !== 'Archived' && <button className="btn btn-danger-soft btn-sm btn-icon" title="أرشفة" onClick={() => setConfirm({ company: c, action: 'archive' })}><Archive size={14} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {list.length === 0 && <tr><td colSpan={9} className="table-empty">لا توجد شركات بعد — ابدأ بإنشاء أول شركة.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / edit company */}
      <Modal open={formOpen} title={editing ? `تعديل: ${editing.name}` : 'إنشاء شركة جديدة'} icon={<Building2 size={18} />} onClose={() => setFormOpen(false)} size="wide"
        footer={<><button className="btn btn-outline" onClick={() => setFormOpen(false)} disabled={saving}>إلغاء</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}حفظ</button></>}>
        <div className="form-grid">
          <Field label="اسم الشركة" required><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="مثال: شركة الأفق للتقنية" /></Field>
          <Field label="كود الشركة" required hint="معرّف قصير فريد (أحرف إنجليزية/أرقام)"><input className="input" value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="UFOQ" dir="ltr" disabled={!!editing} /></Field>
          <Field label="الوصف" className="span-2"><textarea className="textarea" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="نبذة عن الشركة وطبيعة أعمالها" /></Field>
          <div className="field span-2">
            <label>صورة / شعار الشركة</label>
            <div className="company-logo-upload">
              <div className={`company-logo-preview ${logoPreview ? 'has-img' : ''}`}>
                {logoPreview
                  ? <img src={logoPreview} alt="معاينة شعار الشركة" onError={() => { if (!logoFile) setLogoPreview(''); }} />
                  : <ImagePlus size={26} />}
              </div>
              <div className="grow">
                <div className="row-wrap">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => logoInputRef.current?.click()} disabled={saving}>
                    <Upload size={14} />{logoPreview ? 'تغيير الصورة' : 'رفع صورة / شعار'}
                  </button>
                  {(logoPreview || form.logoUrl) && (
                    <button type="button" className="btn btn-danger-soft btn-sm" onClick={removeLogo} disabled={saving}>
                      <X size={14} />إزالة
                    </button>
                  )}
                </div>
                <div className="text-xs muted mt-1">
                  {logoFile ? `الملف المحدد: ${logoFile.name}` : 'PNG أو JPG أو WebP أو GIF — يفضل شعار مربع أو أفقي بخلفية شفافة، بحد أقصى 5 ميجابايت.'}
                </div>
              </div>
              <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={pickLogo} />
            </div>
          </div>
          <Field label="أو رابط صورة الشعار (اختياري)" className="span-2"><input className="input" dir="ltr" value={form.logoUrl} onChange={e => setLogoUrl(e.target.value)} placeholder="https://..." /></Field>
          <div className="field"><label>الألوان</label><div className="row"><input type="color" className="color-input" value={form.primaryColor} onChange={e => setForm({ ...form, primaryColor: e.target.value })} title="اللون الأساسي" /><input className="input" dir="ltr" value={form.primaryColor} onChange={e => setForm({ ...form, primaryColor: e.target.value })} /><input type="color" className="color-input" value={form.secondaryColor} onChange={e => setForm({ ...form, secondaryColor: e.target.value })} title="اللون الثانوي" /><input className="input" dir="ltr" value={form.secondaryColor} onChange={e => setForm({ ...form, secondaryColor: e.target.value })} /></div></div>
          <Field label="اسم جهة الاتصال"><input className="input" value={form.contactName} onChange={e => setForm({ ...form, contactName: e.target.value })} /></Field>
          <Field label="بريد جهة الاتصال"><input className="input" dir="ltr" type="email" value={form.contactEmail} onChange={e => setForm({ ...form, contactEmail: e.target.value })} /></Field>
          <Field label="هاتف جهة الاتصال"><input className="input" dir="ltr" value={form.contactPhone} onChange={e => setForm({ ...form, contactPhone: e.target.value })} /></Field>
        </div>
      </Modal>

      {/* Status confirm */}
      <ConfirmModal
        open={!!confirm}
        title={confirm?.action === 'archive' ? 'أرشفة الشركة' : confirm?.action === 'suspend' ? 'إيقاف الشركة مؤقتًا' : 'تنشيط الشركة'}
        message={confirm?.action === 'archive'
          ? <>سيتم أرشفة شركة <b>{confirm?.company.name}</b> ولن يظهر للمستخدمين في مساحات العمل. لا يمكن التراجع عن الأرشفة من الواجهة.</>
          : confirm?.action === 'suspend'
            ? <>سيتم إيقاف وصول مستخدمي شركة <b>{confirm?.company.name}</b> إلى المنصة مؤقتًا مع الاحتفاظ بكل بياناتها.</>
            : <>سيعود مستخدمو شركة <b>{confirm?.company.name}</b> للوصول إلى المنصة حسب أدوارهم.</>}
        danger={confirm?.action !== 'activate'}
        confirmText={confirm?.action === 'activate' ? 'تنشيط' : confirm?.action === 'archive' ? 'أرشفة' : 'إيقاف'}
        onConfirm={doStatus} onClose={() => setConfirm(null)}
      />

      {/* Company settings */}
      <Modal open={!!settingsFor} title={`إعدادات شركة ${settingsFor?.name || ''}`} icon={<Settings2 size={18} />} onClose={() => setSettingsFor(null)} size="wide"
        footer={<><button className="btn btn-outline" onClick={() => setSettingsFor(null)}>إلغاء</button><button className="btn btn-primary" onClick={saveSettings}>حفظ الإعدادات</button></>}>
        <div className="form-grid">
          <Field label="الوضع الافتراضي للمشاركين">
            <select className="select" value={settings.DefaultParticipantMode || 'Identified'} onChange={e => setSettings({ ...settings, DefaultParticipantMode: e.target.value })}>
              <option value="Identified">معرّف (يتطلب بيانات المشارك)</option><option value="Anonymous">مجهول</option><option value="Both">كلاهما متاح</option>
            </select>
          </Field>
          <Field label="الاحتفاظ بالبيانات (أيام)"><input className="input" type="number" min={0} value={settings.DataRetentionDays || ''} onChange={e => setSettings({ ...settings, DataRetentionDays: e.target.value })} placeholder="0 = بدون حد" dir="ltr" /></Field>
          <Field label="السماح بالاستبيانات المجهولة">
            <select className="select" value={settings.AllowAnonymousSurveys || 'true'} onChange={e => setSettings({ ...settings, AllowAnonymousSurveys: e.target.value })}><option value="true">نعم</option><option value="false">لا</option></select>
          </Field>
          <Field label="السماح بالاختبارات المجهولة">
            <select className="select" value={settings.AllowAnonymousQuizzes || 'false'} onChange={e => setSettings({ ...settings, AllowAnonymousQuizzes: e.target.value })}><option value="false">لا</option><option value="true">نعم</option></select>
          </Field>
          <Field label="اللغة الافتراضية">
            <select className="select" value={settings.DefaultLanguage || 'ar'} onChange={e => setSettings({ ...settings, DefaultLanguage: e.target.value })}><option value="ar">العربية</option><option value="en">English</option></select>
          </Field>
          <Field label="السماح بالتصدير">
            <select className="select" value={settings.AllowExports || 'true'} onChange={e => setSettings({ ...settings, AllowExports: e.target.value })}><option value="true">نعم</option><option value="false">لا</option></select>
          </Field>
          <Field label="بريد إشعارات"><input className="input" dir="ltr" value={settings.NotificationEmail || ''} onChange={e => setSettings({ ...settings, NotificationEmail: e.target.value })} /></Field>
          <Field label="مهلة ترك الجلسة (دقائق)"><input className="input" type="number" min={1} value={settings.SessionAbandonMinutes || ''} onChange={e => setSettings({ ...settings, SessionAbandonMinutes: e.target.value })} dir="ltr" /></Field>
        </div>
      </Modal>

      {/* Roles */}
      <Modal open={!!rolesFor} title={`أدوار شركة ${rolesFor?.name || ''}`} icon={<ShieldCheck size={18} />} onClose={() => { setRolesFor(null); setRoleEdit(null); }} size="wide"
        footer={<><button className="btn btn-outline" onClick={() => { setRolesFor(null); setRoleEdit(null); }}>إغلاق</button>{!roleEdit && <button className="btn btn-primary" onClick={startNewRole}><Plus size={15} />دور مخصص جديد</button>}</>}>
        {!roleEdit ? (
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>الدور</th><th>المفتاح</th><th>النوع</th><th>الصلاحيات</th><th></th></tr></thead>
              <tbody>
                {roles.map(r => (
                  <tr key={r.id}>
                    <td className="fw-bold">{r.name}{r.description && <div className="text-xs muted">{r.description}</div>}</td>
                    <td><span className="mono">{r.key}</span></td>
                    <td>{r.isSystem ? <Badge color="blue">دور نظام</Badge> : <Badge color="purple">دور مخصص</Badge>}</td>
                    <td><div className="row-wrap">{(r.permissions || []).slice(0, 4).map(p => <Badge key={p}>{PERMISSIONS_LIST.find(x => x.key === p)?.label || p}</Badge>)}{(r.permissions || []).length > 4 && <Badge>+{r.permissions.length - 4}</Badge>}{(r.permissions || []).length === 0 && <span className="muted text-xs">بدون صلاحيات</span>}</div></td>
                    <td><div className="actions">{!r.isSystem && <><button className="btn btn-outline btn-sm btn-icon" title="تعديل" onClick={() => setRoleEdit(r)}><Pencil size={14} /></button><button className="btn btn-danger-soft btn-sm btn-icon" title="حذف" onClick={() => deleteRole(r)}><Trash2 size={14} /></button></>}</div></td>
                  </tr>
                ))}
                {roles.length === 0 && <tr><td colSpan={5} className="table-empty">لا توجد أدوار.</td></tr>}
              </tbody>
            </table>
            <div className="text-xs muted mt-2">أدوار النظام (مدير الشركة، مدير القسم، المحلل) قابلة للعرض فقط — لتخصيص الصلاحيات أنشئ دورًا مخصصًا.</div>
          </div>
        ) : (
          <div>
            <div className="form-grid">
              <Field label="اسم الدور" required><input className="input" value={roleEdit.name} onChange={e => setRoleEdit({ ...roleEdit, name: e.target.value })} /></Field>
              <Field label="المفتاح (اختياري)" hint="أحرف إنجليزية بدون مسافات؛ يُولد تلقائيًا إن تُرك فارغًا"><input className="input" dir="ltr" value={roleEdit.key} disabled={!!roleEdit.id} onChange={e => setRoleEdit({ ...roleEdit, key: e.target.value })} /></Field>
              <Field label="الوصف" className="span-2"><input className="input" value={roleEdit.description || ''} onChange={e => setRoleEdit({ ...roleEdit, description: e.target.value })} /></Field>
            </div>
            <div className="label mb-1">الصلاحيات</div>
            <div className="grid-2" style={{ gap: 4 }}>
              {PERMISSIONS_LIST.map(p => (
                <label key={p.key} className="checkbox" style={{ padding: '4px 0' }}>
                  <input type="checkbox" checked={roleEdit.permissions.includes(p.key)}
                    onChange={e => setRoleEdit({ ...roleEdit, permissions: e.target.checked ? [...roleEdit.permissions, p.key] : roleEdit.permissions.filter(x => x !== p.key) })} />
                  {p.label}
                </label>
              ))}
            </div>
            <div className="row mt-3" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-outline" onClick={() => setRoleEdit(null)} disabled={roleBusy}>رجوع</button>
              <button className="btn btn-primary" onClick={saveRole} disabled={roleBusy}>{roleBusy && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}حفظ الدور</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
