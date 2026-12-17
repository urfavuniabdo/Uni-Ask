import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CheckCircle2, Clock, FileText, Gauge, HelpCircle, TrendingDown, Users } from 'lucide-react';
import { publicStatsApi } from '../services/endpoints';
import { BrandLogo } from '../components/BrandLogo';
import { Badge, EmptyState, KpiCard, PageLoader } from '../components/ui';
import { FORM_STATUS_COLOR, FORM_STATUS_LABEL, FORM_TYPE_LABEL, QUESTION_TYPE_LABEL, fmtDuration, fmtNumber, type PublicFormStats } from '../types';

/** Public read-only statistics page for a single form (/stats/:token). No login needed. */
export default function PublicStats() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicFormStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!token) { setError('رابط الإحصائيات غير صالح'); setLoading(false); return; }
      setLoading(true); setError('');
      try {
        const res = await publicStatsApi.get(token);
        if (alive) setData(res);
      } catch (e: any) {
        if (alive) setError(e?.message || 'رابط الإحصائيات غير صالح أو غير متاح');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [token]);

  if (loading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><PageLoader /></div>;

  if (error || !data) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
        <span className="auth-logo-plate"><BrandLogo /></span>
        <EmptyState icon={<HelpCircle size={26} />} title="رابط الإحصائيات غير متاح" text={error || 'تحقق من الرابط وحاول مرة أخرى.'} />
      </div>
    );
  }

  const { overview, questions } = data;
  const trend = (overview.participationByDay || []).map(p => ({ date: p.date.slice(5), بدأت: p.started, مكتملة: p.completed }));

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', padding: '22px 16px 40px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }} className="col" >
        <div className="card card-pad mb-3" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span className="auth-logo-plate"><BrandLogo /></span>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="row-wrap" style={{ gap: 8 }}>
              <h1 style={{ fontSize: '1.15rem', margin: 0 }}>{data.title}</h1>
              <Badge color={data.type === 'Quiz' ? 'teal' : 'blue'}>{FORM_TYPE_LABEL[data.type] || data.type}</Badge>
              <Badge color={FORM_STATUS_COLOR[data.status]}>{FORM_STATUS_LABEL[data.status] || data.status}</Badge>
            </div>
            <div className="text-sm muted" style={{ marginTop: 4 }}><BarChart3 size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />إحصائيات هذا النموذج فقط</div>
          </div>
        </div>

        <div className="kpi-grid mb-3">
          <KpiCard tone="blue" icon={<FileText />} label="إجمالي الجلسات" value={overview.totalSessions} hint={`${overview.activeSessions} جلسة نشطة`} />
          <KpiCard tone="green" icon={<CheckCircle2 />} label="ردود مكتملة" value={overview.completedSessions} hint={`نسبة الإكمال ${fmtNumber(overview.completionRate, 1)}%`} />
          <KpiCard tone="amber" icon={<TrendingDown />} label="نسبة الترك" value={`${fmtNumber(overview.abandonmentRate, 1)}%`} hint="جلسات غير مكتملة" />
          <KpiCard tone="purple" icon={<Clock />} label="متوسط وقت الإكمال" value={fmtDuration(overview.avgCompletionSeconds)} hint="للجلسات المكتملة" />
          <KpiCard tone="teal" icon={<Gauge />} label="متوسط الدرجات" value={overview.avgQuizScore != null ? `${fmtNumber(overview.avgQuizScore, 1)}%` : '—'} hint="للاختبارات المقيّمة" />
        </div>

        {trend.length > 0 && (
          <div className="card mb-3">
            <div className="card-head"><Users size={17} /> المشاركة عبر الوقت</div>
            <div className="card-body">
              <div className="chart-box">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trend} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
                    <defs>
                      <linearGradient id="psA" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#93c5fd" stopOpacity={0.5} /><stop offset="100%" stopColor="#93c5fd" stopOpacity={0.04} /></linearGradient>
                      <linearGradient id="psB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2563eb" stopOpacity={0.4} /><stop offset="100%" stopColor="#2563eb" stopOpacity={0.03} /></linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} />
                    <Tooltip />
                    <Area type="monotone" dataKey="بدأت" stroke="#93c5fd" strokeWidth={2} fill="url(#psA)" />
                    <Area type="monotone" dataKey="مكتملة" stroke="#2563eb" strokeWidth={2.4} fill="url(#psB)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-head"><BarChart3 size={17} /> نتائج الأسئلة</div>
          <div className="card-body col" style={{ gap: 14 }}>
            {questions.length === 0 && <div className="text-sm muted">لا توجد أسئلة منشورة لهذا النموذج بعد.</div>}
            {questions.map((q, qi) => (
              <div key={q.formQuestionId} className="card card-pad">
                <div className="row-wrap mb-2">
                  <Badge color="teal">{QUESTION_TYPE_LABEL[q.type] || q.type}</Badge>
                  <b>{qi + 1}. {q.title}</b>
                  <span className="text-xs muted" style={{ marginInlineStart: 'auto' }}>إجابات: <b className="num">{q.totalAnswers}</b> · مرات العرض: <b className="num">{q.views}</b>{q.avgResponseSeconds != null ? <> · متوسط الزمن: <b className="num">{fmtDuration(q.avgResponseSeconds)}</b></> : null}</span>
                </div>
                {q.distribution.length === 0 ? <div className="text-sm muted">لا توجد إجابات مسجلة بعد.</div> : (
                  <>
                    {q.mostSelected && <div className="text-xs muted mb-2">الأكثر اختيارًا: <b>{q.mostSelected}</b>{q.leastSelected ? <> · الأقل: <b>{q.leastSelected}</b></> : null}</div>}
                    <div className="col" style={{ gap: 8 }}>
                      {q.distribution.map((d, i) => (
                        <div key={i}>
                          <div className="row-between text-sm">
                            <span className="clip" style={{ maxWidth: '75%' }}>{d.label}</span>
                            <span className="num"><b>{d.count}</b> <span className="muted">({fmtNumber(d.percent, 1)}%)</span></span>
                          </div>
                          <div className="progress" style={{ height: 7, marginTop: 3 }}><span style={{ width: `${Math.min(100, d.percent)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
