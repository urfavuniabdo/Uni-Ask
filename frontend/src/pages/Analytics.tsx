import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  AlertTriangle, BarChart3, Building2, CheckCircle2, ClipboardList, Clock, Eye, FileSpreadsheet, FileText, Filter, Gauge, HelpCircle, RefreshCw, TrendingDown,
  TrendingUp, Users, XCircle, PieChart as PieIcon, ListChecks,
} from 'lucide-react';
import { analyticsApi, formsApi, sessionsApi, taxonomyApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, EmptyState, Field, KpiCard, Modal, PageHeader, Pagination, SkeletonCards, SkeletonRows, useToast } from '../components/ui';
import {
  DIFFICULTY_LABEL, QUESTION_TYPE_LABEL, SESSION_STATUS_COLOR, SESSION_STATUS_LABEL, fmtDateTime, fmtDuration, fmtNumber,
  type AnalyticsQuery, type CategoryAnalytics, type CategoryDto, type CompanyComparison, type DepartmentAnalytics,
  type DepartmentDto, type EmergingIssue, type FormBuilderDto, type FormListItemDto, type OverviewDto, type PagedResult,
  type QuestionAnalytics, type SessionDetail as SessionDetailType, type SessionListItem,
} from '../types';

const PALETTE = ['#2563eb', '#f97316', '#3d7f8f', '#b08a3e', '#a34d63', '#2f7d63', '#8a6f4d', '#4d6b82', '#6b7f5e', '#9a5b45'];

