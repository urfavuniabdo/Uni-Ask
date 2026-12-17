import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BarChart3, Calendar, CheckCircle2, Copy, Edit3, ExternalLink, Eye, FileText, Link2, Pause, Play, Plus,
  QrCode, RefreshCw, Search, Share2, Trash2, XCircle, Download, Files, Clock,
} from 'lucide-react';
import { formsApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, ConfirmModal, CopyButton, EmptyState, Field, Modal, PageHeader, Pagination, SkeletonRows, Switch, useToast } from '../components/ui';
import SharePanel from '../components/SharePanel';
import {
  FORM_STATUS_COLOR, FORM_STATUS_LABEL, FORM_TYPE_LABEL, fmtDate, toLocalInput, fromLocalInput,
  type FormBuilderDto, type FormListItemDto, type FormListResult, type FormStatus,
} from '../types';

export default function FormsList() {
  const navigate = useNavigate();
  const toast = useToast();
  const { hasPerm } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState<FormListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState(sp.get('q') || '');
  const [type, setType] = useState(sp.get('type') || '');
  const [status, setStatus] = useState(sp.get('status') || '');
  const [page, setPage] = useState(1);

  const [del, setDel] = useState<FormListItemDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkForm, setLinkForm] = useState<FormBuilderDto | null>(null);
  const [link, setLink] = useState({ tokenEnabled: true, tokenExpiresAt: '', maxResponses: '', allowMultipleAttempts: false });
  const [qr, setQr] = useState<{ form: FormListItemDto; url: string } | null>(null);
  const [shareForm, setShareForm] = useState<FormListItemDto | null>(null);
  const qrUrlRef = useRef<string | null>(null);

  // Sync search param from topbar
  useEffect(() => { const q = sp.get('q'); if (q !== null) { setSearch(q); setPage(1); } }, [sp]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      setData(await formsApi.list({ search: search || undefined, type: type || undefined, status: status || undefined, page, pageSize: 10 }));
    } catch (e: any) { setError(e?.message || 'فشل تحميل النماذج'); }
    finally { setLoading(false); }
  }, [search, type, status, page]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const publicLink = (token: string) => `${window.location.origin}/forms/${token}`;

  const reload = () => load();

  const publish = async (f: FormListItemDto) => {
    try {
      const r = await formsApi.publish(f.id);
      if (r.success) { toast.success('تم نشر النموذج وتفعيل الرابط العام'); }
      else toast.error(r.errors.join(' — ') || 'تعذر النشر');
      await reload();
    } catch (e: any) { toast.error(e?.message || 'تعذر النشر'); }
  };

  const changeStatus = async (f: FormListItemDto, s: FormStatus) => {
    try {
      await formsApi.setStatus(f.id, s);
      toast.success(s === 'Paused' ? 'تم إيقاف المشاركة مؤقتًا' : s === 'Closed' ? 'تم إغلاق النموذج' : s === 'Published' ? 'تمت إعادة فتح المشاركة' : 'تم تحديث الحالة');
      await reload();
    } catch (e: any) { toast.error(e?.message || 'فشل تحديث الحالة'); }
  };

  const duplicate = async (f: FormListItemDto) => {
    try { const b = await formsApi.duplicate(f.id); toast.success('تم إنشاء نسخة جديدة من النموذج'); await reload(); navigate(`/forms/${b.id}/builder`); }
    catch (e: any) { toast.error(e?.message || 'فشل النسخ'); }
  };

  const doDelete = async () => {
    if (!del) return;
    setBusy(true);
    try { await formsApi.remove(del.id); toast.success('تم حذف النموذج'); setDel(null); await reload(); }
    catch (e: any) { toast.error(e?.message || 'فشل الحذف'); }
    finally { setBusy(false); }
  };

  const openLink = async (f: FormListItemDto) => {
    try {
      const b = await formsApi.builder(f.id);
      setLinkForm(b);
      setLink({ tokenEnabled: b.tokenEnabled, tokenExpiresAt: toLocalInput(b.tokenExpiresAt), maxResponses: b.maxResponses != null ? String(b.maxResponses) : '', allowMultipleAttempts: b.allowMultipleAttempts });
    } catch (e: any) { toast.error(e?.message || 'فشل تحميل إعدادات الرابط'); }
  };

  const saveLink = async () => {
    if (!linkForm) return;
    setBusy(true);
    try {
      const b = await formsApi.updateLink(linkForm.id, {
        tokenEnabled: link.tokenEnabled, tokenExpiresAt: fromLocalInput(link.tokenExpiresAt),
        maxResponses: link.maxResponses ? Number(link.maxResponses) : null, allowMultipleAttempts: link.allowMultipleAttempts,
      });
      setLinkForm(b); toast.success('تم حفظ إعدادات الرابط'); await reload();
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
    finally { setBusy(false); }
  };

  const regenerate = async () => {
    if (!linkForm) return;
    try { const b = await formsApi.regenerateToken(linkForm.id); setLinkForm(b); toast.success('تم توليد رابط عام جديد وإبطال الرابط السابق'); await reload(); }
    catch (e: any) { toast.error(e?.message || 'فشل التوليد'); }
  };

  const showQr = async (f: FormListItemDto) => {
    try {
      const blob = await formsApi.qrUrl(f.id, window.location.origin);
      if (qrUrlRef.current) URL.revokeObjectURL(qrUrlRef.current);
      const url = URL.createObjectURL(blob);
      qrUrlRef.current = url;
      setQr({ form: f, url });
    } catch (e: any) { toast.error(e?.message || 'فشل توليد رمز QR'); }
  };

  const items = data?.items || [];

  return (
    <>
      <PageHeader
        title="النماذج"
        icon={<FileText size={22} />}
        sub="إدارة الاختبارات والاستبيانات، الروابط العامة، وحالات النشر"
        actions={<>
          <button className="btn btn-outline" onClick={reload}><RefreshCw size={16} />تحديث</button>
          {hasPerm('forms.edit') && <button className="btn btn-primary" onClick={() => navigate('/forms/new')}><Plus size={16} />نموذج جديد</button>}
        </>}
      />

      <div className="card card-pad mb-3">
        <div className="row-wrap">
          <div style={{ position: 'relative', width: 'min(320px, 100%)' }}>
            <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
            <input className="input" style={{ paddingInlineStart: 36 }} placeholder="بحث بعنوان النموذج..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select className="select" style={{ width: 150 }} value={type} onChange={e => { setType(e.target.value); setPage(1); }}>
            <option value="">كل الأنواع</option><option value="Quiz">اختبار</option><option value="Survey">استبيان</option>
          </select>
          <select className="select" style={{ width: 160 }} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
            <option value="">كل الحالات</option>
            {Object.entries(FORM_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {(search || type || status) && <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setType(''); setStatus(''); setSp({}); setPage(1); }}><XCircle size={14} />مسح الفلاتر</button>}
          <span className="text-sm muted" style={{ marginInlineStart: 'auto' }}>{data ? `${data.total} نموذج` : ''}</span>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {loading ? <SkeletonRows rows={6} /> : items.length === 0 ? (
        <div className="card"><EmptyState icon={<Files size={26} />} title="لا توجد نماذج بعد"
          text="ابدأ بإنشاء أول اختبار أو استبيان، ثم صمم الأسئلة وانشر الرابط العام للمشاركين."
          action={hasPerm('forms.edit') ? <button className="btn btn-primary mt-2" onClick={() => navigate('/forms/new')}><Plus size={16} />إنشاء نموذج</button> : undefined} /></div>
      ) : (
        <>
          <div className="table-wrap">
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>النموذج</th><th>النوع</th><th>الحالة</th><th>المشاركات</th><th>الإصدار</th><th>الجدولة</th><th>آخر تحديث</th><th></th></tr>
                </thead>
                <tbody>
                  {items.map(f => (
                    <tr key={f.id}>
                      <td>
                        <div className="fw-bold">{f.title}</div>
                        <div className="text-xs muted clip" style={{ maxWidth: 300 }}>{f.description || 'بدون وصف'}</div>
                        {f.hasUnpublishedChanges && <Badge color="amber">تغييرات غير منشورة</Badge>}
                      </td>
                      <td><Badge color={f.type === 'Quiz' ? 'teal' : 'blue'}>{FORM_TYPE_LABEL[f.type]}</Badge></td>
                      <td>
                        <Badge color={FORM_STATUS_COLOR[f.status]}>{FORM_STATUS_LABEL[f.status]}</Badge>
                        {f.status === 'Published' && !f.tokenEnabled && <div className="text-xs muted mt-1">الرابط معطّل</div>}
                      </td>
                      <td className="num">
                        <div className="fw-bold">{f.responseCount} مكتملة</div>
                        <div className="text-xs muted">{f.startedCount} بدأت · {f.inProgressCount} نشطة</div>
                      </td>
                      <td className="num text-sm">{f.draftVersionNumber > 0 ? `v${f.draftVersionNumber}` : '—'}{f.currentVersionNumber && f.currentVersionNumber !== f.draftVersionNumber ? <div className="text-xs muted">منشور v{f.currentVersionNumber}</div> : f.currentVersionNumber ? <div className="text-xs muted">منشور</div> : null}</td>
                      <td className="text-xs muted">
                        {f.startAt && <div><Calendar size={11} style={{ verticalAlign: 'middle' }} /> {fmtDate(f.startAt)}</div>}
                        {f.endAt && <div><Clock size={11} style={{ verticalAlign: 'middle' }} /> {fmtDate(f.endAt)}</div>}
                        {!f.startAt && !f.endAt && '—'}
                      </td>
                      <td className="text-xs muted nowrap">{fmtDate(f.updatedAt || f.createdAt)}</td>
                      <td>
                        <div className="actions">
                          {hasPerm('forms.edit') && <button className="btn btn-soft btn-sm" onClick={() => navigate(`/forms/${f.id}/builder`)} title="منشئ النموذج"><Edit3 size={14} />تحرير</button>}
                          {f.status === 'Published' && <button className="btn btn-outline btn-sm btn-icon" title="معاينة الرابط العام" onClick={() => window.open(publicLink(f.publicToken), '_blank')}><ExternalLink size={14} /></button>}
                          {(hasPerm('forms.edit') || hasPerm('forms.publish')) && <button className="btn btn-outline btn-sm btn-icon" title="روابط المشاركة والإحصائيات" onClick={() => setShareForm(f)}><Share2 size={14} /></button>}
                          {f.status === 'Published' && <button className="btn btn-outline btn-sm btn-icon" title="إدارة الرابط العام" onClick={() => openLink(f)}><Link2 size={14} /></button>}
                          {f.status === 'Published' && <button className="btn btn-outline btn-sm btn-icon" title="رمز QR" onClick={() => showQr(f)}><QrCode size={14} /></button>}
                          {(f.status === 'Published' || f.status === 'Paused') && <button className="btn btn-outline btn-sm btn-icon" title="التحليلات" onClick={() => navigate(`/analytics?formId=${f.id}`)}><BarChart3 size={14} /></button>}
                          {f.status === 'Draft' && hasPerm('forms.publish') && <button className="btn btn-success btn-sm" title="نشر" onClick={() => publish(f)}><CheckCircle2 size={14} />نشر</button>}
                          {f.status === 'Published' && hasPerm('forms.publish') && <button className="btn btn-outline btn-sm btn-icon" title="إيقاف مؤقت" onClick={() => changeStatus(f, 'Paused')}><Pause size={14} /></button>}
                          {f.status === 'Paused' && hasPerm('forms.publish') && <button className="btn btn-success btn-sm" title="إعادة فتح" onClick={() => changeStatus(f, 'Published')}><Play size={14} />فتح</button>}
                          {(f.status === 'Published' || f.status === 'Paused' || f.status === 'Scheduled') && hasPerm('forms.publish') && <button className="btn btn-outline btn-sm btn-icon" title="إغلاق" onClick={() => changeStatus(f, 'Closed')}><XCircle size={14} /></button>}
                          {hasPerm('forms.edit') && <button className="btn btn-outline btn-sm btn-icon" title="نسخ النموذج" onClick={() => duplicate(f)}><Copy size={14} /></button>}
                          {hasPerm('forms.edit') && <button className="btn btn-danger-soft btn-sm btn-icon" title="حذف" onClick={() => setDel(f)}><Trash2 size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
          </div>
          <div className="text-xs muted mt-2"><Eye size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />يمكن للمشاركين الوصول إلى النماذج المنشورة عبر الروابط العامة دون إنشاء حساب.</div>
        </>
      )}

      {/* Delete confirm */}
      <ConfirmModal open={!!del} title="حذف النموذج" danger busy={busy} confirmText="حذف نهائي"
        message={<>سيتم حذف النموذج <b>{del?.title}</b> ونسخه غير المنشورة. إن كان النموذج يحتوي ردودًا مرسلة فقد يُمنع الحذف حفاظًا على البيانات التاريخية — يمكنك إغلاقه أو أرشفته بدلًا من ذلك.</>}
        onConfirm={doDelete} onClose={() => setDel(null)} />

      {/* Public link management */}
      <Modal open={!!linkForm} title={`الرابط العام — ${linkForm?.title || ''}`} icon={<Link2 size={18} />} onClose={() => setLinkForm(null)} size="wide"
        footer={<><button className="btn btn-outline" onClick={() => setLinkForm(null)}>إغلاق</button><button className="btn btn-primary" onClick={saveLink} disabled={busy}>حفظ إعدادات الرابط</button></>}>
        {linkForm && (
          <>
            {linkForm.status !== 'Published' && <Alert kind="warn">النموذج غير منشور حاليًا ({FORM_STATUS_LABEL[linkForm.status]}). الرابط العام يعمل فقط بعد النشر.</Alert>}
            <Field label="الرابط العام" hint="رابط آمن غير قابل للتخمين — لا يعرض أي معرّفات داخلية">
              <div className="input-group">
                <input className="input" dir="ltr" readOnly value={publicLink(linkForm.publicToken)} onClick={e => (e.target as HTMLInputElement).select()} />
                <CopyButton text={publicLink(linkForm.publicToken)} label="نسخ الرابط" />
                <button className="btn btn-outline btn-sm" onClick={() => window.open(publicLink(linkForm.publicToken), '_blank')}><ExternalLink size={14} />فتح</button>
                <button className="btn btn-outline btn-sm" onClick={() => showQr({ id: linkForm.id, publicToken: linkForm.publicToken } as FormListItemDto)}><QrCode size={14} />QR</button>
              </div>
            </Field>
            <div className="divider" />
            <div className="form-grid">
              <Field label="حالة الرابط"><Switch checked={link.tokenEnabled} onChange={v => setLink({ ...link, tokenEnabled: v })} label={link.tokenEnabled ? 'الرابط مفعّل' : 'الرابط معطّل (مرفوض للجمهور)'} /></Field>
              <Field label="تاريخ انتهاء الرابط"><input className="input" type="datetime-local" value={link.tokenExpiresAt} onChange={e => setLink({ ...link, tokenExpiresAt: e.target.value })} /></Field>
              <Field label="الحد الأقصى للمشاركات" hint="اتركه فارغًا لعدم التحديد"><input className="input" dir="ltr" type="number" min={0} value={link.maxResponses} onChange={e => setLink({ ...link, maxResponses: e.target.value })} placeholder="غير محدود" /></Field>
              <Field label="محاولات متعددة"><Switch checked={link.allowMultipleAttempts} onChange={v => setLink({ ...link, allowMultipleAttempts: v })} label={link.allowMultipleAttempts ? 'مسموح بعدة محاولات' : 'محاولة واحدة فقط'} /></Field>
            </div>
            <div className="divider" />
            <div className="row-wrap">
              <button className="btn btn-outline-brand btn-sm" onClick={regenerate}><RefreshCw size={14} />توليد رابط جديد (إبطال القديم)</button>
              <span className="text-xs muted">إبطال الرابط القديم يمنع أي وصول مستقبلي به فورًا.</span>
            </div>
          </>
        )}
      </Modal>

      {/* Share & stats modal */}
      <Modal open={!!shareForm} title={`المشاركة والإحصائيات — ${shareForm?.title || ''}`} icon={<Share2 size={18} />} onClose={() => setShareForm(null)} size="wide"
        footer={<button className="btn btn-outline" onClick={() => setShareForm(null)}>إغلاق</button>}>
        {shareForm && <SharePanel formId={shareForm.id} published={shareForm.status === 'Published'} />}
      </Modal>

      {/* QR modal */}
      <Modal open={!!qr} title="رمز QR للرابط العام" icon={<QrCode size={18} />} onClose={() => setQr(null)} size="sm"
        footer={<><button className="btn btn-outline" onClick={() => setQr(null)}>إغلاق</button>{qr && <a className="btn btn-primary" href={qr.url} download={`qr-${qr.form.publicToken}.png`}><Download size={15} />تحميل PNG</a>}</>}>
        {qr && (
          <div className="text-center">
            <img src={qr.url} alt="QR" style={{ width: 240, height: 240, borderRadius: 16, background: '#fff', padding: 8, border: '1px solid var(--line)' }} />
            <div className="text-sm muted mt-2" dir="ltr" style={{ wordBreak: 'break-all' }}>{publicLink(qr.form.publicToken)}</div>
          </div>
        )}
      </Modal>
    </>
  );
}
