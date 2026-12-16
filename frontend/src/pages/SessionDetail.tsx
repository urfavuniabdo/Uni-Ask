import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Calendar, CheckCircle2, Clock, Download, FileDown, FileText, FileSpreadsheet, Globe, History,
  Monitor, Timer, User, UserX, XCircle, Edit3, Eye, ListChecks,
} from 'lucide-react';
import { reportsApi, sessionsApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, EmptyState, PageHeader, SkeletonRows, useToast } from '../components/ui';
import {
  EVENT_TYPE_LABEL, QUESTION_TYPE_LABEL, SESSION_STATUS_COLOR, SESSION_STATUS_LABEL, fmtDateTime, fmtDuration, fmtNumber, fmtTime,
  type AnswerVersionDto, type SessionDetail as SessionDetailType, type SessionEventDto,
} from '../types';

function eventClass(type: string): string {
  if (['QuestionAnswered', 'FormSubmitted', 'SessionCompleted', 'FormStarted', 'ParticipantInfoEntered'].includes(type)) return 'answered';
  if (['AnswerModified'].includes(type)) return 'modified';
  if (['AnswerCleared'].includes(type)) return 'cleared';
  if (['TimerExpired', 'SessionAbandoned', 'ValidationError', 'ConnectionInterrupted'].includes(type)) return 'cleared';
  return '';
}

function eventColor(type: string): string {
  if (['QuestionAnswered', 'FormSubmitted', 'SessionCompleted', 'FormStarted'].includes(type)) return 'green';
  if (type === 'AnswerModified') return 'amber';
  if (['TimerExpired', 'SessionAbandoned', 'ValidationError', 'ConnectionInterrupted'].includes(type)) return 'red';
  if (['QuestionDisplayed', 'NavigatedNext', 'NavigatedPrevious'].includes(type)) return 'blue';
  return '';
}

