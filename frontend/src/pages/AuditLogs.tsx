import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileDown, FileSpreadsheet, RefreshCw, ScrollText, Search, ShieldCheck, XCircle } from 'lucide-react';
import { auditApi, reportsApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, EmptyState, PageHeader, Pagination, SkeletonRows, useToast } from '../components/ui';
import { fmtDateTime, type AuditLogItem } from '../types';

const ACTION_COLOR = (action: string) => {
  if (/Delete|Archive|Reject|Remove/i.test(action)) return 'red';
  if (/Create|Add|Publish|Approve|Confirm|Completed/i.test(action)) return 'green';
  if (/Update|Edit|Modify|Save|Status/i.test(action)) return 'amber';
  if (/Export|Download/i.test(action)) return 'purple';
  if (/Login|Auth/i.test(action)) return 'blue';
  return '';
};
const ACTION_LABEL: Record<string, string> = {
  'Form.Created': 'إنشاء نموذج', 'Form.DraftSaved': 'حفظ مسودة نموذج', 'Form.Published': 'نشر نموذج', 'Form.StatusChanged': 'تغيير حالة نموذج',
  'Form.Deleted': 'حذف نموذج', 'Form.Duplicated': 'نسخ نموذج', 'Form.LinkUpdated': 'تحديث الرابط العام', 'Form.TokenRegenerated': 'تجديد الرابط العام',
  'Question.Created': 'إنشاء سؤال', 'Question.Updated': 'تعديل سؤال', 'Question.Archived': 'أرشفة سؤال', 'Question.Restored': 'استعادة سؤال',
  'Question.Deleted': 'حذف سؤال', 'Question.Duplicated': 'نسخ سؤال', 'Category.Created': 'إنشاء تصنيف', 'Category.Updated': 'تعديل تصنيف',
  'Category.Deleted': 'حذف تصنيف', 'Department.Created': 'إنشاء إدارة', 'Department.Updated': 'تعديل إدارة', 'Department.Deleted': 'حذف إدارة',
  'Company.Created': 'إنشاء شركة', 'Company.Updated': 'تعديل شركة', 'Company.StatusChanged': 'تغيير حالة شركة', 'Company.SettingsUpdated': 'تحديث إعدادات شركة',
  'User.Created': 'إنشاء مستخدم', 'User.Updated': 'تعديل مستخدم', 'Role.Created': 'إنشاء دور', 'Role.Updated': 'تعديل دور', 'Role.Deleted': 'حذف دور',
  'Auth.Login': 'تسجيل دخول', 'Import.Uploaded': 'رفع استيراد', 'Import.Completed': 'اعتماد نهائي لاستيراد', 'Report.Exported': 'تصدير تقرير',
  'Settings.CompanyUpdated': 'تحديث إعدادات الشركة', 'Settings.AiUpdated': 'تحديث إعدادات الذكاء الاصطناعي',
};

export default function AuditLogs() {
  const toast = useToast();
  const { hasPerm } = useAuth();
  const canExport = hasPerm('reports.export');
  const [data, setData] = useState<{ items: AuditLogItem[]; total: number; page: number; pageSize: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await auditApi.list({ search: search || undefined, action: action || undefined, from: from || undefined, to: to || undefined, page, pageSize: 25 })); }
    catch (e: any) { setError(e?.message || 'فشل تحميل سجل التدقيق'); }
    finally { setLoading(false); }
  }, [search, action, from, to, page]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setPage(1); }, [search, action, from, to]);

  const exportAudit = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setBusy(format);
    try { await reportsApi.export('audit', format, { from: from || undefined, to: to || undefined }); toast.success('تم تنزيل سجل التدقيق'); }
    catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
    finally { setBusy(''); }
  };

  const items = data?.items || [];
  const actions = Array.from(new Set(items.map(i => i.action))).sort();

  return (
    <>
      <PageHeader title="سجل التدقيق" icon={<ScrollText size={22} />}
        sub="سجل غير قابل للتعديل لجميع الإجراءات الإدارية ضمن الشركة النشطة — للامتثال والمساءلة"
        actions={<>
          <button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button>
          {canExport && <>
            <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => exportAudit('xlsx')}><FileSpreadsheet size={15} />Excel</button>
            <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => exportAudit('csv')}><Download size={15} />CSV</button>
            <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => exportAudit('pdf')}><FileDown size={15} />PDF</button>
          </>}
        </>} />

      <Alert kind="info"><ShieldCheck size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /> سجل التدقيق ملحق فقط (Append-only) على مستوى قاعدة البيانات — يُمنع تعديل أو حذف أي سجل، حتى من مدير المنصة.</Alert>

      <div className="card card-pad mb-3">
        <div className="row-wrap">
          <div style={{ position: 'relative', width: 'min(250px, 100%)' }}>
            <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
            <input className="input" style={{ paddingInlineStart: 36 }} placeholder="بحث في التفاصيل/المستخدم..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <input className="input" style={{ width: 190 }} dir="ltr" placeholder="الإجراء (Form.Published)" value={action} onChange={e => setAction(e.target.value)} list="audit-actions" />
          <datalist id="audit-actions">{actions.map(a => <option key={a} value={a} />)}</datalist>
          <input className="input" style={{ width: 145 }} type="date" value={from} onChange={e => setFrom(e.target.value)} title="من تاريخ" />
          <input className="input" style={{ width: 145 }} type="date" value={to} onChange={e => setTo(e.target.value)} title="إلى تاريخ" />
          {(search || action || from || to) && <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setAction(''); setFrom(''); setTo(''); }}><XCircle size={14} />مسح</button>}
          <span className="text-sm muted" style={{ marginInlineStart: 'auto' }}>{data ? `${data.total} سجل` : ''}</span>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {loading ? <SkeletonRows rows={8} /> : items.length === 0 ? (
        <div className="card"><EmptyState icon={<ScrollText size={26} />} title="لا توجد سجلات مطابقة" text="ستظهر هنا كل الإجراءات الإدارية: إنشاء وتعديل النماذج والأسئلة والتصنيفات والمستخدمين والإعدادات والتصدير." /></div>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>الوقت</th><th>المستخدم</th><th>الإجراء</th><th>الكيان</th><th>التفاصيل</th><th>IP</th></tr></thead>
              <tbody>
                {items.map(l => (
                  <React.Fragment key={l.id}>
                    <tr onClick={() => setExpanded(expanded === l.id ? null : l.id)} style={{ cursor: l.detailsJson ? 'pointer' : undefined }}>
                      <td className="text-xs muted nowrap num">{fmtDateTime(l.createdAt)}</td>
                      <td className="text-sm">{l.userName || <span className="muted">نظام</span>}</td>
                      <td><Badge color={ACTION_COLOR(l.action)}>{ACTION_LABEL[l.action] || l.action}</Badge></td>
                      <td className="text-xs"><span className="mono">{l.entityType || '—'}</span></td>
                      <td className="text-xs muted clip" style={{ maxWidth: 300 }}>{l.detailsJson || '—'}</td>
                      <td className="mono text-xs muted">{l.ipAddress || '—'}</td>
                    </tr>
                    {expanded === l.id && l.detailsJson && (
                      <tr>
                        <td colSpan={6} style={{ background: 'var(--surface-2)' }}>
                          <div className="text-xs muted mb-1">تفاصيل الإجراء ({l.action}):</div>
                          <pre className="mono" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '0.74rem', direction: 'ltr', textAlign: 'left' }}>{(() => { try { return JSON.stringify(JSON.parse(l.detailsJson!), null, 2); } catch { return l.detailsJson; } })()}</pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
        </div>
      )}
    </>
  );
}
