import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpCircle, ClipboardList, Clock, Download, Eye, FileDown, FileSpreadsheet, RefreshCw, Search, UserCheck, Users, XCircle,
} from 'lucide-react';
import { formsApi, reportsApi, sessionsApi, taxonomyApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, EmptyState, PageHeader, Pagination, SkeletonRows, useToast } from '../components/ui';
import {
  SESSION_STATUS_COLOR, SESSION_STATUS_LABEL, fmtDateTime, fmtDuration, fmtNumber,
  type DepartmentDto, type FormListItemDto, type PagedResult, type SessionListItem,
} from '../types';

export default function Responses() {
  const navigate = useNavigate();
  const toast = useToast();
  const { hasPerm } = useAuth();
  const canExport = hasPerm('reports.export');

  const [forms, setForms] = useState<FormListItemDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [data, setData] = useState<PagedResult<SessionListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formId, setFormId] = useState('');
  const [status, setStatus] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [anonymous, setAnonymous] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState('');

  useEffect(() => {
    formsApi.list({ pageSize: 100 }).then(r => setForms(r.items)).catch(() => {});
    taxonomyApi.departments().then(setDepartments).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      setData(await sessionsApi.list({
        formId: formId || undefined, status: status || undefined, departmentId: departmentId || undefined,
        anonymous: anonymous || undefined, from: from || undefined, to: to || undefined, search: search || undefined, page, pageSize: 12,
      }));
    } catch (e: any) { setError(e?.message || 'فشل تحميل الردود'); }
    finally { setLoading(false); }
  }, [formId, status, departmentId, anonymous, from, to, search, page]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setPage(1); }, [formId, status, departmentId, anonymous, from, to, search]);

  const exportReport = async (type: 'responses' | 'quizzes', format: 'csv' | 'xlsx' | 'pdf') => {
    setExporting(type + format);
    try {
      await reportsApi.export(type, format, { formId: formId || undefined, from: from || undefined, to: to || undefined });
      toast.success('تم تنزيل التقرير');
    } catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
    finally { setExporting(''); }
  };

  const items = data?.items || [];
  const selectedForm = forms.find(f => f.id === formId);

  return (
    <>
      <PageHeader title="الردود والمشاركون" icon={<ClipboardList size={22} />}
        sub="مستكشف جميع الجلسات (المكتملة، النشطة، المنتهية، المتروكة) مع الفلترة والتصدير"
        actions={<>
          <button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button>
          {canExport && <>
            <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => exportReport('responses', 'xlsx')}><FileSpreadsheet size={15} />{exporting === 'responsesxlsx' ? '...' : 'Excel'}</button>
            <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => exportReport('responses', 'csv')}><Download size={15} />CSV</button>
            <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => exportReport('responses', 'pdf')}><FileDown size={15} />PDF</button>
          </>}
        </>} />

      <div className="card card-pad mb-3">
        <div className="row-wrap">
          <div style={{ position: 'relative', width: 'min(220px, 100%)' }}>
            <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
            <input className="input" style={{ paddingInlineStart: 36 }} placeholder="بحث بالاسم/الهاتف..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="select" style={{ width: 200 }} value={formId} onChange={e => setFormId(e.target.value)}>
            <option value="">كل النماذج</option>
            {forms.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
          </select>
          <select className="select" style={{ width: 135 }} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">كل الحالات</option>
            {Object.entries(SESSION_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="select" style={{ width: 150 }} value={departmentId} onChange={e => setDepartmentId(e.target.value)}>
            <option value="">كل الإدارات</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select className="select" style={{ width: 135 }} value={anonymous} onChange={e => setAnonymous(e.target.value)}>
            <option value="">معرّف + مجهول</option><option value="true">مجهول فقط</option><option value="false">معرّف فقط</option>
          </select>
          <input className="input" style={{ width: 145 }} type="date" value={from} onChange={e => setFrom(e.target.value)} title="من تاريخ" />
          <input className="input" style={{ width: 145 }} type="date" value={to} onChange={e => setTo(e.target.value)} title="إلى تاريخ" />
          {(search || formId || status || departmentId || anonymous || from || to) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setFormId(''); setStatus(''); setDepartmentId(''); setAnonymous(''); setFrom(''); setTo(''); }}><XCircle size={14} />مسح</button>
          )}
          <span className="text-sm muted" style={{ marginInlineStart: 'auto' }}>{data ? `${data.total} جلسة` : ''}</span>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {loading ? <SkeletonRows rows={7} /> : items.length === 0 ? (
        <div className="card"><EmptyState icon={<Users size={26} />} title="لا توجد جلسات مطابقة" text="عند بدء المشاركين بالإجابة على النماذج المنشورة ستظهر جلساتهم هنا مع كل التفاصيل." /></div>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr><th>المشارك</th><th>النموذج</th><th>الإدارة</th><th>الحالة</th><th>البدء</th><th>المدة</th><th>الإكمال</th><th>النتيجة</th><th></th></tr>
              </thead>
              <tbody>
                {items.map(s => (
                  <tr key={s.id}>
                    <td>
                      <div className="fw-bold text-sm">{s.isAnonymous ? <span className="row" style={{ gap: 5 }}><Badge color="purple">مجهول</Badge><span className="mono text-xs">{s.anonymousId}</span></span> : (s.participantName || '—')}</div>
                      {s.attemptNumber > 1 && <div className="text-xs muted">المحاولة {s.attemptNumber}</div>}
                    </td>
                    <td>
                      <div className="text-sm clip" style={{ maxWidth: 200 }}>{s.formTitle}</div>
                      <Badge color={s.formType === 'Quiz' ? 'teal' : 'blue'}>{s.formType === 'Quiz' ? 'اختبار' : 'استبيان'}</Badge>
                    </td>
                    <td className="text-sm">{s.departmentName || '—'}</td>
                    <td><Badge color={SESSION_STATUS_COLOR[s.status]}>{SESSION_STATUS_LABEL[s.status]}</Badge></td>
                    <td className="text-xs muted nowrap">{fmtDateTime(s.startedAt)}</td>
                    <td className="text-xs num nowrap">{s.durationSeconds != null ? fmtDuration(s.durationSeconds) : '—'}</td>
                    <td style={{ minWidth: 90 }} className="num">
                      <div className="progress" style={{ height: 6 }}><span style={{ width: `${Math.min(100, s.completionPercent)}%` }} /></div>
                      <div className="text-xs muted num mt-1">{fmtNumber(s.completionPercent, 0)}% ({s.answeredQuestions}/{s.totalQuestions})</div>
                    </td>
                    <td className="num">
                      {s.formType === 'Quiz' && s.percentage != null ? (
                        <div>
                          <b className={s.isPassed ? 'text-green' : 'text-red'}>{fmtNumber(s.percentage, 0)}%</b>
                          <div className="text-xs muted num">{fmtNumber(s.score ?? 0, 1)} / {fmtNumber(s.maxScore ?? 0, 1)}</div>
                        </div>
                      ) : <span className="muted">—</span>}
                    </td>
                    <td>
                      <div className="actions">
                        <button className="btn btn-soft btn-sm" onClick={() => navigate(`/sessions/${s.id}`)}><Eye size={14} />تفاصيل</button>
                        {canExport && <button className="btn btn-outline btn-sm btn-icon" title="تصدير تقرير PDF للجلسة" onClick={async () => {
                          try { await reportsApi.export('session', 'pdf', { sessionId: s.id }); toast.success('تم تنزيل تقرير الجلسة'); }
                          catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
                        }}><FileDown size={14} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
        </div>
      )}

      {selectedForm && selectedForm.type === 'Quiz' && canExport && (
        <div className="card card-pad mt-3 row-wrap">
          <ArrowUpCircle size={17} color="var(--brand)" />
          <span className="text-sm">تصدير نتائج اختبار «{selectedForm.title}»:</span>
          <select id="quiz-export-fmt" className="select input-sm" style={{ width: 120 }} defaultValue="xlsx">
            <option value="xlsx">Excel</option><option value="csv">CSV</option><option value="pdf">PDF</option>
          </select>
          <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => {
            const f = (document.getElementById('quiz-export-fmt') as HTMLSelectElement).value as 'csv' | 'xlsx' | 'pdf';
            exportReport('quizzes', f);
          }}><FileSpreadsheet size={14} />تصدير نتائج الاختبار</button>
          <span className="text-xs muted"><UserCheck size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />يشمل درجات المشاركين وحالة النجاح ومستويات الأداء.</span>
        </div>
      )}
    </>
  );
}
