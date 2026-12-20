import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, ClipboardList, FileSpreadsheet, FileText, Gauge, HelpCircle, ListChecks, RefreshCw, TrendingDown, Users } from 'lucide-react';
import { analyticsApi, sessionsApi } from '../services/endpoints';
import { Alert, Badge, EmptyState, KpiCard, PageHeader, SkeletonCards, SkeletonRows, Tabs, useToast } from '../components/ui';
import {
  QUESTION_TYPE_LABEL, SESSION_STATUS_COLOR, SESSION_STATUS_LABEL, fmtDateTime, fmtDuration, fmtNumber,
  type FormQuestionBrief, type OverviewDto, type QuestionAnalytics, type SessionListItem,
} from '../types';

/** Dedicated page for per-form viewer accounts: shows stats + responses of their single form only. */
export default function RestrictedStats() {
  const toast = useToast();
  const [tab, setTab] = useState('stats');
  const [overview, setOverview] = useState<OverviewDto | null>(null);
  const [questions, setQuestions] = useState<FormQuestionBrief[]>([]);
  const [qId, setQId] = useState('');
  const [qData, setQData] = useState<QuestionAnalytics | null>(null);
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [qLoading, setQLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [o, qs, sess] = await Promise.all([
        analyticsApi.overview({}),
        analyticsApi.formQuestions(),
        sessionsApi.list({ pageSize: 25 }).catch(() => ({ items: [], total: 0, page: 1, pageSize: 25 })),
      ]);
      setOverview(o); setQuestions(qs); setSessions(sess.items);
      setQId(prev => (prev && qs.some(q => q.id === prev) ? prev : (qs[0]?.id || '')));
    } catch (e: any) { setError(e?.message || 'فشل تحميل الإحصائيات'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!qId) { setQData(null); return; }
    setQLoading(true);
    analyticsApi.question(qId, {}).then(setQData).catch(() => setQData(null)).finally(() => setQLoading(false));
  }, [qId]);

  const refresh = () => { load(); toast.info('تم تحديث البيانات'); };
  const exportExcel = async () => {
    setExporting(true);
    try { await analyticsApi.formExportExcel(); toast.success('تم تنزيل شيت Excel'); }
    catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
    finally { setExporting(false); }
  };

  return (
    <>
      <PageHeader title="إحصائيات النموذج" icon={<BarChart3 size={22} />}
        sub="عرض إحصائيات وردود النموذج المرتبط بحسابك فقط"
        actions={<>
          <button className="btn btn-outline-brand" disabled={exporting} title="تنزيل شيت Excel بأسئلة النموذج في الأعمدة والمشاركين في الصفوف" onClick={exportExcel}>
            <FileSpreadsheet size={16} />{exporting ? '...' : 'تصدير شيت Excel'}
          </button>
          <button className="btn btn-outline" onClick={refresh}><RefreshCw size={16} />تحديث</button>
        </>} />

      {error && <Alert kind="error">{error}</Alert>}

      <Tabs active={tab} onChange={setTab} tabs={[
        { key: 'stats', label: 'الإحصائيات', icon: <BarChart3 size={15} /> },
        { key: 'responses', label: 'الردود', icon: <ClipboardList size={15} /> },
      ]} />

      {tab === 'stats' && (loading && !overview ? <SkeletonCards n={5} /> : overview && (
        <>
          <div className="kpi-grid mb-3">
            <KpiCard tone="blue" icon={<FileText />} label="إجمالي الجلسات" value={overview.totalSessions} hint={`${overview.activeSessions} جلسة نشطة`} />
            <KpiCard tone="green" icon={<CheckCircle2 />} label="ردود مكتملة" value={overview.completedSessions} hint={`نسبة الإكمال ${fmtNumber(overview.completionRate, 1)}%`} />
            <KpiCard tone="amber" icon={<TrendingDown />} label="نسبة الترك" value={`${fmtNumber(overview.abandonmentRate, 1)}%`} hint="جلسات غير مكتملة" />
            <KpiCard tone="purple" icon={<Clock />} label="متوسط وقت الإكمال" value={fmtDuration(overview.avgCompletionSeconds)} hint="للجلسات المكتملة" />
            <KpiCard tone="teal" icon={<Gauge />} label="متوسط الدرجات" value={overview.avgQuizScore != null ? `${fmtNumber(overview.avgQuizScore, 1)}%` : '—'} hint="للاختبارات المقيّمة" />
            <KpiCard tone="red" icon={<Users />} label="المشاركون" value={overview.totalParticipants} hint="إجمالي المشاركين" />
          </div>

          <div className="card mb-3">
            <div className="card-head"><ListChecks size={17} /> تحليل الأسئلة
              <span className="actions">
                <select className="select input-sm" style={{ width: 300 }} value={qId} onChange={e => setQId(e.target.value)}>
                  {questions.map((q, i) => <option key={q.id} value={q.id}>{i + 1}. {q.title.slice(0, 70)}</option>)}
                </select>
              </span>
            </div>
            <div className="card-body">
              {questions.length === 0 ? <EmptyState icon={<HelpCircle size={26} />} title="لا توجد أسئلة منشورة" text="لم يتم نشر أسئلة لهذا النموذج بعد." />
                : qLoading ? <SkeletonRows rows={3} /> : !qData ? <div className="text-sm muted">لا توجد بيانات تحليل لهذا السؤال بعد.</div> : (
                  <>
                    <div className="mb-2"><div className="row-wrap"><Badge color="teal">{QUESTION_TYPE_LABEL[qData.type]}</Badge><b>{qData.title}</b></div></div>
                    <div className="kpi-grid" style={{ marginBottom: 10 }}>
                      <div className="kpi blue"><span className="kpi-label">مرات العرض</span><span className="kpi-value">{qData.views}</span></div>
                      <div className="kpi green"><span className="kpi-label">إجمالي الإجابات</span><span className="kpi-value">{qData.totalAnswers}</span></div>
                      <div className="kpi purple"><span className="kpi-label">متوسط زمن الإجابة</span><span className="kpi-value">{qData.avgResponseSeconds != null ? fmtDuration(qData.avgResponseSeconds) : '—'}</span></div>
                    </div>
                    {qData.rows && qData.rows.length > 0 ? (
                      <div className="col" style={{ gap: 12 }}>
                        {qData.rows.map((r, ri) => (
                          <div key={ri}>
                            <div className="fw-bold text-sm mb-1">{ri + 1}. {r.label || `بند ${ri + 1}`}</div>
                            {r.distribution.every(d => d.count === 0) ? <div className="text-xs muted">لا توجد إجابات مسجلة لهذا البند.</div> : (
                              <div className="col" style={{ gap: 6 }}>
                                {r.distribution.map((d, i) => (
                                  <div key={i}>
                                    <div className="row-between text-sm">
                                      <span className="clip" style={{ maxWidth: '75%' }}>{d.label}</span>
                                      <span className="num"><b>{d.count}</b> <span className="muted">({fmtNumber(d.percent, 1)}%)</span></span>
                                    </div>
                                    <div className="progress" style={{ height: 7, marginTop: 3 }}><span style={{ width: `${Math.min(100, d.percent)}%` }} /></div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : <>
                      <div className="label mb-1">توزيع الإجابات {qData.mostSelected && <span className="muted">— الأكثر: {qData.mostSelected} · الأقل: {qData.leastSelected}</span>}</div>
                      {qData.distribution.length === 0 ? <div className="text-sm muted">لا توجد إجابات مسجلة.</div> : (
                        <div className="col" style={{ gap: 8 }}>
                          {qData.distribution.map((d, i) => (
                            <div key={i}>
                              <div className="row-between text-sm">
                                <span className="clip" style={{ maxWidth: '75%' }}>{d.label}</span>
                                <span className="num"><b>{d.count}</b> <span className="muted">({fmtNumber(d.percent, 1)}%)</span></span>
                              </div>
                              <div className="progress" style={{ height: 7, marginTop: 3 }}><span style={{ width: `${Math.min(100, d.percent)}%` }} /></div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>}
                  </>
                )}
            </div>
          </div>
        </>
      ))}

      {tab === 'responses' && (loading ? <SkeletonRows rows={6} /> : (
        <div className="card">
          <div className="card-head"><ClipboardList size={17} /> الردود</div>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>المشارك</th><th>الحالة</th><th>البدء</th><th>الإكمال</th><th>الأسئلة</th><th>الدرجة</th></tr></thead>
              <tbody>
                {sessions.map(s => (
                  <tr key={s.id}>
                    <td className="fw-bold">{s.isAnonymous ? 'مجهول' : (s.participantName || '—')}</td>
                    <td><Badge color={SESSION_STATUS_COLOR[s.status]}>{SESSION_STATUS_LABEL[s.status] || s.status}</Badge></td>
                    <td className="text-xs muted">{fmtDateTime(s.startedAt)}</td>
                    <td className="text-xs muted">{fmtDateTime(s.submittedAt)}</td>
                    <td className="num">{s.answeredQuestions} / {s.totalQuestions}</td>
                    <td className="num">{s.percentage != null ? `${fmtNumber(s.percentage, 1)}%` : '—'}</td>
                  </tr>
                ))}
                {sessions.length === 0 && <tr><td colSpan={6} className="table-empty">لا توجد ردود بعد.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
