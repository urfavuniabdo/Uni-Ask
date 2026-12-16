import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as signalR from '@microsoft/signalr';
import {
  Activity, CheckCircle2, Clock, Radio, RefreshCw, Signal, SignalZero, Users, XCircle, FileText,
} from 'lucide-react';
import { sessionsApi } from '../services/endpoints';
import { session } from '../services/api';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, KpiCard, PageHeader, SkeletonCards, SkeletonRows, useToast } from '../components/ui';
import { EVENT_TYPE_LABEL, fmtDuration, fmtNumber, type LiveActivity, type LiveStats } from '../types';

export default function LiveSessions() {
  const toast = useToast();
  const navigate = useNavigate();
  const { activeCompany } = useAuth();
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [feed, setFeed] = useState<LiveActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const connRef = useRef<signalR.HubConnection | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const s = await sessionsApi.live();
      setStats(s);
      if (!silent) setFeed(s.recent || []);
      setError('');
    } catch (e: any) { if (!silent) setError(e?.message || 'فشل تحميل البيانات المباشرة'); }
    finally { if (!silent) setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // SignalR live connection scoped to active company group
  useEffect(() => {
    const companyId = session.company;
    if (!companyId) return;
    setConnState('connecting');
    const conn = new signalR.HubConnectionBuilder()
      .withUrl('/hubs/live', { accessTokenFactory: () => session.access, withCredentials: false })
      .withAutomaticReconnect([0, 1500, 4000, 8000, 15000])
      .configureLogging(signalR.LogLevel.None)
      .build();
    connRef.current = conn;

    conn.on('activity', (payload: any) => {
      if (!payload) return;
      const item: LiveActivity = {
        sessionId: payload.sessionId, formTitle: payload.formTitle || payload.form || '—',
        participantLabel: payload.participantLabel || payload.participant || 'مشارك', isAnonymous: !!payload.isAnonymous,
        departmentName: payload.departmentName, eventType: payload.eventType || payload.type || 'Activity',
        questionTitle: payload.questionTitle, at: payload.at || payload.occurredAt || new Date().toISOString(),
      };
      setFeed(f => [item, ...f].slice(0, 80));
    });
    conn.on('statsChanged', () => { load(true); });
    conn.on('importProgress', () => { /* handled on AI Import page */ });
    conn.onreconnecting(() => setConnState('connecting'));
    conn.onreconnected(async () => {
      setConnState('connected');
      try { await conn.invoke('JoinCompany', companyId); } catch { /* ignore */ }
      load(true);
    });
    conn.onclose(() => setConnState('disconnected'));

    conn.start()
      .then(async () => {
        try { await conn.invoke('JoinCompany', companyId); } catch { /* server enforces membership */ }
        setConnState('connected');
        load(true);
      })
      .catch(() => setConnState('disconnected'));

    const poll = setInterval(() => load(true), 15000);
    return () => {
      clearInterval(poll);
      conn.stop().catch(() => {});
      connRef.current = null;
    };
  }, [activeCompany?.companyId, load]);

  return (
    <>
      <PageHeader title="الجلسات المباشرة" icon={<Radio size={22} />}
        sub={`مراقبة لحظية للمشاركين والنشاط في مساحة عمل ${activeCompany?.companyName || ''} عبر SignalR`}
        actions={<>
          {connState === 'connected' ? <Badge color="green"><Signal size={12} /> متصل مباشرة</Badge> : connState === 'connecting' ? <Badge color="amber"><Signal size={12} /> جارٍ الاتصال...</Badge> : <Badge color="red"><SignalZero size={12} /> غير متصل (إعادة المحاولة)</Badge>}
          <button className="btn btn-outline" onClick={() => load()}><RefreshCw size={16} />تحديث</button>
        </>} />

      {error && <Alert kind="error">{error}</Alert>}
      {loading ? <><SkeletonCards n={5} /><SkeletonRows rows={5} /></> : stats && (
        <>
          <div className="kpi-grid">
            <KpiCard tone="blue" icon={<Radio />} label="مشاركون نشطون الآن" value={<>{stats.activeSessions} {stats.activeSessions > 0 && <span className="dot green pulse" style={{ verticalAlign: 'middle' }} />}</>} hint="جلسات قيد التنفيذ" />
            <KpiCard tone="teal" icon={<Users />} label="بدأت اليوم" value={stats.startedToday} hint="جلسات جديدة اليوم" />
            <KpiCard tone="green" icon={<CheckCircle2 />} label="اكتملت اليوم" value={stats.completedToday} hint={`نسبة الإكمال ${fmtNumber(stats.completionRate, 1)}%`} />
            <KpiCard tone="red" icon={<XCircle />} label="تُركت اليوم" value={stats.abandonedToday} hint="جلسات منقطعة" />
            <KpiCard tone="purple" icon={<Clock />} label="متوسط وقت الإكمال" value={fmtDuration(stats.avgDurationSeconds)} hint={`${stats.answersLastHour} إجابة آخر ساعة`} />
          </div>

          <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 380px)', alignItems: 'start' }}>
            <div className="card">
              <div className="card-head"><Activity size={17} /> آخر الأنشطة اللحظية
                <span className="actions"><Badge color={feed.length ? 'green' : ''}>{feed.length} حدث</Badge></span>
              </div>
              <div className="table-scroll" style={{ maxHeight: 560 }}>
                <table className="table">
                  <thead><tr><th>الحدث</th><th>المشارك</th><th>النموذج</th><th>السؤال</th><th>الوقت</th><th></th></tr></thead>
                  <tbody>
                    {feed.length === 0 && <tr><td colSpan={6} className="table-empty">لا توجد أنشطة بعد — ستظهر أحداث المشاركين هنا لحظة حدوثها.</td></tr>}
                    {feed.map((a, i) => (
                      <tr key={`${a.sessionId}-${a.at}-${i}`}>
                        <td><Badge color={a.eventType === 'FormSubmitted' || a.eventType === 'SessionCompleted' ? 'green' : a.eventType === 'AnswerModified' ? 'amber' : 'blue'}>{EVENT_TYPE_LABEL[a.eventType] || a.eventType}</Badge></td>
                        <td>
                          <span className="fw-bold text-sm">{a.participantLabel}</span>
                          {a.isAnonymous && <Badge color="purple" >مجهول</Badge>}
                          {a.departmentName && <div className="text-xs muted">{a.departmentName}</div>}
                        </td>
                        <td className="text-sm clip" style={{ maxWidth: 190 }}>{a.formTitle}</td>
                        <td className="text-xs muted clip" style={{ maxWidth: 190 }}>{a.questionTitle || '—'}</td>
                        <td className="text-xs muted nowrap num">{new Date(a.at).toLocaleTimeString('ar-EG')}</td>
                        <td><button className="btn btn-outline btn-sm btn-icon" title="تفاصيل الجلسة" onClick={() => navigate(`/sessions/${a.sessionId}`)}><FileText size={14} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="col">
              <div className="card card-pad">
                <h3 style={{ fontSize: '0.93rem', marginBottom: 10 }}>نظرة سريعة</h3>
                <div className="stat-line"><span>معدل الإكمال</span><b className="num">{fmtNumber(stats.completionRate, 1)}%</b></div>
                <div className="stat-line"><span>نسبة الترك اليوم</span><b className="num">{stats.startedToday > 0 ? fmtNumber((stats.abandonedToday / stats.startedToday) * 100, 1) : '0'}%</b></div>
                <div className="stat-line"><span>الإجابات في آخر ساعة</span><b className="num">{stats.answersLastHour}</b></div>
                <div className="stat-line"><span>متوسط مدة الجلسة</span><b>{fmtDuration(stats.avgDurationSeconds)}</b></div>
                <div className="divider" />
                <div className="progress"><span style={{ width: `${Math.min(100, stats.completionRate)}%` }} /></div>
                <div className="text-xs muted mt-1">تُحدَّث الإحصائيات تلقائيًا عند كل نشاط جديد، وكذلك كل 15 ثانية.</div>
              </div>
              <div className="card card-pad">
                <h3 style={{ fontSize: '0.93rem', marginBottom: 8 }}>كيف تعمل المراقبة المباشرة؟</h3>
                <ul className="text-sm muted" style={{ paddingInlineStart: 18, margin: 0, lineHeight: 1.9 }}>
                  <li>كل حدث (عرض سؤال، إجابة، تعديل، إرسال…) يُسجَّل فورًا في قاعدة البيانات.</li>
                  <li>تُبثّ الأحداث عبر SignalR إلى مجموعة الشركة النشطة فقط — لا تتسرب بيانات بين الشركات.</li>
                  <li>الجلسات التي تنقطع يُغلقها عامل الخلفية تلقائيًا بعد مهلة الترك المحددة.</li>
                  <li>اضغط على أيقونة الجلسة لعرض الخط الزمني الكامل للمشارك وإصدارات إجاباته.</li>
                </ul>
                <button className="btn btn-outline btn-sm mt-2" onClick={() => navigate('/responses')}><Users size={14} />فتح مستكشف الردود</button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