export default function SessionDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { hasPerm } = useAuth();
  const canExport = hasPerm('reports.export');
  const [s, setS] = useState<SessionDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandVersions, setExpandVersions] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    sessionsApi.get(id).then(setS).catch((e: any) => setError(e?.message || 'فشل تحميل الجلسة')).finally(() => setLoading(false));
  }, [id]);

  if (loading) return <><PageHeader title="تفاصيل الجلسة" icon={<FileText size={22} />} /><SkeletonRows rows={8} /></>;
  if (error || !s) return <Alert kind="error">{error || 'الجلسة غير موجودة'}</Alert>;

  const isQuiz = s.formType === 'Quiz';
  const events = [...s.events].sort((a, b) => a.id - b.id);
  const exportFile = async (format: 'pdf' | 'xlsx' | 'csv') => {
    setExporting(format);
    try { await reportsApi.export('session', format, { sessionId: s.id }); toast.success('تم تنزيل تقرير الجلسة'); }
    catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
    finally { setExporting(''); }
  };

  return (
    <>
      <PageHeader title="تفاصيل الجلسة" icon={<FileText size={22} />}
        breadcrumb={<><button className="link-btn" onClick={() => navigate('/responses')}>الردود</button><span>/</span><span>تفاصيل الجلسة</span></>}
        sub={`${s.formTitle} · ${s.formType === 'Quiz' ? 'اختبار' : 'استبيان'} · الإصدار v${s.formVersionNumber}`}
        actions={<>
          <button className="btn btn-outline" onClick={() => navigate('/responses')}><ArrowRight size={16} />عودة للردود</button>
          {canExport && <>
            <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => exportFile('pdf')}><FileDown size={15} />PDF</button>
            <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => exportFile('xlsx')}><FileSpreadsheet size={15} />Excel</button>
            <button className="btn btn-outline btn-sm" disabled={!!exporting} onClick={() => exportFile('csv')}><Download size={15} />CSV</button>
          </>}
        </>} />

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))' }}>
        <div className={`kpi ${s.status === 'Submitted' ? 'green' : s.status === 'InProgress' ? 'blue' : 'red'}`}>
          <span className="kpi-label">حالة الجلسة</span>
          <span className="kpi-value" style={{ fontSize: 20 }}>{SESSION_STATUS_LABEL[s.status]}</span>
          <span className="kpi-hint">{s.answeredQuestions} من {s.totalQuestions} سؤال · {fmtNumber(s.completionPercent, 0)}% إكمال</span>
        </div>
        <div className="kpi blue">
          <span className="kpi-label">المدة المستغرقة</span>
          <span className="kpi-value">{fmtDuration(s.durationSeconds)}</span>
          <span className="kpi-hint">بدأت {fmtDateTime(s.startedAt)}</span>
        </div>
        <div className="kpi purple">
          <span className="kpi-label">المحاولة</span>
          <span className="kpi-value">{s.attemptNumber}</span>
          <span className="kpi-hint">{isQuiz ? 'محاولات الاختبار' : 'محاولة المشاركة'}</span>
        </div>
        {isQuiz && s.result ? (
          <div className={`kpi ${s.result.isPassed ? 'green' : 'red'}`}>
            <span className="kpi-label">النتيجة</span>
            <span className="kpi-value">{fmtNumber(s.result.percentage, 0)}%</span>
            <span className="kpi-hint">{fmtNumber(s.result.totalScore, 1)}/{fmtNumber(s.result.maxScore, 1)} · {s.result.performanceLevel || (s.result.isPassed ? 'ناجح' : 'راسب')}</span>
          </div>
        ) : (
          <div className="kpi teal">
            <span className="kpi-label">الإجابات</span>
            <span className="kpi-value">{s.answers.filter(a => a.isAnswered).length}</span>
            <span className="kpi-hint">بدون تقييم (استبيان)</span>
          </div>
        )}
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 400px)', alignItems: 'start' }}>
        <div className="col">
          {/* Participant & metadata */}
          <div className="card">
            <div className="card-head"><User size={17} /> بيانات المشارك والسياق</div>
            <div className="card-body">
              {s.isAnonymous ? (
                <div className="card card-pad mb-2" style={{ background: 'var(--purple-soft)', borderColor: 'transparent', color: 'var(--purple)' }}>
                  <div className="row"><UserX size={18} /><div><b>مشاركة مجهولة</b><div className="text-xs">المعرّف المجهول: <span className="mono">{s.anonymousId || '—'}</span> — لا تُحفظ أي بيانات هوية، لكن جميع الأحداث والإجابات مسجلة بالكامل.</div></div></div>
                </div>
              ) : s.participant ? (
                <dl className="kv mb-2">
                  <dt>الاسم</dt><dd className="fw-bold">{s.participant.fullName || '—'}</dd>
                  <dt>الهاتف</dt><dd className="num" dir="ltr">{s.participant.phone || '—'}</dd>
                  <dt>البريد</dt><dd dir="ltr">{s.participant.email || '—'}</dd>
                  <dt>الرقم الوظيفي</dt><dd className="num">{s.participant.employeeId || '—'}</dd>
                  <dt>الإدارة</dt><dd>{s.participant.departmentName || s.departmentName || '—'}</dd>
                  {Object.entries(s.participant.customFields || {}).map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
                </dl>
              ) : <div className="text-sm muted mb-2">لم تُسجَّل بيانات مشارك.</div>}
              <div className="divider" />
              <dl className="kv">
                <dt><Calendar size={13} style={{ verticalAlign: 'middle' }} /> بداية الجلسة</dt><dd className="num">{fmtDateTime(s.startedAt)}</dd>
                <dt>آخر نشاط</dt><dd className="num">{fmtDateTime(s.lastActivityAt)}</dd>
                <dt>وقت الإرسال</dt><dd className="num">{s.submittedAt ? fmtDateTime(s.submittedAt) : '—'}</dd>
                <dt>انتهاء الصلاحية</dt><dd className="num">{s.expiresAt ? fmtDateTime(s.expiresAt) : '—'}</dd>
                <dt><Globe size={13} style={{ verticalAlign: 'middle' }} /> عنوان IP</dt><dd className="mono">{s.ipAddress || '—'}</dd>
                <dt><Monitor size={13} style={{ verticalAlign: 'middle' }} /> المتصفح / الجهاز</dt><dd>{s.browser || '—'} {s.deviceType ? `· ${s.deviceType}` : ''}</dd>
                {s.technicalInfo && <><dt>معلومات تقنية</dt><dd className="text-xs muted">{s.technicalInfo}</dd></>}
              </dl>
            </div>
          </div>

          {/* Answers */}
          <div className="card">
            <div className="card-head"><ListChecks size={17} /> الإجابات وتاريخ الإصدارات <span className="actions"><Badge color="blue">{s.answers.length} سؤال</Badge></span></div>
            <div className="card-body">
              {s.answers.length === 0 && <EmptyState title="لا توجد أسئلة في هذه الجلسة" />}
              {s.answers.map(a => {
                const open = !!expandVersions[a.formQuestionId];
                return (
                  <div key={a.formQuestionId} className="card card-pad mb-2" style={{ boxShadow: 'none' }}>
                    <div className="row-wrap mb-1">
                      <span className="badge">{QUESTION_TYPE_LABEL[a.questionType] || a.questionType}</span>
                      {a.isAnswered ? <Badge color="green"><CheckCircle2 size={12} /> مُجابة</Badge> : <Badge color="amber">غير مُجابة</Badge>}
                      {isQuiz && a.isAnswered && (a.isCorrect ? <Badge color="green"><CheckCircle2 size={12} /> صحيحة</Badge> : <Badge color="red"><XCircle size={12} /> خاطئة</Badge>)}
                      {isQuiz && a.isAnswered && a.score != null && <Badge color="blue">{fmtNumber(a.score, 1)} / {fmtNumber(a.maxScore ?? 0, 1)}</Badge>}
                      {a.answerDurationSeconds != null && <Badge><Timer size={12} /> {fmtDuration(a.answerDurationSeconds)}</Badge>}
                      {a.versions.length > 1 && <Badge color="amber"><Edit3 size={12} /> {a.versions.length} إصدارات</Badge>}
                      {a.categories.length > 0 && <span className="text-xs muted" style={{ marginInlineStart: 'auto' }}>{a.categories.join(' · ')}</span>}
                    </div>
                    <div className="fw-bold" style={{ fontSize: '0.9rem' }}>{a.order}. {a.questionTitle}</div>
                    <div className="mt-2" style={{ background: 'var(--surface-2)', borderRadius: 10, padding: '9px 12px' }}>
                      <div className="text-xs muted mb-1">الإجابة النهائية{a.lastAnsweredAt ? ` · ${fmtDateTime(a.lastAnsweredAt)}` : ''}</div>
                      <div className="fw-bold" style={{ color: a.isAnswered ? 'var(--ink)' : 'var(--muted)', whiteSpace: 'pre-wrap' }}>{a.isAnswered ? (a.displayValue || '—') : 'لم يجب المشارك عن هذا السؤال'}</div>
                    </div>
                    {a.versions.length > 0 && (
                      <>
                        <button className="link-btn text-xs mt-2" onClick={() => setExpandVersions(v => ({ ...v, [a.formQuestionId]: !open }))}>
                          <History size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 3 }} />{open ? 'إخفاء سجل الإصدارات' : `عرض سجل تغييرات الإجابة (${a.versions.length})`}
                        </button>
                        {open && (
                          <ul className="timeline mt-2">
                            {a.versions.map((v: AnswerVersionDto, i) => (
                              <li key={i} className={v.eventType === 'Modified' ? 'modified' : v.eventType === 'Cleared' ? 'cleared' : 'answered'}>
                                <div className="timeline-time">{fmtDateTime(v.createdAt)} · الإصدار {v.versionNumber} · {v.eventType === 'Answered' ? 'إجابة أولى' : v.eventType === 'Modified' ? 'تعديل' : v.eventType === 'Cleared' ? 'مسح' : v.eventType}</div>
                                <div className="timeline-body">{v.displayValue || (v.answerText ?? (v.numericValue != null ? String(v.numericValue) : v.boolValue != null ? (v.boolValue ? 'نعم' : 'لا') : '—'))}</div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Timeline & result */}
        <div className="col">
          {isQuiz && s.result && (
            <div className="card">
              <div className="card-head"><CheckCircle2 size={17} /> تقييم الاختبار</div>
              <div className="card-body">
                <div className="stat-line"><span>الدرجة</span><b className="num">{fmtNumber(s.result.totalScore, 2)} / {fmtNumber(s.result.maxScore, 2)}</b></div>
                <div className="stat-line"><span>النسبة المئوية</span><b className="num">{fmtNumber(s.result.percentage, 2)}%</b></div>
                <div className="stat-line"><span>الحالة</span><b className={s.result.isPassed ? 'text-green' : 'text-red'}>{s.result.isPassed ? 'ناجح' : 'راسب'}</b></div>
                {s.result.performanceLevel && <div className="stat-line"><span>مستوى الأداء</span><Badge color="blue">{s.result.performanceLevel}</Badge></div>}
                <div className="stat-line"><span>صحيحة / خاطئة / بدون إجابة</span><b className="num">{s.result.correctCount} / {s.result.incorrectCount} / {s.result.unansweredCount}</b></div>
                {s.result.requiresManualReview && <Alert kind="warn"><AlertTriangle size={15} /> تتضمن هذه الجلسة أسئلة مفتوحة تحتاج مراجعة يدوية.</Alert>}
                {Object.keys(s.result.categoryScores || {}).length > 0 && (
                  <>
                    <div className="label mt-2 mb-1">الأداء حسب التصنيف</div>
                    {Object.entries(s.result.categoryScores).map(([k, v]) => (
                      <div key={k} className="mb-1">
                        <div className="row-between text-xs"><span>{k}</span><b className="num">{fmtNumber(v, 0)}%</b></div>
                        <div className="progress" style={{ height: 6 }}><span style={{ width: `${Math.min(100, v)}%` }} /></div>
                      </div>
                    ))}
                  </>
                )}
                {Object.keys(s.result.difficultyScores || {}).length > 0 && (
                  <>
                    <div className="label mt-2 mb-1">الأداء حسب الصعوبة</div>
                    {Object.entries(s.result.difficultyScores).map(([k, v]) => (
                      <div key={k} className="stat-line"><span>{k === 'Easy' ? 'سهل' : k === 'Medium' ? 'متوسط' : k === 'Hard' ? 'صعب' : k}</span><b className="num">{fmtNumber(v, 0)}%</b></div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-head"><History size={17} /> الخط الزمني الكامل للجلسة <span className="actions"><Badge>{events.length} حدث</Badge></span></div>
            <div className="card-body" style={{ maxHeight: 620, overflowY: 'auto' }}>
              {events.length === 0 ? <div className="text-sm muted">لا توجد أحداث مسجلة.</div> : (
                <ul className="timeline">
                  {events.map((e: SessionEventDto) => (
                    <li key={e.id} className={eventClass(e.type)}>
                      <div className="timeline-time num">{fmtTime(e.occurredAt)}</div>
                      <div className="timeline-body">
                        <Badge color={eventColor(e.type)}>{EVENT_TYPE_LABEL[e.type] || e.type}</Badge>
                        {e.questionTitle && <span style={{ marginInlineStart: 4 }}>— {e.questionTitle}</span>}
                        {e.dataJson && <div className="text-xs muted mt-1" style={{ wordBreak: 'break-word' }}>{e.dataJson.length > 180 ? e.dataJson.slice(0, 180) + '…' : e.dataJson}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
