import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CheckCircle2, Clock, Eye, EyeOff, FileSpreadsheet, FileText, Gauge, HelpCircle, Lock, LogOut, TrendingDown, UserRound, Users } from 'lucide-react';
import { formStatsApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, EmptyState, KpiCard, PageLoader, useToast } from '../components/ui';
import { FORM_STATUS_COLOR, FORM_STATUS_LABEL, FORM_TYPE_LABEL, QUESTION_TYPE_LABEL, fmtDuration, fmtNumber, type PublicFormStats } from '../types';

/** Login-gated statistics page for a single form (/stats/:token). */
export default function PublicStats() {
  const { token } = useParams<{ token: string }>();
  const { user, loading: authLoading, login, logout } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<PublicFormStats | null>(null);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number>(0);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Load stats only after login.
  useEffect(() => {
    if (authLoading) return;
    if (!user) { setData(null); setError(''); setErrorStatus(0); return; }
    if (!token) { setError('رابط الإحصائيات غير صالح'); setErrorStatus(404); return; }
    let alive = true;
    setLoading(true); setError(''); setErrorStatus(0);
    formStatsApi.get(token)
      .then(res => { if (alive) setData(res); })
      .catch((e: any) => { if (alive) { setData(null); setError(e?.message || 'تعذر تحميل الإحصائيات'); setErrorStatus(e?.status || 0); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [token, user, authLoading]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setAuthError('يرجى إدخال اسم المستخدم وكلمة المرور'); return; }
    setBusy(true); setAuthError('');
    try {
      await login(username.trim(), password);
    } catch (err: any) {
      setAuthError(err?.message || 'بيانات الدخول غير صحيحة');
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><PageLoader /></div>;

  // ── Login screen ──
  if (!user) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <div className="card card-pad" style={{ width: '100%', maxWidth: 430, padding: 26 }}>
          <div className="col" style={{ gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <img src="/unigroup-logo.webp" alt="Uni-Group" style={{ width: 112, height: 'auto', display: 'block' }} />
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>إحصائيات النموذج</div>
              <div className="text-sm muted" style={{ marginTop: 4 }}>سجّل الدخول باسم المستخدم وكلمة المرور الخاصة بمشرف الإحصائيات</div>
            </div>
            {authError && <Alert kind="error">{authError}</Alert>}
            <form onSubmit={submit} className="col" style={{ gap: 12 }}>
              <div className="field">
                <label>اسم المستخدم أو البريد الإلكتروني</label>
                <input className="input" dir="ltr" type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="form-xxxx" autoComplete="username" autoFocus />
              </div>
              <div className="field">
                <label>كلمة المرور</label>
                <div style={{ position: 'relative' }}>
                  <input className="input" dir="ltr" style={{ paddingInlineEnd: 38 }} type={showPwd ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
                  <button type="button" className="icon-btn" style={{ position: 'absolute', insetInlineEnd: 4, top: '50%', transform: 'translateY(-50%)' }} onClick={() => setShowPwd(s => !s)} aria-label="إظهار كلمة المرور">
                    {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              <button className="btn btn-primary btn-lg w-100" type="submit" disabled={busy} style={{ marginTop: 4 }}>
                {busy ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : <Lock size={16} />}
                <span>دخول إلى الإحصائيات</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const shell = (children: React.ReactNode) => (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', padding: '20px 14px 40px' }}>
      <div style={{ maxWidth: 1080, margin: '0 auto' }}>{children}</div>
    </div>
  );

  if (loading && !data) return shell(
    <div className="card card-pad" style={{ minHeight: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><PageLoader /></div>
  );

  if (error && !data) {
    const forbidden = errorStatus === 403;
    return shell(
      <div className="card card-pad" style={{ maxWidth: 520, margin: '40px auto', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
          <img src="/unigroup-logo.webp" alt="Uni-Group" style={{ width: 92, height: 'auto', display: 'block' }} />
        </div>
        <EmptyState icon={forbidden ? <Lock size={26} /> : <HelpCircle size={26} />}
          title={forbidden ? 'ليست لديك صلاحية' : 'رابط الإحصائيات غير متاح'}
          text={forbidden ? 'هذا الحساب لا يملك صلاحية عرض إحصائيات هذا النموذج. سجّل الخروج ثم ادخل ببيانات مشرف الإحصائيات الصحيحة.' : (error || 'تحقق من الرابط وحاول مرة أخرى.')} />
        <div className="row-wrap" style={{ justifyContent: 'center', marginTop: 14 }}>
          <button className="btn btn-outline" onClick={async () => { await logout(); }}><LogOut size={15} />تسجيل الخروج</button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { overview, questions } = data;
  const trend = (overview.participationByDay || []).map(p => ({ date: p.date.slice(5), بدأت: p.started, مكتملة: p.completed }));

  return shell(
    <>
      <div className="card card-pad mb-3" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <img src="/unigroup-logo.webp" alt="Uni-Group" style={{ width: 64, height: 'auto', display: 'block', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="row-wrap" style={{ gap: 8 }}>
            <h1 style={{ fontSize: '1.1rem', margin: 0 }}>{data.title}</h1>
            <Badge color={data.type === 'Quiz' ? 'teal' : 'blue'}>{FORM_TYPE_LABEL[data.type] || data.type}</Badge>
            <Badge color={FORM_STATUS_COLOR[data.status]}>{FORM_STATUS_LABEL[data.status] || data.status}</Badge>
          </div>
          <div className="text-sm muted" style={{ marginTop: 4 }}>
            <BarChart3 size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />إحصائيات هذا النموذج فقط
          </div>
        </div>
        <div className="row" style={{ gap: 8, marginInlineStart: 'auto' }}>
          <span className="text-xs muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><UserRound size={13} />{user.fullName}</span>
          <button className="btn btn-outline btn-sm" disabled={exporting} title="تنزيل شيت Excel بأسئلة النموذج في الأعمدة والمشاركين في الصفوف"
            onClick={async () => {
              setExporting(true);
              try { await formStatsApi.exportExcel(token || '', data.title); toast.success('تم تنزيل شيت Excel'); }
              catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
              finally { setExporting(false); }
            }}>
            <FileSpreadsheet size={14} />{exporting ? '...' : 'تصدير Excel'}
          </button>
          <button className="btn btn-outline btn-sm" onClick={async () => { await logout(); }}><LogOut size={14} />خروج</button>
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
                <span className="text-xs muted" style={{ marginInlineStart: 'auto' }}>
                  إجابات: <b className="num">{q.totalAnswers}</b> · مرات العرض: <b className="num">{q.views}</b>
                  {q.avgResponseSeconds != null ? <> · متوسط الزمن: <b className="num">{fmtDuration(q.avgResponseSeconds)}</b></> : null}
                </span>
              </div>
              {q.rows && q.rows.length > 0 ? (
                <div className="col" style={{ gap: 12 }}>
                  {q.rows.map((r, ri) => (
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
              ) : q.distribution.length === 0 ? <div className="text-sm muted">لا توجد إجابات مسجلة بعد.</div> : (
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
    </>
  );
}
