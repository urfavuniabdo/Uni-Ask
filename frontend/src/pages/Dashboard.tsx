import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowUpRight, BarChart3, BookOpenCheck, Building2, CheckCircle2, ChevronLeft, ClipboardList,
  Clock, FileSpreadsheet, FileText, FolderTree, Gauge, PlusCircle, Radio, ScrollText, Sparkles, TrendingUp, Users,
} from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../state/AuthContext';
import { analyticsApi, companiesApi, sessionsApi } from '../services/endpoints';
import { Alert, Badge, KpiCard, SkeletonCards } from '../components/ui';
import { fmtDuration, fmtNumber, type CompanyComparison, type EmergingIssue, type LiveStats, type OverviewDto, type PlatformStats } from '../types';

const CHART = { started: '#9ecdc3', done: '#0e6b5c' };

function ChartTip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip" dir="rtl">
      {label != null && <div className="chart-tip-title">{label}</div>}
      {payload.map((p: any, i: number) => (
        <div className="chart-tip-row" key={i}>
          <span><i style={{ background: p.color || p.fill || '#0e6b5c' }} />{p.name}</span>
          <b className="num">{p.value}</b>
        </div>
      ))}
    </div>
  );
}

function PulseRing({ pct, label }: { pct: number; label: string }) {
  const value = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div className="pulse-ring" style={{ ['--pct' as any]: `${value}%` }}>
      <span><b className="num">{value}%</b><small>{label}</small></span>
    </div>
  );
}