export default function Analytics() {
  const toast = useToast();
  const navigate = useNavigate();
  const { isSuperAdmin, hasPerm } = useAuth();
  const canReview = hasPerm('responses.view');
  const [sp, setSp] = useSearchParams();

  const [forms, setForms] = useState<FormListItemDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [compare, setCompare] = useState<CompanyComparison[]>([]);

  const [formId, setFormId] = useState(sp.get('formId') || '');
  const [formType, setFormType] = useState(sp.get('formType') || '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const [overview, setOverview] = useState<OverviewDto | null>(null);
  const [depts, setDepts] = useState<DepartmentAnalytics[]>([]);
  const [cats, setCats] = useState<CategoryAnalytics[]>([]);
  const [emerging, setEmerging] = useState<EmergingIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const [catDetail, setCatDetail] = useState<CategoryAnalytics | null>(null);

  // Question analytics
  const [builder, setBuilder] = useState<FormBuilderDto | null>(null);
  const [qId, setQId] = useState('');
  const [qData, setQData] = useState<QuestionAnalytics | null>(null);
  const [qLoading, setQLoading] = useState(false);

  // Responses review (single or group)
  const [reviewRows, setReviewRows] = useState<PagedResult<SessionListItem> | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewStatus, setReviewStatus] = useState('');
  const [reviewSelected, setReviewSelected] = useState<string[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [reviewLoadingDetail, setReviewLoadingDetail] = useState(false);
  const [reviewDetails, setReviewDetails] = useState<SessionDetailType[]>([]);
  const [reviewError, setReviewError] = useState('');

  useEffect(() => {
    formsApi.list({ pageSize: 100 }).then(r => setForms(r.items)).catch(() => {});
    taxonomyApi.departments().then(setDepartments).catch(() => {});
    taxonomyApi.categories().then(setCategories).catch(() => {});
    analyticsApi.emerging().then(setEmerging).catch(() => {});
    if (isSuperAdmin) analyticsApi.compare().then(setCompare).catch(() => {});
  }, [isSuperAdmin]);

  const query: AnalyticsQuery = useMemo(() => ({
    formId: formId || undefined, formType: formType || undefined, from: from || undefined, to: to || undefined,
    departmentId: departmentId || undefined, categoryId: categoryFilter || undefined,
  }), [formId, formType, from, to, departmentId, categoryFilter]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [o, d, c, e] = await Promise.all([
        analyticsApi.overview(query), analyticsApi.departments(query), analyticsApi.categories(query), analyticsApi.emerging().catch(() => []),
      ]);
      setOverview(o); setDepts(d); setCats(c); setEmerging(e);
      if (catDetail) setCatDetail(c.find(x => x.categoryId === catDetail.categoryId) || null);
    } catch (err: any) { setError(err?.message || 'فشل تحميل التحليلات'); }
    finally { setLoading(false); }
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  // Load selected form's questions for question analytics
  useEffect(() => {
    setBuilder(null); setQId(''); setQData(null);
    if (!formId) return;
    formsApi.builder(formId).then(b => { setBuilder(b); setQId(b.questions[0]?.id || ''); }).catch(() => {});
  }, [formId]);

  useEffect(() => {
    if (!qId) { setQData(null); return; }
    setQLoading(true);
    analyticsApi.question(qId, { formId: formId || undefined, from: from || undefined, to: to || undefined, departmentId: departmentId || undefined })
      .then(setQData).catch(() => setQData(null)).finally(() => setQLoading(false));
  }, [qId, formId, from, to, departmentId]);

  const loadReview = useCallback(async () => {
    if (!formId || !canReview) { setReviewRows(null); return; }
    setReviewLoading(true);
    try {
      setReviewRows(await sessionsApi.list({ formId, status: reviewStatus || undefined, page: reviewPage, pageSize: 10 }));
    } catch { setReviewRows(null); }
    finally { setReviewLoading(false); }
  }, [formId, reviewStatus, reviewPage, canReview]);
  useEffect(() => { const t = setTimeout(loadReview, 150); return () => clearTimeout(t); }, [loadReview]);
  useEffect(() => { setReviewPage(1); setReviewSelected([]); }, [formId, reviewStatus]);

  const toggleReview = (id: string) => {
    setReviewSelected(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= 50) { toast.info('الحد الأقصى للمراجعة الجماعية 50 رد في المرة'); return prev; }
      return [...prev, id];
    });
  };
  const reviewPageItems = reviewRows?.items || [];
  const allReviewPageSelected = reviewPageItems.length > 0 && reviewPageItems.every(s => reviewSelected.includes(s.id));
  const toggleAllReviewPage = () => {
    const ids = reviewPageItems.map(s => s.id);
    setReviewSelected(prev => allReviewPageSelected ? prev.filter(x => !ids.includes(x)) : Array.from(new Set([...prev, ...ids])).slice(0, 50));
  };
  const openReview = async (ids: string[]) => {
    if (ids.length === 0) return;
    setReviewOpen(true); setReviewCount(ids.length); setReviewLoadingDetail(true); setReviewError(''); setReviewDetails([]);
    try {
      setReviewDetails(await Promise.all(ids.slice(0, 50).map(id => sessionsApi.get(id))));
      setReviewCount(Math.min(ids.length, 50));
    } catch (e: any) { setReviewError(e?.message || 'فشل تحميل الردود'); }
    finally { setReviewLoadingDetail(false); }
  };

  const trend = (overview?.participationByDay || []).map(p => ({ date: p.date.slice(5), بدأت: p.started, مكتملة: p.completed }));
  const typeBars = (overview?.byType || []).map(t => ({ name: t.type === 'Quiz' ? 'اختبارات' : 'استبيانات', نماذج: t.forms, جلسات: t.sessions, مكتملة: t.completed }));
  const topCats = [...cats].sort((a, b) => b.weightedNegative - a.weightedNegative).slice(0, 8).map(c => ({ name: c.name, 'وزن السلبي': c.weightedNegative, 'نسبة السلبية': Number(c.negativeRate.toFixed(1)) }));
  const hasFilters = !!(formId || formType || from || to || departmentId || categoryFilter);

  const exportFormExcel = async () => {
    if (!formId) return;
    setExporting(true);
    try {
      await analyticsApi.formExportExcel(formId, forms.find(f => f.id === formId)?.title);
      toast.success('تم تنزيل شيت Excel');
    } catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
    finally { setExporting(false); }
  };

  return (
    <>
      <PageHeader title="التحليلات" icon={<BarChart3 size={22} />}
        sub="تحليل الأداء التنظيمي حسب الإدارة والتصنيف والسؤال — يكشف المشكلات والاتجاهات والفجوات التدريبية"
        actions={<>
          {formId && (
            <button className="btn btn-outline-brand" disabled={exporting} title="تنزيل شيت Excel بأسئلة النموذج المحدد في الأعمدة والمشاركين في الصفوف" onClick={exportFormExcel}>
              <FileSpreadsheet size={16} />{exporting ? '...' : 'تصدير شيت Excel'}
            </button>
          )}
          <button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button>
        </>} />

      {/* Filters */}
      <div className="card card-pad mb-3">
        <div className="row-wrap">
          <span className="row text-sm fw-bold" style={{ gap: 5 }}><Filter size={15} color="var(--brand)" />الفلاتر:</span>
          <select className="select input-sm" style={{ width: 190 }} value={formId} onChange={e => { setFormId(e.target.value); if (e.target.value) sp.set('formId', e.target.value); else sp.delete('formId'); setSp(sp, { replace: true }); }}>
            <option value="">كل النماذج</option>
            {forms.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
          </select>
          <select className="select input-sm" style={{ width: 120 }} value={formType} onChange={e => setFormType(e.target.value)}>
            <option value="">كل الأنواع</option><option value="Quiz">اختبار</option><option value="Survey">استبيان</option>
          </select>
          <select className="select input-sm" style={{ width: 140 }} value={departmentId} onChange={e => setDepartmentId(e.target.value)}>
            <option value="">كل الإدارات</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select className="select input-sm" style={{ width: 150 }} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="">كل التصنيفات</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.parentId ? '— ' : ''}{c.name}</option>)}
          </select>
          <input className="input input-sm" style={{ width: 138 }} type="date" value={from} onChange={e => setFrom(e.target.value)} title="من تاريخ" />
          <input className="input input-sm" style={{ width: 138 }} type="date" value={to} onChange={e => setTo(e.target.value)} title="إلى تاريخ" />
          {hasFilters && <button className="btn btn-ghost btn-sm" onClick={() => { setFormId(''); setFormType(''); setFrom(''); setTo(''); setDepartmentId(''); setCategoryFilter(''); sp.delete('formId'); setSp(sp, { replace: true }); }}><XCircle size={14} />مسح</button>}
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {loading && !overview ? <SkeletonCards n={6} /> : overview && (
        <>
          <div className="kpi-grid">
            <KpiCard tone="blue" icon={<FileText />} label="جلسات في النطاق" value={overview.totalSessions} hint={`${overview.publishedForms} نموذج منشور من ${overview.totalForms}`} />
            <KpiCard tone="green" icon={<CheckCircle2 />} label="ردود مكتملة" value={overview.completedSessions} hint={`نسبة الإكمال ${fmtNumber(overview.completionRate, 1)}% (${overview.completedSessions} من ${overview.finishedSessions ?? overview.totalSessions} جلسة منتهية)`} />
            <KpiCard tone="amber" icon={<TrendingDown />} label="نسبة الترك" value={`${fmtNumber(overview.abandonmentRate, 1)}%`} hint={`${overview.abandonedSessions ?? 0} جلسة متروكة من ${overview.finishedSessions ?? overview.totalSessions} · ${overview.expiredSessions ?? 0} منتهية الصلاحية`} />
            <KpiCard tone="purple" icon={<Clock />} label="متوسط وقت الإكمال" value={fmtDuration(overview.avgCompletionSeconds)} hint="للجلسات المكتملة" />
            <KpiCard tone="teal" icon={<Gauge />} label="متوسط درجة الاختبارات" value={overview.avgQuizScore != null ? `${fmtNumber(overview.avgQuizScore, 1)}%` : '—'} hint="للاختبارات المقيّمة" />
            <KpiCard tone="red" icon={<Users />} label="المشاركون" value={overview.totalParticipants} hint={`${overview.activeSessions} جلسة نشطة الآن`} />
          </div>

          <div className="grid-2 mb-3">
            <div className="card">
              <div className="card-head"><TrendingUp size={17} /> المشاركة عبر الوقت</div>
              <div className="card-body">
                {trend.length === 0 ? <div className="text-sm muted">لا توجد مشاركات في هذا النطاق.</div> : (
                  <div className="chart-box">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={trend} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
                        <defs>
                          <linearGradient id="anA" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#93c5fd" stopOpacity={0.5} /><stop offset="100%" stopColor="#93c5fd" stopOpacity={0.04} /></linearGradient>
                          <linearGradient id="anB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2563eb" stopOpacity={0.4} /><stop offset="100%" stopColor="#2563eb" stopOpacity={0.03} /></linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="date" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} />
                        <Tooltip /><Legend />
                        <Area type="monotone" dataKey="بدأت" stroke="#93c5fd" strokeWidth={2} fill="url(#anA)" />
                          <Area type="monotone" dataKey="مكتملة" stroke="#2563eb" strokeWidth={2.4} fill="url(#anB)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
            <div className="card">
              <div className="card-head"><BarChart3 size={17} /> الاختبارات مقابل الاستبيانات</div>
              <div className="card-body">
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={typeBars} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} />
                      <Tooltip /><Legend />
                      <Bar dataKey="نماذج" fill="#dbeafe" radius={[5, 5, 0, 0]} /><Bar dataKey="جلسات" fill="#93c5fd" radius={[5, 5, 0, 0]} /><Bar dataKey="مكتملة" fill="#2563eb" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          {/* Departments */}
          <div className="card mb-3">
            <div className="card-head"><Building2 size={17} /> التحليلات حسب الإدارة
              <span className="actions"><Badge color="blue">{depts.length} إدارة</Badge></span>
            </div>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>الإدارة</th><th>مشاركون</th><th>جلسات / مكتملة</th><th>متوسط الاختبارات</th><th>متوسط الاستبيانات</th><th>الرضا</th><th>الردود السلبية</th><th>ردود موسومة</th><th>أبرز المشكلات</th></tr>
                </thead>
                <tbody>
                  {depts.map((d, i) => (
                    <tr key={d.departmentId || i}>
                      <td className="fw-bold">{d.departmentName}</td>
                      <td className="num">{d.participants}</td>
                      <td className="num">{d.completed} / {d.sessions}</td>
                      <td>
                        {d.avgQuizScore != null ? (
                          <div><b className="num">{fmtNumber(d.avgQuizScore, 1)}%</b>
                            <div className="progress" style={{ height: 5, marginTop: 3 }}><span style={{ width: `${Math.min(100, d.avgQuizScore)}%` }} /></div>
                          </div>
                        ) : <span className="muted">—</span>}
                      </td>
                      <td className="num">{d.avgSurveyRating != null ? `${fmtNumber(d.avgSurveyRating, 2)} / 5` : '—'}</td>
                      <td>
                        <div className="progress green" style={{ height: 6, width: 80 }}><span style={{ width: `${Math.min(100, d.positiveRate)}%` }} /></div>
                        <span className="text-xs muted num">{fmtNumber(d.positiveRate, 1)}% ({d.positiveCount ?? 0} من {(d.positiveCount ?? 0) + (d.neutralCount ?? 0) + (d.negativeCount ?? 0)})</span>
                      </td>
                      <td>
                        <Badge color={d.negativeRate >= 40 ? 'red' : d.negativeRate >= 20 ? 'amber' : 'green'}>{fmtNumber(d.negativeRate, 1)}%</Badge>
                        <div className="text-xs muted num mt-1">{d.negativeCount ?? 0} إجابة سلبية</div>
                      </td>
                      <td className="num">{d.flaggedAnswers}</td>
                      <td style={{ maxWidth: 280 }}>
                        <div className="row-wrap">
                          {d.topIssues.length === 0 && <span className="muted text-xs">—</span>}
                          {d.topIssues.slice(0, 3).map((is, xi) => (
                            <span key={xi} className="badge red" title={`${is.responses} إجابة · متوسط ${is.avgRating ?? '—'} · سلبي ${fmtNumber(is.negativeRate, 0)}% (${is.negativeCount ?? 0} من ${is.responses})`}>
                              {is.categoryName} <span className="num">×{is.responses}</span>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {depts.length === 0 && <tr><td colSpan={9} className="table-empty">لا توجد بيانات إدارات في هذا النطاق.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          {/* Categories */}
          <div className="grid-2 mb-3" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 420px)', alignItems: 'start' }}>
            <div className="card">
              <div className="card-head"><PieIcon size={17} /> التحليلات حسب التصنيف
                <span className="actions"><span className="text-xs muted">اضغط على أي تصنيف لعرض الاتجاه والمقارنة بين الإدارات</span></span>
              </div>
              <div className="table-scroll">
                <table className="table">
                  <thead><tr><th>التصنيف</th><th>الردود</th><th>متوسط التقييم</th><th>سلبي</th><th>إيجابي</th><th>الأكثر شيوعًا</th><th>وزن سلبي</th></tr></thead>
                  <tbody>
                    {cats.map(c => (
                      <tr key={c.categoryId} style={{ cursor: 'pointer' }} onClick={() => setCatDetail(c)}>
                        <td><span className="row" style={{ gap: 5 }}><span className="dot" style={{ background: c.color || 'var(--brand)' }} /><b>{c.name}</b></span>{c.parentId && <span className="text-xs muted">فرعي</span>}</td>
                        <td className="num">{c.responses}</td>
                        <td className="num">{c.avgRating != null ? fmtNumber(c.avgRating, 2) : '—'}</td>
                        <td>
                          <Badge color={c.negativeRate >= 40 ? 'red' : c.negativeRate >= 20 ? 'amber' : 'green'}>{fmtNumber(c.negativeRate, 1)}%</Badge>
                          <div className="text-xs muted num mt-1">{c.negativeCount ?? 0} من {(c.positiveCount ?? 0) + (c.neutralCount ?? 0) + (c.negativeCount ?? 0)}</div>
                        </td>
                        <td className="num text-sm">{fmtNumber(c.positiveRate, 1)}%<div className="text-xs muted">{c.positiveCount ?? 0} إجابة</div></td>
                        <td className="text-xs muted clip" style={{ maxWidth: 130 }}>{c.mostCommonAnswer || '—'}</td>
                        <td className="num">{fmtNumber(c.weightedNegative, 1)}</td>
                      </tr>
                    ))}
                    {cats.length === 0 && <tr><td colSpan={7} className="table-empty">لا توجد إجابات مصنفة بعد في هذا النطاق.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="col">
              <div className="card">
                <div className="card-head"><AlertTriangle size={17} /> المشكلات الصاعدة (مقارنة بالفترة السابقة)</div>
                <div className="card-body">
                  {emerging.length === 0 ? <div className="text-sm muted">لا توجد تصنيفات ارتفعت فيها الردود السلبية مؤخرًا.</div> : emerging.map((e, i) => (
                    <div key={i} className="stat-line">
                      <span><Badge color={e.growthPercent > 0 ? 'red' : 'green'}>{e.growthPercent > 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />} {fmtNumber(e.growthPercent, 0)}%</Badge> <b style={{ marginInlineStart: 5 }}>{e.categoryName}</b></span>
                      <span className="text-xs muted num">{e.recentNegative} حديثًا / {e.previousNegative} سابقًا</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card">
                <div className="card-head"><AlertTriangle size={17} /> أعلى التصنيفات تأثيرًا سلبيًا</div>
                <div className="card-body">
                  {topCats.length === 0 ? <div className="text-sm muted">لا توجد بيانات كافية.</div> : (
                    <div className="chart-box" style={{ height: 240 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topCats} layout="vertical" margin={{ top: 4, right: 10, left: 8, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                          <XAxis type="number" tickLine={false} axisLine={false} /><YAxis type="category" dataKey="name" width={95} tickLine={false} axisLine={false} />
                          <Tooltip />
                          <Bar dataKey="وزن السلبي" radius={[0, 6, 6, 0]}>
                            {topCats.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Question analytics */}
          <div className="card mb-3">
            <div className="card-head"><ListChecks size={17} /> تحليل الأسئلة
              <span className="actions">
                <select className="select input-sm" style={{ width: 220 }} value={formId} onChange={e => { setFormId(e.target.value); if (e.target.value) sp.set('formId', e.target.value); else sp.delete('formId'); setSp(sp, { replace: true }); }}>
                  <option value="">اختر نموذجًا أولًا...</option>
                  {forms.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
                </select>
                {builder && (
                  <select className="select input-sm" style={{ width: 260 }} value={qId} onChange={e => setQId(e.target.value)}>
                    {builder.questions.map((q, i) => <option key={q.id!} value={q.id!}>{i + 1}. {q.title.slice(0, 60)}</option>)}
                  </select>
                )}
              </span>
            </div>
            <div className="card-body">
              {!formId ? <EmptyState icon={<HelpCircle size={26} />} title="اختر نموذجًا لعرض تحليلات أسئلته" text="اختر نموذجًا من القائمة أعلاه ثم اختر سؤالًا لعرض توزيع الإجابات ومتوسط زمن الاستجابة والتخلي عن السؤال والمقارنة بين الإدارات." />
                : qLoading ? <SkeletonRows rows={3} /> : !qData ? <div className="text-sm muted">لا توجد بيانات تحليل لهذا السؤال بعد.</div> : (
                  <>
                    <div className="mb-2">
                      <div className="row-wrap"><Badge color="teal">{QUESTION_TYPE_LABEL[qData.type]}</Badge><b>{qData.title}</b><span className="text-xs muted">— {qData.formTitle}</span></div>
                    </div>
                    <div className="kpi-grid" style={{ marginBottom: 10 }}>
                      <div className="kpi blue"><span className="kpi-label">مرات العرض</span><span className="kpi-value">{qData.views}</span></div>
                      <div className="kpi green"><span className="kpi-label">إجمالي الإجابات</span><span className="kpi-value">{qData.totalAnswers}</span></div>
                      <div className="kpi amber"><span className="kpi-label">تعديلات الإجابة</span><span className="kpi-value">{qData.answerChanges}</span><span className="kpi-hint">مرات تغيير الإجابة</span></div>
                      <div className="kpi purple"><span className="kpi-label">متوسط زمن الإجابة</span><span className="kpi-value">{qData.avgResponseSeconds != null ? fmtDuration(qData.avgResponseSeconds) : '—'}</span></div>
                      <div className="kpi red"><span className="kpi-label">تخلٍّ بعد العرض</span><span className="kpi-value">{qData.abandonedAfterView}</span><span className="kpi-hint">جلسات تُركت بعد عرض السؤال</span></div>
                    </div>
                    <div className="grid-2">
                      <div>
                        {qData.rows && qData.rows.length > 0 ? (
                          <>
                            <div className="label mb-1">نتائج كل بند</div>
                            <div className="col" style={{ gap: 10 }}>
                              {qData.rows.map((r, ri) => (
                                <div key={ri}>
                                  <div className="fw-bold text-sm mb-1">{ri + 1}. {r.label || `بند ${ri + 1}`}</div>
                                  {r.distribution.every(d => d.count === 0) ? <div className="text-xs muted">لا توجد إجابات مسجلة لهذا البند.</div> : (
                                    <div className="col" style={{ gap: 6 }}>
                                      {r.distribution.filter(d => d.count > 0).map((d, i) => (
                                        <div key={i}>
                                          <div className="row-between text-sm"><span className="clip" style={{ maxWidth: 240 }}>{d.label}</span><span className="num"><b>{d.count}</b> <span className="muted">({fmtNumber(d.percent, 1)}%)</span></span></div>
                                          <div className="progress" style={{ height: 6, marginTop: 2 }}><span style={{ width: `${Math.min(100, d.percent)}%` }} /></div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="label mb-1">توزيع الإجابات {qData.mostSelected && <span className="muted">— الأكثر: {qData.mostSelected} · الأقل: {qData.leastSelected}</span>}</div>
                            {qData.distribution.length === 0 ? <div className="text-sm muted">لا توجد إجابات مسجلة.</div> : (
                              <>
                                <div className="chart-box" style={{ height: 200 }}>
                                  <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={qData.distribution} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                      <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 10 }} />
                                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} />
                                      <Tooltip />
                                      <Bar dataKey="count" name="عدد الإجابات" radius={[6, 6, 0, 0]}>
                                        {qData.distribution.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                                      </Bar>
                                    </BarChart>
                                  </ResponsiveContainer>
                                </div>
                                {qData.distribution.slice(0, 8).map((d, i) => (
                                  <div key={i} className="stat-line"><span className="clip" style={{ maxWidth: 300 }}>{d.label}</span><span className="num text-sm"><b>{d.count}</b> <span className="muted">({fmtNumber(d.percent, 1)}%)</span></span></div>
                                ))}
                              </>
                            )}
                          </>
                        )}
                      </div>
                      <div>
                        <div className="label mb-1">المقارنة بين الإدارات</div>
                        <div className="table-wrap"><table className="table">
                          <thead><tr><th>الإدارة</th><th>إجابات</th><th>متوسط رقمي</th></tr></thead>
                          <tbody>
                            {qData.byDepartment.map((d, i) => <tr key={i}><td>{d.departmentName}</td><td className="num">{d.answers}</td><td className="num">{d.avgNumeric != null ? fmtNumber(d.avgNumeric, 2) : '—'}</td></tr>)}
                            {qData.byDepartment.length === 0 && <tr><td colSpan={3} className="table-empty">لا توجد بيانات إدارات.</td></tr>}
                          </tbody>
                        </table></div>
                      </div>
                    </div>
                  </>
                )}
            </div>
          </div>

          {/* Responses review: one by one or a group together */}
          {canReview && (
            <div className="card mb-3">
              <div className="card-head"><ClipboardList size={17} /> مراجعة الردود
                <span className="actions">
                  {formId && (
                    <select className="select input-sm" style={{ width: 135 }} value={reviewStatus} onChange={e => setReviewStatus(e.target.value)}>
                      <option value="">كل الحالات</option>
                      {Object.entries(SESSION_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  )}
                  {reviewSelected.length > 0 && <Badge color="blue">محدد: {reviewSelected.length}</Badge>}
                </span>
              </div>
              <div className="card-body">
                {!formId ? (
                  <EmptyState icon={<ClipboardList size={26} />} title="اختر نموذجًا لمراجعة ردوده" text="بعد اختيار النموذج من الفلتر بالأعلى ستظهر هنا كل الردود. يمكنك مراجعة رد واحد أو تحديد مجموعة ردود وعرض إجاباتها معًا." />
                ) : (
                  <>
                    <div className="row-wrap mb-2">
                      <button className="btn btn-soft btn-sm" disabled={reviewPageItems.length === 0} onClick={toggleAllReviewPage}>
                        <CheckCircle2 size={14} />{allReviewPageSelected ? 'إلغاء تحديد الصفحة' : 'تحديد كل الصفحة'}
                      </button>
                      <button className="btn btn-brand btn-sm" disabled={reviewSelected.length === 0 || reviewLoadingDetail} onClick={() => openReview(reviewSelected)}>
                        <Eye size={14} />مراجعة الردود المحددة ({reviewSelected.length})
                      </button>
                      {reviewSelected.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setReviewSelected([])}><XCircle size={14} />مسح التحديد</button>}
                      <span className="text-xs muted" style={{ marginInlineStart: 'auto' }}>{reviewRows ? `${reviewRows.total} رد` : ''}</span>
                    </div>
                    {reviewLoading && !reviewRows ? <SkeletonRows rows={4} /> : (
                      <div className="table-wrap">
                        <div className="table-scroll">
                          <table className="table">
                            <thead><tr><th style={{ width: 36 }}></th><th>المشارك</th><th>الحالة</th><th>البدء</th><th>الإكمال</th><th>الدرجة</th><th></th></tr></thead>
                            <tbody>
                              {reviewPageItems.map(s => (
                                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => toggleReview(s.id)}>
                                  <td onClick={e => e.stopPropagation()}><input type="checkbox" checked={reviewSelected.includes(s.id)} onChange={() => toggleReview(s.id)} /></td>
                                  <td className="fw-bold text-sm">{s.isAnonymous ? <span className="row" style={{ gap: 5 }}><Badge color="purple">مجهول</Badge><span className="mono text-xs">{s.anonymousId}</span></span> : (s.participantName || '—')}</td>
                                  <td><Badge color={SESSION_STATUS_COLOR[s.status]}>{SESSION_STATUS_LABEL[s.status] || s.status}</Badge></td>
                                  <td className="text-xs muted nowrap">{fmtDateTime(s.startedAt)}</td>
                                  <td className="num text-xs">{fmtNumber(s.completionPercent, 0)}% ({s.answeredQuestions}/{s.totalQuestions})</td>
                                  <td className="num text-xs">{s.formType === 'Quiz' && s.percentage != null ? `${fmtNumber(s.percentage, 1)}% (${fmtNumber(s.score ?? 0, 1)}/${fmtNumber(s.maxScore ?? 0, 1)})` : '—'}</td>
                                  <td onClick={e => e.stopPropagation()}>
                                    <div className="actions">
                                      <button className="btn btn-soft btn-sm" onClick={() => openReview([s.id])}><Eye size={14} />مراجعة</button>
                                      <button className="btn btn-outline btn-sm" title="فتح صفحة الرد الكاملة" onClick={() => navigate(`/sessions/${s.id}`)}><FileText size={14} /></button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                              {reviewPageItems.length === 0 && <tr><td colSpan={7} className="table-empty">لا توجد ردود لهذا النموذج في هذا الفلتر.</td></tr>}
                            </tbody>
                          </table>
                        </div>
                        {reviewRows && reviewRows.total > reviewRows.pageSize && (
                          <Pagination page={reviewRows.page} pageSize={reviewRows.pageSize} total={reviewRows.total} onChange={setReviewPage} />
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Cross-company (super admin) */}
          {isSuperAdmin && compare.length > 0 && (
            <div className="card mb-3">
              <div className="card-head"><Building2 size={17} /> مقارنة الشركات (عرض عام — متاح لمدير المنصة فقط)</div>
              <div className="table-scroll">
                <table className="table">
                  <thead><tr><th>الشركة</th><th>الحالة</th><th>نماذج</th><th>جلسات</th><th>مكتملة</th><th>نسبة الإكمال</th><th>متوسط الاختبارات</th><th>متوسط الاستبيانات</th><th>الردود السلبية</th><th>مشاركون</th></tr></thead>
                  <tbody>
                    {compare.map(c => (
                      <tr key={c.companyId}>
                        <td className="fw-bold">{c.companyName}</td><td><Badge color={c.status === 'Active' ? 'green' : 'amber'}>{c.status}</Badge></td>
                        <td className="num">{c.forms}</td><td className="num">{c.sessions}</td><td className="num">{c.completed}</td>
                        <td className="num">{fmtNumber(c.completionRate, 1)}% <span className="text-xs muted">({c.completed} من {c.sessions})</span></td><td className="num">{c.avgQuizScore != null ? fmtNumber(c.avgQuizScore, 1) + '%' : '—'}</td>
                        <td className="num">{c.avgSurveyRating != null ? fmtNumber(c.avgSurveyRating, 2) : '—'}</td><td className="num">{fmtNumber(c.negativeRate, 1)}% <span className="text-xs muted">({c.negativeCount ?? 0} من {c.sentimentTotal ?? 0})</span></td><td className="num">{c.participants}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Category detail modal */}
      <Modal open={!!catDetail} title={`تحليل التصنيف: ${catDetail?.name || ''}`} icon={<PieIcon size={18} />} onClose={() => setCatDetail(null)} size="wide">
        {catDetail && (
          <>
            <div className="kpi-grid">
              <div className="kpi blue"><span className="kpi-label">الردود</span><span className="kpi-value">{catDetail.responses}</span></div>
              <div className="kpi green"><span className="kpi-label">متوسط التقييم</span><span className="kpi-value">{catDetail.avgRating != null ? fmtNumber(catDetail.avgRating, 2) : '—'}</span></div>
              <div className="kpi red"><span className="kpi-label">نسبة السلبية</span><span className="kpi-value">{fmtNumber(catDetail.negativeRate, 1)}%</span><span className="kpi-hint">{catDetail.negativeCount ?? 0} إجابة سلبية من {(catDetail.positiveCount ?? 0) + (catDetail.neutralCount ?? 0) + (catDetail.negativeCount ?? 0)} مُقيّمة</span></div>
              <div className="kpi teal"><span className="kpi-label">نسبة الإيجابية</span><span className="kpi-value">{fmtNumber(catDetail.positiveRate, 1)}%</span><span className="kpi-hint">{catDetail.positiveCount ?? 0} إجابة إيجابية من {(catDetail.positiveCount ?? 0) + (catDetail.neutralCount ?? 0) + (catDetail.negativeCount ?? 0)} مُقيّمة</span></div>
            </div>
            {catDetail.mostCommonAnswer && <div className="text-sm mb-2">الأكثر شيوعًا: <b>{catDetail.mostCommonAnswer}</b> · وزن التأثير السلبي: <b className="num">{fmtNumber(catDetail.weightedNegative, 1)}</b></div>}
            <div className="label mb-1">الاتجاه عبر الفترات</div>
            {catDetail.trend.length === 0 ? <div className="text-sm muted mb-2">لا توجد بيانات اتجاه.</div> : (
              <>
                <div className="chart-box mb-2" style={{ height: 210 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={catDetail.trend.map(t => ({ period: t.period, الردود: t.responses, 'نسبة السلبية': Number(t.negativeRate.toFixed(1)) }))} margin={{ top: 6, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="period" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} width={34} />
                      <Tooltip /><Legend />
                      <Area type="monotone" dataKey="الردود" stroke="#2563eb" fill="#93c5fd" fillOpacity={0.35} />
                          <Area type="monotone" dataKey="نسبة السلبية" stroke="#e11d48" fill="#fecdd3" fillOpacity={0.35} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-xs muted mb-2">
                  {catDetail.trend.map((t, i) => <span key={i} style={{ marginInlineEnd: 10 }}>{t.period}: {t.responses} رد ({fmtNumber(t.negativeRate, 0)}% سلبي)</span>)}
                </div>
              </>
            )}
            <div className="label mb-1">المقارنة بين الإدارات</div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>الإدارة</th><th>الردود</th><th>متوسط التقييم</th><th>نسبة السلبية</th><th>عدد السلبي</th></tr></thead>
              <tbody>
                {catDetail.byDepartment.map((d, i) => (
                  <tr key={i}><td>{d.departmentName}</td><td className="num">{d.responses}</td><td className="num">{d.avgRating != null ? fmtNumber(d.avgRating, 2) : '—'}</td><td><Badge color={d.negativeRate >= 40 ? 'red' : d.negativeRate >= 20 ? 'amber' : 'green'}>{fmtNumber(d.negativeRate, 1)}%</Badge></td><td className="num">{d.negativeCount ?? 0} من {(d.positiveCount ?? 0) + (d.neutralCount ?? 0) + (d.negativeCount ?? 0)}</td></tr>
                ))}
                {catDetail.byDepartment.length === 0 && <tr><td colSpan={5} className="table-empty">لا توجد بيانات.</td></tr>}
              </tbody>
            </table></div>
          </>
        )}
      </Modal>

      {/* Responses review modal: one response or a group side by side */}
      <Modal open={reviewOpen} title={`مراجعة ${reviewCount} رد`} icon={<ClipboardList size={18} />} onClose={() => setReviewOpen(false)} size="wide">
        {reviewLoadingDetail ? <SkeletonRows rows={6} /> : reviewError ? <Alert kind="error">{reviewError}</Alert> : reviewDetails.length === 0 ? <EmptyState title="لا توجد ردود للعرض" /> : (
          <div className="col" style={{ gap: 14, maxHeight: '70vh', overflowY: 'auto' }}>
            {reviewDetails.map((r, idx) => (
              <div key={r.id} className="card" style={{ boxShadow: 'none' }}>
                <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <b>{idx + 1}. {r.isAnonymous ? `مجهول (${r.anonymousId || '—'})` : (r.participant?.fullName || '—')}</b>
                    <Badge color={SESSION_STATUS_COLOR[r.status]}>{SESSION_STATUS_LABEL[r.status] || r.status}</Badge>
                  </span>
                  <span className="actions">
                    <span className="text-xs muted num">{fmtDateTime(r.submittedAt || r.startedAt)}</span>
                    <button className="btn btn-soft btn-sm" onClick={() => { setReviewOpen(false); navigate(`/sessions/${r.id}`); }}><Eye size={14} />فتح الصفحة الكاملة</button>
                  </span>
                </div>
                <div className="card-body">
                  <div className="text-xs muted mb-2">
                    النموذج: {r.formTitle} · {r.formType === 'Quiz' ? 'اختبار' : 'استبيان'} · الإصدار v{r.formVersionNumber}
                    {r.departmentName ? ` · الإدارة: ${r.departmentName}` : ''}
                    {r.participant?.employeeId ? ` · الرقم الوظيفي: ${r.participant.employeeId}` : ''}
                    {' '}· الإجابات: {r.answers.filter(a => a.isAnswered).length} من {r.totalQuestions}
                    {r.percentage != null ? ` · الدرجة: ${fmtNumber(r.percentage, 1)}%` : ''}
                    {r.durationSeconds != null ? ` · المدة: ${fmtDuration(r.durationSeconds)}` : ''}
                  </div>
                  <div className="table-wrap">
                    <div className="table-scroll">
                      <table className="table">
                        <thead><tr><th style={{ width: 34 }}>#</th><th>السؤال</th><th>الإجابة</th>{r.formType === 'Quiz' && <th>النتيجة</th>}</tr></thead>
                        <tbody>
                          {r.answers.map(a => (
                            <tr key={a.formQuestionId}>
                              <td className="num text-xs muted">{a.order}</td>
                              <td className="text-sm" style={{ maxWidth: 340 }}>{a.questionTitle}</td>
                              <td className="fw-bold text-sm" style={{ whiteSpace: 'pre-wrap' }}>{a.isAnswered ? (a.displayValue || '—') : <span className="muted fw-normal">لم يجب</span>}</td>
                              {r.formType === 'Quiz' && (
                                <td>
                                  {a.isAnswered ? (a.isCorrect ? <Badge color="green">صحيحة</Badge> : <Badge color="red">خاطئة</Badge>) : <span className="muted">—</span>}
                                  {a.isAnswered && a.score != null && <span className="text-xs muted num"> {fmtNumber(a.score, 1)}/{fmtNumber(a.maxScore ?? 0, 1)}</span>}
                                </td>
                              )}
                            </tr>
                          ))}
                          {r.answers.length === 0 && <tr><td colSpan={r.formType === 'Quiz' ? 4 : 3} className="table-empty">لا توجد أسئلة في هذا الرد.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