export default function Dashboard() {
  const { user, isSuperAdmin, hasPerm, activeCompany } = useAuth();
  const navigate = useNavigate();

  // ── Super admin platform dashboard ──
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [compare, setCompare] = useState<CompanyComparison[]>([]);
  const [pLoading, setPLoading] = useState(true);
  const [pError, setPError] = useState('');

  // ── Company workspace dashboard ──
  const [ov, setOv] = useState<OverviewDto | null>(null);
  const [emerging, setEmerging] = useState<EmergingIssue[]>([]);
  const [live, setLive] = useState<LiveStats | null>(null);
  const [cLoading, setCLoading] = useState(true);
  const [cError, setCError] = useState('');

  useEffect(() => {
    if (!isSuperAdmin) return;
    setPLoading(true);
    Promise.all([companiesApi.stats(), companiesApi.compare()])
      .then(([s, c]) => { setStats(s); setCompare(c); })
      .catch((e: any) => setPError(e?.message || 'فشل تحميل الإحصائيات'))
      .finally(() => setPLoading(false));
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin || !activeCompany) { setCLoading(false); return; }
    setCLoading(true); setCError('');
    const canAnalytics = hasPerm('analytics.view');
    const canLive = hasPerm('sessions.live');
    Promise.all([
      canAnalytics ? analyticsApi.overview().catch(() => null) : Promise.resolve(null),
      canAnalytics ? analyticsApi.emerging().catch(() => []) : Promise.resolve([]),
      canLive ? sessionsApi.live().catch(() => null) : Promise.resolve(null),
    ]).then(([o, e, l]) => { setOv(o as OverviewDto | null); setEmerging(e as EmergingIssue[]); setLive(l as LiveStats | null); })
      .catch((e: any) => setCError(e?.message || 'فشل تحميل البيانات'))
      .finally(() => setCLoading(false));
  }, [isSuperAdmin, activeCompany, hasPerm]);

  const today = new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

  // ══════════════ Super Admin view ══════════════
  if (isSuperAdmin) {
    const firstName = user?.fullName?.split(' ')[0] || '';
    const totalSessions = compare.reduce((a, c) => a + c.sessions, 0);
    const totalCompleted = compare.reduce((a, c) => a + c.completed, 0);
    const compRate = totalSessions > 0 ? (totalCompleted / totalSessions) * 100 : 0;
    const ranked = [...compare].sort((a, b) => b.sessions - a.sessions).slice(0, 4);
    const maxSessions = Math.max(1, ...ranked.map(c => c.sessions));

    return (
      <>
        <section className="hero-band hero-band-premium">
          <div className="hero-band-copy">
            <span className="hero-eyebrow"><span className="live-dot" /> مركز قيادة المنصة <i>·</i> {today}</span>
            <h1>أهلًا {firstName}، إليك صورة المنصة اليوم</h1>
            <p>راقب أداء جميع الشركات ومساحات العمل من مكان واحد، وتابع مؤشرات المشاركة والإكمال قبل الانتقال إلى أي شركة.</p>
            <div className="hero-actions">
              <button className="btn btn-primary" onClick={() => navigate('/companies')}><Building2 size={16} />إدارة الشركات</button>
              <button className="btn hero-ghost" onClick={() => navigate('/users')}><Users size={16} />المستخدمون</button>
            </div>
          </div>
          {stats && (
            <aside className="hero-pulse">
              <div className="pulse-head"><span>نبض المنصة</span><Badge color="green"><span className="dot green pulse" /> مباشر</Badge></div>
              <div className="pulse-ring-wrap">
                <PulseRing pct={compRate} label="نسبة الإكمال" />
                <div className="pulse-stats">
                  <div><small>إجمالي الجلسات</small><b className="num">{fmtNumber(totalSessions)}</b></div>
                  <div><small>جلسات مكتملة</small><b className="num">{fmtNumber(totalCompleted)}</b></div>
                  <div><small>شركات نشطة</small><b className="num">{stats.activeCompanies} / {stats.totalCompanies}</b></div>
                </div>
              </div>
            </aside>
          )}
        </section>

        {pError && <Alert kind="error">{pError}</Alert>}
        {pLoading ? <SkeletonCards n={6} /> : stats && (
          <>
            <div className="kpi-grid kpi-deck six">
              <KpiCard tone="teal" icon={<Building2 />} label="إجمالي الشركات" value={stats.totalCompanies} hint={`${stats.activeCompanies} نشطة`} onClick={() => navigate('/companies')} />
              <KpiCard tone="amber" icon={<AlertTriangle />} label="شركات موقوفة" value={stats.suspendedCompanies} hint="تحتاج مراجعة" onClick={() => navigate('/companies')} />
              <KpiCard tone="purple" icon={<Users />} label="إجمالي المستخدمين" value={stats.totalUsers} hint={`${stats.totalAdmins} مدير`} onClick={() => navigate('/users')} />
              <KpiCard tone="green" icon={<FileText />} label="إجمالي النماذج" value={stats.totalForms} hint={`${stats.totalQuizzes} اختبار · ${stats.totalSurveys} استبيان`} />
              <KpiCard tone="teal" icon={<ClipboardList />} label="إجمالي الردود" value={stats.totalResponses} hint={`${stats.totalSessions} جلسة`} />
              <KpiCard tone="red" icon={<Activity />} label="المشاركون" value={stats.totalParticipants} hint="على مستوى المنصة" />
            </div>

            <div className="dash-grid">
              <div className="card chart-card">
                <div className="card-head card-head-rich">
                  <div>
                    <span className="card-kicker">مقارنة تنفيذية</span>
                    <span className="card-title"><BarChart3 size={16} /> أداء الشركات: الجلسات مقابل الإكمال</span>
                  </div>
                  <div className="chart-legend"><span><i style={{ background: CHART.started }} />جلسات</span><span><i style={{ background: CHART.done }} />مكتملة</span></div>
                </div>
                <div className="card-body">
                  {compare.length === 0 ? <div className="muted text-sm">لا توجد بيانات للمقارنة بعد.</div> : (
                    <div className="chart-box tall">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={compare.map(c => ({ name: c.companyName, جلسات: c.sessions, مكتملة: c.completed }))} margin={{ top: 10, right: 4, left: -6, bottom: 4 }} barGap={4}>
                          <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--line)" />
                          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                          <YAxis tickLine={false} axisLine={false} width={36} tick={{ fontSize: 11 }} allowDecimals={false} />
                          <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(var(--brand-rgb), 0.05)', radius: 8 }} />
                          <Bar dataKey="جلسات" fill={CHART.started} radius={[7, 7, 0, 0]} maxBarSize={38} />
                          <Bar dataKey="مكتملة" fill={CHART.done} radius={[7, 7, 0, 0]} maxBarSize={38} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              <div className="dash-stack">
                <div className="card">
                  <div className="card-head card-head-rich">
                    <div>
                      <span className="card-kicker">الترتيب</span>
                      <span className="card-title"><TrendingUp size={16} /> أعلى الشركات نشاطًا</span>
                    </div>
                  </div>
                  <div className="card-body ranked-list">
                    {ranked.length === 0 && <div className="text-sm muted">لا توجد شركات بعد.</div>}
                    {ranked.map((c, i) => (
                      <button className="rank-row" key={c.companyId} onClick={() => navigate('/companies')}>
                        <span className="rank-index num">{String(i + 1).padStart(2, '0')}</span>
                        <span className="grow">
                          <span className="rank-line"><b>{c.companyName}</b><small className="num">{c.completed} / {c.sessions} مكتملة</small></span>
                          <span className="rank-bar"><i style={{ width: `${Math.max(6, (c.sessions / maxSessions) * 100)}%` }} /></span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="card">
                  <div className="card-head card-head-rich">
                    <div>
                      <span className="card-kicker">وصول سريع</span>
                      <span className="card-title"><Sparkles size={16} /> إجراءات المنصة</span>
                    </div>
                  </div>
                  <div className="card-body quick-list">
                    <button className="quick-row" onClick={() => navigate('/companies')}>
                      <span className="ico"><Building2 size={16} /></span>
                      <span className="grow"><b>إدارة الشركات</b><small>إنشاء الشركات وإيقافها وتتبع حالتها</small></span>
                      <ChevronLeft size={16} />
                    </button>
                    <button className="quick-row" onClick={() => navigate('/users')}>
                      <span className="ico"><Users size={16} /></span>
                      <span className="grow"><b>المستخدمون والأدوار</b><small>إدارة الوصول والصلاحيات لكل شركة</small></span>
                      <ChevronLeft size={16} />
                    </button>
                    <button className="quick-row" onClick={() => navigate('/reports')}>
                      <span className="ico"><FileSpreadsheet size={16} /></span>
                      <span className="grow"><b>التقارير والتصدير</b><small>استخراج بيانات المنصة بصيغ متعددة</small></span>
                      <ChevronLeft size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="card table-card mt-3">
              <div className="card-head card-head-rich">
                <div>
                  <span className="card-kicker">نظرة تفصيلية</span>
                  <span className="card-title"><Building2 size={16} /> ملخص الشركات</span>
                </div>
                <span className="actions"><button className="btn btn-outline btn-sm" onClick={() => navigate('/companies')}>عرض الكل <ChevronLeft size={14} /></button></span>
              </div>
              <div className="table-scroll">
                <table className="table table-premium">
                  <thead><tr><th>الشركة</th><th>الحالة</th><th>الجلسات</th><th>نسبة الإكمال</th><th>متوسط الاختبار</th><th></th></tr></thead>
                  <tbody>
                    {compare.length === 0 && <tr><td colSpan={6} className="table-empty">لا توجد شركات بعد.</td></tr>}
                    {compare.map(c => (
                      <tr key={c.companyId} className="row-click" onClick={() => navigate('/companies')}>
                        <td>
                          <div className="entity-cell">
                            <span className="entity-avatar">{c.companyName.slice(0, 1)}</span>
                            <span><b>{c.companyName}</b><small>{c.forms} نموذج</small></span>
                          </div>
                        </td>
                        <td><Badge color={c.status === 'Active' ? 'green' : c.status === 'Suspended' ? 'amber' : 'purple'}>{c.status === 'Active' ? 'نشطة' : c.status === 'Suspended' ? 'موقوفة' : 'مؤرشفة'}</Badge></td>
                        <td className="num fw-bold">{fmtNumber(c.sessions)}</td>
                        <td>
                          <div className="progress-cell">
                            <span className="num">{fmtNumber(c.completionRate, 1)}%</span>
                            <span className="progress"><span style={{ width: `${Math.min(100, c.completionRate)}%` }} /></span>
                          </div>
                        </td>
                        <td className="num">{c.avgQuizScore != null ? <span className="score-chip num">{fmtNumber(c.avgQuizScore, 1)}%</span> : <span className="muted">—</span>}</td>
                        <td className="num"><ArrowUpRight size={15} className="muted" style={{ transform: 'scaleX(-1)' }} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </>
    );
  }

  // ══════════════ Company workspace view ══════════════
  if (!activeCompany) {
    return <Alert kind="warn">حسابك غير مرتبط بأي شركة نشطة. تواصل مع مدير المنصة لتعيين صلاحية الوصول.</Alert>;
  }

  const trend = (ov?.participationByDay || []).map(p => ({ date: p.date.slice(5), بدأت: p.started, مكتملة: p.completed }));
  const firstName = user?.fullName?.split(' ')[0] || '';
  const canAnalytics = hasPerm('analytics.view');
  const hasAny = (...perms: string[]) => perms.some(p => hasPerm(p));

  return (
    <>
      <section className="hero-band hero-band-premium">
        <div className="hero-band-copy">
          <span className="hero-eyebrow"><span className="live-dot" /> {activeCompany.companyName} <i>·</i> {activeCompany.roleName} <i>·</i> {today}</span>
          <h1>مرحبًا {firstName}، لنبدأ من حيث توقفت</h1>
          <p>مساحة عملك تجمع النماذج والمشاركات والتحليلات. تابع النشاط الحالي أو أنشئ نموذجًا جديدًا لفريقك.</p>
          <div className="hero-actions">
            {hasPerm('forms.edit') && <button className="btn btn-primary" onClick={() => navigate('/forms/new')}><PlusCircle size={16} />إنشاء نموذج</button>}
            {canAnalytics && <button className="btn hero-ghost" onClick={() => navigate('/analytics')}><BarChart3 size={16} />التحليلات</button>}
          </div>
        </div>
        {ov && (
          <aside className="hero-pulse">
            <div className="pulse-head"><span>ملخص الأداء</span><Badge color="teal">آخر 14 يومًا</Badge></div>
            <div className="pulse-ring-wrap">
              <PulseRing pct={ov.completionRate} label="نسبة الإكمال" />
              <div className="pulse-stats">
                <div><small>ردود مكتملة</small><b className="num">{fmtNumber(ov.completedSessions)}</b></div>
                <div><small>إجمالي الجلسات</small><b className="num">{fmtNumber(ov.totalSessions)}</b></div>
                <div><small>جلسات نشطة الآن</small><b className="num">{live ? fmtNumber(live.activeSessions) : '—'}</b></div>
              </div>
            </div>
          </aside>
        )}
      </section>

      {cError && <Alert kind="error">{cError}</Alert>}
      {cLoading ? <SkeletonCards n={6} /> : (
        <>
          {ov ? (
            <div className="kpi-grid kpi-deck six">
              <KpiCard tone="teal" icon={<FileText />} label="النماذج" value={ov.totalForms} hint={`${ov.publishedForms} منشور`} onClick={() => navigate('/forms')} />
              <KpiCard tone="green" icon={<CheckCircle2 />} label="الردود المكتملة" value={ov.completedSessions} hint={`من إجمالي ${ov.totalSessions} جلسة`} onClick={() => navigate('/responses')} />
              <KpiCard tone="amber" icon={<Gauge />} label="نسبة الإكمال" value={`${fmtNumber(ov.completionRate, 1)}%`} hint={`معدل الترك ${fmtNumber(ov.abandonmentRate, 1)}%`} onClick={() => navigate('/analytics')} />
              <KpiCard tone="purple" icon={<Clock />} label="متوسط وقت الإكمال" value={fmtDuration(ov.avgCompletionSeconds)} hint="للجلسات المكتملة" />
              <KpiCard tone="teal" icon={<TrendingUp />} label="متوسط درجة الاختبارات" value={ov.avgQuizScore != null ? `${fmtNumber(ov.avgQuizScore, 1)}%` : '—'} hint="لجميع الاختبارات" onClick={() => navigate('/analytics')} />
              <KpiCard tone="red" icon={<Users />} label="المشاركون" value={ov.totalParticipants} hint={live ? `${live.activeSessions} جلسة نشطة الآن` : 'المشاركون المسجلون'} onClick={() => navigate('/responses')} />
            </div>
          ) : !canAnalytics && (
            <div className="card card-pad mb-3 role-card">
              <span className="role-ico"><Sparkles size={18} /></span>
              <div>
                <b>مرحبًا بك في UniAsk</b>
                <p>دورك الحالي ({activeCompany.roleName}) يتيح لك العمل على النماذج والأسئلة والاستيراد الذكي. استخدم القائمة الجانبية للوصول السريع إلى مساحة عملك.</p>
              </div>
            </div>
          )}

          {(canAnalytics || live) && (
            <div className="dash-grid">
              {canAnalytics ? (
                <div className="card chart-card">
                  <div className="card-head card-head-rich">
                    <div>
                      <span className="card-kicker">اتجاه المشاركة</span>
                      <span className="card-title"><TrendingUp size={16} /> المشاركة خلال آخر 14 يومًا</span>
                    </div>
                    <div className="chart-legend"><span><i style={{ background: CHART.started }} />بدأت</span><span><i style={{ background: CHART.done }} />مكتملة</span></div>
                  </div>
                  <div className="card-body">
                    {!ov || trend.length === 0 ? <div className="muted text-sm">لا توجد مشاركات مسجلة في هذه الفترة.</div> : (
                      <div className="chart-box tall">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={trend} margin={{ top: 10, right: 6, left: -10, bottom: 0 }}>
                            <defs>
                              <linearGradient id="gStarted" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={CHART.started} stopOpacity={0.42} /><stop offset="100%" stopColor={CHART.started} stopOpacity={0.03} />
                              </linearGradient>
                              <linearGradient id="gDone" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={CHART.done} stopOpacity={0.32} /><stop offset="100%" stopColor={CHART.done} stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--line)" />
                            <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={34} tick={{ fontSize: 11 }} />
                            <Tooltip content={<ChartTip />} cursor={{ stroke: 'var(--line)', strokeWidth: 1 }} />
                            <Area type="monotone" dataKey="بدأت" stroke={CHART.started} strokeWidth={2} fill="url(#gStarted)" />
                            <Area type="monotone" dataKey="مكتملة" stroke={CHART.done} strokeWidth={2.4} fill="url(#gDone)" />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="card card-pad role-card">
                  <span className="role-ico"><BarChart3 size={18} /></span>
                  <div><b>التحليلات غير متاحة لدورك</b><p>يمكنك متابعة النماذج والمكتبة والاستيراد الذكي من القائمة الجانبية.</p></div>
                </div>
              )}

              <div className="dash-stack">
                {canAnalytics && (
                  <div className="card insight-card">
                    <div className="card-head card-head-rich">
                      <div>
                        <span className="card-kicker">تنبيهات تحليلية</span>
                        <span className="card-title"><AlertTriangle size={16} /> المشكلات الصاعدة</span>
                      </div>
                      <span className="actions"><button className="link-btn text-sm" onClick={() => navigate('/analytics')}>التفاصيل</button></span>
                    </div>
                    <div className="card-body">
                      {emerging.length === 0 ? (
                        <div className="empty-note">لا توجد مشكلات سالبة متزايدة في الفترة الأخيرة. ستظهر هنا التصنيفات التي ارتفعت فيها الردود السلبية مقارنة بالفترة السابقة.</div>
                      ) : emerging.slice(0, 4).map((e, i) => (
                        <div key={i} className="issue-row">
                          <span className="issue-ico"><AlertTriangle size={15} /></span>
                          <span className="grow">
                            <span className="issue-line"><b>{e.categoryName}</b><Badge color="red">+{fmtNumber(e.growthPercent, 0)}%</Badge></span>
                            <small>{e.recentNegative} سلبي حديثًا · سابقًا {e.previousNegative}</small>
                            <span className="issue-bar"><i style={{ width: `${Math.min(100, Math.max(8, e.growthPercent))}%` }} /></span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {live && (
                  <div className="card activity-card">
                    <div className="card-head card-head-rich">
                      <div>
                        <span className="card-kicker">نشاط لحظي</span>
                        <span className="card-title"><Radio size={16} /> آخر الأنشطة المباشرة</span>
                      </div>
                      <span className="actions"><Badge color="green"><span className="dot green pulse" /> {live.activeSessions} جلسة نشطة</Badge></span>
                    </div>
                    <div className="card-body">
                      {live.recent.length === 0 ? <div className="text-sm muted">لا توجد أنشطة حديثة بعد.</div> : (
                        <div className="activity-list">
                          {live.recent.slice(0, 5).map((a, i) => (
                            <div key={i} className="activity-row">
                              <span className="activity-ico"><ClipboardList size={15} /></span>
                              <span className="grow">
                                <b className="clip">{a.formTitle}</b>
                                <small className="clip">{a.participantLabel} {a.isAnonymous ? '· مجهول' : ''} {a.questionTitle ? `· ${a.questionTitle}` : ''}</small>
                              </span>
                              <time className="num">{new Date(a.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</time>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="quick-dock">
            {hasPerm('forms.edit') && (
              <button className="dock-tile" onClick={() => navigate('/forms/new')}>
                <span className="ico"><PlusCircle size={16} /></span>
                <span><b>نموذج جديد</b><small>اختبار أو استبيان في دقائق</small></span>
              </button>
            )}
            <button className="dock-tile" onClick={() => navigate('/forms')}>
              <span className="ico"><FileText size={16} /></span>
              <span><b>مكتبة النماذج</b><small>إدارة النماذج وحالات النشر</small></span>
            </button>
            {hasAny('forms.view', 'questions.manage') && (
              <button className="dock-tile" onClick={() => navigate('/questions')}>
                <span className="ico"><BookOpenCheck size={16} /></span>
                <span><b>بنك الأسئلة</b><small>إعادة استخدام الأسئلة المعتمدة</small></span>
              </button>
            )}
            {hasAny('categories.manage', 'departments.manage', 'forms.view') && (
              <button className="dock-tile" onClick={() => navigate('/categories')}>
                <span className="ico"><FolderTree size={16} /></span>
                <span><b>التصنيفات والإدارات</b><small>تنظيم المحتوى والتحليل</small></span>
              </button>
            )}
            {hasPerm('aiimport.run') && (
              <button className="dock-tile" onClick={() => navigate('/ai-import')}>
                <span className="ico"><Sparkles size={16} /></span>
                <span><b>الاستيراد الذكي</b><small>تحويل المستندات إلى أسئلة</small></span>
              </button>
            )}
            {hasPerm('sessions.live') && (
              <button className="dock-tile" onClick={() => navigate('/live')}>
                <span className="ico"><Radio size={16} /></span>
                <span><b>الجلسات المباشرة</b><small>مراقبة المشاركين الآن</small></span>
              </button>
            )}
            {hasAny('responses.view', 'participants.view') && (
              <button className="dock-tile" onClick={() => navigate('/responses')}>
                <span className="ico"><ClipboardList size={16} /></span>
                <span><b>استكشاف الردود</b><small>جلسات المشاركين وتفاصيلها</small></span>
              </button>
            )}
            {hasPerm('reports.export') && (
              <button className="dock-tile" onClick={() => navigate('/reports')}>
                <span className="ico"><FileSpreadsheet size={16} /></span>
                <span><b>تصدير التقارير</b><small>ملفات جاهزة للتحليل</small></span>
              </button>
            )}
            {hasPerm('audit.view') && (
              <button className="dock-tile" onClick={() => navigate('/audit')}>
                <span className="ico"><ScrollText size={16} /></span>
                <span><b>سجل التدقيق</b><small>تتبع العمليات الحساسة</small></span>
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
