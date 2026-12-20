import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock,
  FileText, FileUp, Loader2, RefreshCw, Send, ShieldCheck, Upload, X,
} from 'lucide-react';
import { api, errMsg, ApiError } from '../services/api';
import { BrandMark } from '../components/BrandLogo';
import type {
  FormQuestionCondition, HeartbeatResponse, PublicAnswerState, PublicForm as PublicFormDto,
  PublicParticipantField, PublicQuestion, PublicResult, PublicSessionState, SaveAnswerRequest,
} from '../types';
import { FIELD_KEY_LABEL, fmtDateTime, fmtDuration } from '../types';

type Phase = 'loading' | 'error' | 'welcome' | 'identity' | 'questions' | 'review' | 'done';

interface AnswerDraft {
  selectedOptionIds: string[];
  text: string;
  numericValue: string;
  jsonValue: string | null;
}

const EMPTY_DRAFT: AnswerDraft = { selectedOptionIds: [], text: '', numericValue: '', jsonValue: null };

function draftFromServer(q: PublicQuestion, a?: PublicAnswerState): AnswerDraft {
  if (!a) return { ...EMPTY_DRAFT };
  return {
    selectedOptionIds: a.selectedOptionIds || [],
    text: a.text ?? a.dateValue ?? '',
    numericValue: a.numericValue !== null && a.numericValue !== undefined ? String(a.numericValue) : '',
    jsonValue: a.jsonValue ?? null,
  };
}

function isAnsweredLocal(q: PublicQuestion, d?: AnswerDraft): boolean {
  if (!d) return false;
  switch (q.type) {
    case 'SingleChoice': case 'MultipleChoice': case 'Dropdown': case 'TrueFalse': case 'YesNo': case 'RatingScale':
      return d.selectedOptionIds.length > 0;
    case 'Numeric': case 'LinearScale':
      return d.numericValue.trim() !== '' && !isNaN(Number(d.numericValue));
    case 'ShortText': case 'LongText': case 'Date': case 'Time':
      return d.text.trim() !== '';
    case 'Ranking': {
      try {
        const arr = d.jsonValue ? JSON.parse(d.jsonValue) : [];
        return Array.isArray(arr) && arr.length === q.options.length && arr.length > 0;
      } catch { return false; }
    }
    case 'Matrix': case 'MultiStatement': {
      try {
        const obj = d.jsonValue ? JSON.parse(d.jsonValue) : {};
        return obj && typeof obj === 'object' && Object.keys(obj).length === q.matrixRows.length && Object.keys(obj).length > 0;
      } catch { return false; }
    }
    case 'FileUpload':
      return !!d.jsonValue;
    default:
      return false;
  }
}

function buildPayload(q: PublicQuestion, d: AnswerDraft): SaveAnswerRequest {
  switch (q.type) {
    case 'SingleChoice': case 'MultipleChoice': case 'Dropdown': case 'TrueFalse': case 'YesNo': case 'RatingScale':
      return { selectedOptionIds: d.selectedOptionIds };
    case 'Numeric': case 'LinearScale':
      return { numericValue: d.numericValue.trim() === '' || isNaN(Number(d.numericValue)) ? null : Number(d.numericValue) };
    case 'ShortText': case 'LongText': case 'Date': case 'Time':
      return { text: d.text };
    case 'Ranking': case 'Matrix': case 'MultiStatement': case 'FileUpload':
      return { jsonValue: d.jsonValue };
    default:
      return { text: d.text };
  }
}

function answerDisplayValue(q: PublicQuestion, d?: AnswerDraft): string {
  if (!d) return '';
  switch (q.type) {
    case 'SingleChoice': case 'MultipleChoice': case 'Dropdown': case 'TrueFalse': case 'YesNo': case 'RatingScale':
      return d.selectedOptionIds.map(id => q.options.find(o => o.id === id)?.text || '').filter(Boolean).join('، ');
    case 'Numeric': case 'LinearScale':
      return d.numericValue;
    case 'Ranking': {
      try {
        const arr: string[] = d.jsonValue ? JSON.parse(d.jsonValue) : [];
        return arr.map(id => q.options.find(o => o.id === id)?.text || '').filter(Boolean).join(' → ');
      } catch { return ''; }
    }
    default:
      return d.text;
  }
}

function evalCondition(q: PublicQuestion, d: AnswerDraft | undefined, cond: FormQuestionCondition): boolean {
  const answered = isAnsweredLocal(q, d);
  if (cond.operator === 'IsAnswered') return answered;
  if (cond.operator === 'IsNotAnswered') return !answered;
  if (!answered) return false;
  const val = (cond.value ?? '').trim();
  const num = Number(d?.numericValue);
  switch (cond.operator) {
    case 'Equals': return answerDisplayValue(q, d).trim().toLowerCase() === val.toLowerCase() || (d?.selectedOptionIds || []).some(id => {
      const o = q.options.find(x => x.id === id);
      return o && (o.text.trim().toLowerCase() === val.toLowerCase() || o.id.toLowerCase() === val.toLowerCase());
    });
    case 'NotEquals': return !evalCondition(q, d, { ...cond, operator: 'Equals' });
    case 'Contains': return answerDisplayValue(q, d).toLowerCase().includes(val.toLowerCase());
    case 'GreaterThan': return !isNaN(num) && num > Number(val);
    case 'LessThan': return !isNaN(num) && num < Number(val);
    default: return false;
  }
}

const isSingleAttempt = (f: PublicFormDto) => !f.allowMultipleAttempts || f.maxAttempts === 1;

export default function PublicForm() {
  const { token = '' } = useParams();
  const [phase, setPhase] = useState<Phase>('loading');
  const [form, setForm] = useState<PublicFormDto | null>(null);
  const [loadError, setLoadError] = useState('');
  const [session, setSession] = useState<PublicSessionState | null>(null);
  const [sessionToken, setSessionToken] = useState('');
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [qTimeLeft, setQTimeLeft] = useState<number | null>(null);
  const [result, setResult] = useState<PublicResult | null>(null);
  const [finalStatus, setFinalStatus] = useState<string>('Submitted');

  // Identity form
  const [anonymous, setAnonymous] = useState(false);
  const [identity, setIdentity] = useState<Record<string, string>>({});

  const storageKey = `uniask-session-${token}`;
  const completedKey = `uniask-completed-${token}`;
  const clientId = useMemo(() => {
    try {
      let cid = localStorage.getItem('uniask-client-id');
      if (!cid) {
        cid = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        localStorage.setItem('uniask-client-id', cid);
      }
      return cid;
    } catch { return ''; }
  }, []);
  const saveTimers = useRef<Record<string, number>>({});
  const submittingRef = useRef(false);
  const draftsRef = useRef<Record<string, AnswerDraft>>({});
  draftsRef.current = drafts;

  const loadForm = useCallback(async () => {
    setPhase('loading');
    setLoadError('');
    try {
      const f = await api<PublicFormDto>(`/api/public/forms/${encodeURIComponent(token)}`, { raw: true });
      setForm(f);
      if (f.availability !== 'open') {
        setLoadError(f.availabilityMessage || 'هذا النموذج غير متاح للمشاركة حاليًا.');
        setPhase('error');
        return;
      }
      // Try to resume saved session
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        try {
          const st = await api<PublicSessionState>(`/api/public/sessions/${encodeURIComponent(saved)}`, { raw: true });
          applyServerState(f, st, saved);
          return;
        } catch { localStorage.removeItem(storageKey); }
      }
      // One attempt per participant/browser: never show the welcome screen again after submission.
      if (isSingleAttempt(f) && localStorage.getItem(completedKey)) {
        setResult(null);
        setFinalStatus('Submitted');
        setPhase('done');
        return;
      }
      setPhase('welcome');
    } catch (e) {
      setLoadError(errMsg(e));
      setPhase('error');
    }
  }, [token, storageKey, completedKey]);

  const applyServerState = (f: PublicFormDto, st: PublicSessionState, stoken: string) => {
    setSession(st);
    setSessionToken(stoken);
    setRemaining(st.remainingSeconds ?? null);
    const map: Record<string, AnswerDraft> = {};
    for (const q of f.questions) {
      const a = st.answers.find(x => x.formQuestionId === q.id);
      map[q.id] = draftFromServer(q, a);
    }
    setDrafts(map);
    draftsRef.current = map;
    if (st.status === 'Submitted' || st.status === 'Expired' || st.status === 'Abandoned') {
      setResult(st.result ?? null);
      setFinalStatus(st.status);
      localStorage.removeItem(storageKey);
      if (isSingleAttempt(f)) localStorage.setItem(completedKey, '1');
      setPhase('done');
    } else {
      setCurrentIdx(Math.min(st.currentQuestionIndex || 0, Math.max(0, f.questions.length - 1)));
      setPhase('questions');
    }
  };

  useEffect(() => { loadForm(); }, [loadForm]);

  // Keep body background clean for the public page
  useEffect(() => {
    document.title = form?.title ? `${form.title} | UniAsk` : 'UniAsk';
    return () => { document.title = 'UniAsk'; };
  }, [form]);

  // Countdown for whole session
  useEffect(() => {
    if (!session || session.status !== 'InProgress' || !session.expiresAt) { setRemaining(null); return; }
    const tick = () => {
      const secs = Math.max(0, Math.floor((new Date(session.expiresAt as string).getTime() - Date.now()) / 1000));
      setRemaining(secs);
      if (secs <= 0 && !submittingRef.current) {
        submittingRef.current = true;
        void finalize(true);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.expiresAt, session?.status]);

  // Heartbeat
  useEffect(() => {
    if (phase !== 'questions' && phase !== 'review') return;
    if (!sessionToken) return;
    const id = window.setInterval(async () => {
      try {
        const hb = await api<HeartbeatResponse>(`/api/public/sessions/${encodeURIComponent(sessionToken)}/heartbeat`, { raw: true, method: 'POST' });
        if (hb.expired || hb.status !== 'InProgress') {
          const st = await api<PublicSessionState>(`/api/public/sessions/${encodeURIComponent(sessionToken)}`, { raw: true });
          if (form) applyServerState(form, st, sessionToken);
        } else if (hb.remainingSeconds !== null && hb.remainingSeconds !== undefined) {
          setRemaining(hb.remainingSeconds);
        }
      } catch { /* transient network errors are ignored; next heartbeat retries */ }
    }, 25000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, sessionToken, form]);

  const visibleQuestions = useMemo<PublicQuestion[]>(() => {
    if (!form) return [];
    const list = [...form.questions].sort((a, b) => a.order - b.order);
    const byId = new Map(list.map(q => [q.id, q]));
    const hidden = new Set<string>();
    // iterative evaluation (max depth = list length)
    for (let pass = 0; pass < list.length; pass++) {
      for (const q of list) {
        let vis = true;
        for (const c of q.conditions || []) {
          const dep = byId.get(c.dependsOnFormQuestionId);
          if (!dep) continue;
          const depVisible = !hidden.has(dep.id);
          const matched = depVisible && evalCondition(dep, drafts[dep.id], c);
          if (c.hideWhenMatched ? matched : !matched) { vis = false; break; }
        }
        if (vis) hidden.delete(q.id); else hidden.add(q.id);
      }
    }
    return list.filter(q => !hidden.has(q.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, drafts]);

  const visibleRef = useRef<PublicQuestion[]>([]);
  visibleRef.current = visibleQuestions;

  // Per-question timer
  useEffect(() => {
    if (phase !== 'questions' || !form) { setQTimeLeft(null); return; }
    if (form.oneQuestionPerPage) {
      const q = visibleQuestions[currentIdx];
      const limit = q?.timeLimitSeconds ?? form.perQuestionTimeLimitSeconds ?? null;
      if (!limit) { setQTimeLeft(null); return; }
      setQTimeLeft(limit);
      const id = window.setInterval(() => {
        setQTimeLeft(prev => {
          if (prev === null) return null;
          if (prev <= 1) {
            window.clearInterval(id);
            advance(true);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
      return () => window.clearInterval(id);
    }
    let limit: number | null = form.perQuestionTimeLimitSeconds ?? null;
    const anyQ = visibleQuestions.find(q => !!q.timeLimitSeconds);
    if (anyQ) limit = null;
    if (!limit) { setQTimeLeft(null); return; }
    setQTimeLeft(limit);
    const id = window.setInterval(() => setQTimeLeft(prev => (prev === null ? null : Math.max(0, prev - 1))), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, currentIdx, form?.oneQuestionPerPage, form?.perQuestionTimeLimitSeconds, visibleQuestions.length]);

  const startSession = async (asAnonymous: boolean) => {
    if (!form) return;
    setBusy(true); setError('');
    try {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const body: Record<string, unknown> = {
        anonymous: asAnonymous,
        clientId: clientId || null,
        browser: ua.slice(0, 240),
        deviceType: /Mobile|Android|iPhone|iPad/i.test(ua) ? 'Mobile' : 'Desktop',
        technicalInfo: JSON.stringify({ ua, lang: navigator.language, screen: `${window.screen.width}x${window.screen.height}` }).slice(0, 1800),
      };
      if (!asAnonymous) {
        const fields = form.participantFields.filter(f => f.mode !== 'Disabled');
        const custom: Record<string, string> = {};
        for (const f of fields) {
          const v = (identity[f.fieldKey] || '').trim();
          if (!v) continue;
          if (f.isCustom || !['FullName', 'Phone', 'Department', 'EmployeeId', 'Email'].includes(f.fieldKey)) custom[f.fieldKey] = v;
          else if (f.fieldKey === 'FullName') body.fullName = v;
          else if (f.fieldKey === 'Phone') body.phone = v;
          else if (f.fieldKey === 'EmployeeId') body.employeeId = v;
          else if (f.fieldKey === 'Email') body.email = v;
          else if (f.fieldKey === 'Department') body.departmentId = v;
        }
        if (Object.keys(custom).length) body.customFields = custom;
      }
      const res = await api<{ sessionToken: string; resumed: boolean; state: PublicSessionState }>(
        `/api/public/forms/${encodeURIComponent(token)}/sessions`, { raw: true, method: 'POST', body });
      localStorage.setItem(storageKey, res.sessionToken);
      applyServerState(form, res.state, res.sessionToken);
      if (res.state.status === 'InProgress') setPhase('questions');
    } catch (e) {
      setError(errMsg(e));
      // The form may have just closed (end date reached): reload to show the formal "duration ended" screen.
      if (e instanceof ApiError && e.status === 409) void loadForm();
    } finally { setBusy(false); }
  };

  const saveQuestion = useCallback(async (q: PublicQuestion, d: AnswerDraft) => {
    if (!sessionToken) return;
    setSavingIds(p => ({ ...p, [q.id]: true }));
    try {
      await api(`/api/public/sessions/${encodeURIComponent(sessionToken)}/answers/${q.id}`, {
        raw: true, method: 'PUT', body: buildPayload(q, d),
      });
    } catch (e) {
      const msg = errMsg(e);
      setError(msg);
    } finally {
      setSavingIds(p => { const n = { ...p }; delete n[q.id]; return n; });
    }
  }, [sessionToken]);

  const updateDraft = (q: PublicQuestion, updater: (prev: AnswerDraft) => AnswerDraft, immediate = false) => {
    const prev = draftsRef.current[q.id] || EMPTY_DRAFT;
    const next = updater(prev);
    draftsRef.current = { ...draftsRef.current, [q.id]: next };
    setDrafts(prevMap => ({ ...prevMap, [q.id]: next }));
    setError('');
    const existing = saveTimers.current[q.id];
    if (existing) window.clearTimeout(existing);
    if (immediate) { void saveQuestion(q, next); return; }
    saveTimers.current[q.id] = window.setTimeout(() => { void saveQuestion(q, next); }, 450);
  };

  const flushPending = async () => {
    // Cancel timers and save any unsaved drafts synchronously before submit
    const pending: Promise<void>[] = [];
    for (const [qid, t] of Object.entries(saveTimers.current)) {
      if (t) window.clearTimeout(t);
      delete saveTimers.current[qid];
      const q = form?.questions.find(x => x.id === qid);
      const d = draftsRef.current[qid];
      if (q && d) pending.push(saveQuestion(q, d));
    }
    await Promise.all(pending);
  };

  const finalize = useCallback(async (_timedOut = false) => {
    if (!sessionToken) return;
    setBusy(true); setError('');
    try {
      await flushPending();
      const st = await api<PublicSessionState>(`/api/public/sessions/${encodeURIComponent(sessionToken)}/submit`, { raw: true, method: 'POST' });
      setSession(st);
      setResult(st.result ?? null);
      setFinalStatus(st.status);
      localStorage.removeItem(storageKey);
      if (form && isSingleAttempt(form)) localStorage.setItem(completedKey, '1');
      setPhase('done');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      const msg = errMsg(e);
      setError(msg);
      // If session expired on the server, refresh state to show the final screen
      if (msg.includes('انته') || msg.includes('إرسال')) {
        try {
          const st = await api<PublicSessionState>(`/api/public/sessions/${encodeURIComponent(sessionToken)}`, { raw: true });
          if (st.status !== 'InProgress') {
            setResult(st.result ?? null); setFinalStatus(st.status);
            localStorage.removeItem(storageKey);
            if (form && isSingleAttempt(form)) localStorage.setItem(completedKey, '1');
            setPhase('done');
          }
        } catch { /* ignore */ }
      }
      submittingRef.current = false;
    } finally { setBusy(false); }
  }, [sessionToken, storageKey, completedKey, form]);

  const submitWithValidation = async () => {
    if (!form) return;
    const missing = visibleQuestions.filter(q => q.isRequired && !isAnsweredLocal(q, draftsRef.current[q.id]));
    if (missing.length > 0 && !form.oneQuestionPerPage) {
      setError(`يجب الإجابة عن ${missing.length} سؤال مطلوب قبل الإرسال.`);
      const el = document.getElementById(`q-${missing[0].id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    await finalize(false);
  };

  const advance = (auto = false) => {
    if (!form) return;
    const vis = visibleRef.current;
    const q = vis[currentIdx];
    if (!auto && q && q.isRequired && !isAnsweredLocal(q, draftsRef.current[q.id])) {
      setError('هذا السؤال مطلوب. اختر إجابة للمتابعة.');
      return;
    }
    if (currentIdx < vis.length - 1) {
      setError('');
      setCurrentIdx(i => i + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (form.allowReview) {
      setPhase('review');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      void submitWithValidation();
    }
  };

  const goBack = () => {
    setError('');
    if (currentIdx > 0) {
      setCurrentIdx(i => i - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const jumpTo = (idx: number) => {
    setError('');
    setCurrentIdx(idx);
    setPhase('questions');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const uploadFile = async (q: PublicQuestion, file: File) => {
    if (!sessionToken) return;
    setBusy(true); setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api<{ fileId: string; name: string; size: number }>(
        `/api/public/sessions/${encodeURIComponent(sessionToken)}/upload`, { raw: true, method: 'POST', formData: fd });
      updateDraft(q, d => ({ ...d, jsonValue: JSON.stringify(res) }), true);
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(false); }
  };

  // ─── Render helpers ───
  if (phase === 'loading') {
    return (
      <div className="public-page">
        <div className="backdrop"><div className="orb" /></div>
        <div className="public-shell" style={{ paddingTop: '18vh' }}>
          <div className="public-card center-box">
            <span className="spinner lg" />
            <span>جارٍ تحميل النموذج…</span>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'error' || !form) {
    const availability = form?.availability;
    const ended = availability === 'ended';
    const notStarted = availability === 'notstarted';
    const infoOnly = ended || notStarted;
    const kind = form?.type === 'Quiz' ? 'الاختبار' : 'الاستبيان';
    const title = ended
      ? (form?.type === 'Quiz' ? 'انتهت مدة الاختبار' : 'انتهت مدة الاستبيان')
      : notStarted ? `لم يبدأ ${kind} بعد` : 'تعذر فتح النموذج';
    const text = ended
      ? `شكرًا لاهتمامك. انتهت المدة المحددة لهذا ${kind}${form?.endAt ? ` في ${fmtDateTime(form.endAt)}` : ''}، ولم يعد استقبال الإجابات متاحًا.`
      : notStarted
        ? `لم يحن موعد فتح ${kind} بعد. سيكون متاحًا بدءًا من ${form?.startAt ? fmtDateTime(form.startAt) : 'الموعد المحدد'}. يرجى المحاولة لاحقًا.`
        : (loadError || 'الرابط غير صالح أو انتهت صلاحيته.');
    return (
      <div className="public-page" style={form ? { ['--brand' as any]: form.primaryColor || undefined } : undefined}>
        <div className="backdrop"><div className="orb" /></div>
        <div className="public-shell" style={infoOnly ? undefined : { paddingTop: '14vh' }}>
          {infoOnly && form && (
            <div className="public-header">
              <span className="public-logo-fallback platform"><BrandMark /></span>
              <div className="grow">
                <div className="fw-800" style={{ fontSize: '1.02rem' }}>{form.title}</div>
                <div className="text-xs muted">{kind} · UniAsk</div>
              </div>
            </div>
          )}
          <div className="public-card text-center">
            <div className="empty">
              <span className="ico">{infoOnly ? <Clock size={28} /> : <AlertCircle size={28} />}</span>
              <h4>{title}</h4>
              <p style={{ whiteSpace: 'pre-line' }}>{text}</p>
              {infoOnly && <p className="text-xs muted">إذا كنت تعتقد أن هذا خطأ، تواصل مع من أرسل لك الرابط.</p>}
              {!infoOnly && <button className="btn btn-outline mt-2" onClick={() => void loadForm()}><RefreshCw size={15} /> إعادة المحاولة</button>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const brandStyle = { ['--brand' as any]: form.primaryColor || undefined };
  const totalVis = visibleQuestions.length;
  const answeredCount = visibleQuestions.filter(q => isAnsweredLocal(q, draftsRef.current[q.id])).length;
  const progressPct = totalVis ? Math.round((answeredCount / totalVis) * 100) : 0;
  const timerWarn = remaining !== null && remaining <= 60;

  const header = (
    <div className="public-header">
      {form.logoUrl
        ? <img src={form.logoUrl} alt="" className="public-logo" />
        : <span className="public-logo-fallback platform"><BrandMark /></span>}
      <div className="grow">
        <div className="fw-800" style={{ fontSize: '1.02rem' }}>{form.title}</div>
        <div className="text-xs muted">{form.type === 'Quiz' ? 'اختبار' : 'استبيان'} · UniAsk</div>
      </div>
      {phase === 'questions' && remaining !== null && (
        <span className={`timer-pill ${timerWarn ? 'warn' : ''}`} title="الوقت المتبقي">
          <Clock size={15} /> {fmtDuration(remaining)}
        </span>
      )}
    </div>
  );

  const shell = (children: React.ReactNode) => (
    <div className="public-page" style={brandStyle}>
      <div className="backdrop"><div className="orb" /></div>
      <div className="public-shell">
        {header}
        {children}
      </div>
    </div>
  );

  // ─── Welcome ───
  if (phase === 'welcome') {
    const start = () => {
      const fields = form.participantFields.filter(f => f.mode !== 'Disabled');
      const hasRequired = fields.some(f => f.mode === 'Required');
      if (form.allowAnonymous && !hasRequired) {
        setAnonymous(true);
        setPhase('identity');
      } else {
        setAnonymous(false);
        setPhase('identity');
      }
    };
    return shell(
      <div className="public-card">
        {form.coverImageUrl && <img src={form.coverImageUrl} alt="" className="public-cover" />}
        <div className="public-topline">
          <span className="badge solid-blue">{form.type === 'Quiz' ? 'اختبار' : 'استبيان'}</span>
          {form.totalTimeLimitMinutes ? <span className="badge"><Clock size={12} /> {form.totalTimeLimitMinutes} دقيقة</span> : null}
          <span className="badge">{form.questions.length} سؤال</span>
        </div>
        <h1 className="public-title">{form.welcomeTitle || form.title}</h1>
        <p className="public-desc" style={{ whiteSpace: 'pre-line' }}>
          {form.welcomeMessage || form.description || 'نشكر لك مشاركتك. يرجى الإجابة عن الأسئلة بصدق وتركيز.'}
        </p>
        {(form.startAt || form.endAt) && (
          <p className="text-xs muted mt-2">
            {form.startAt && form.endAt ? `متاح من ${fmtDateTime(form.startAt)} حتى ${fmtDateTime(form.endAt)}`
              : form.endAt ? `يُغلق في ${fmtDateTime(form.endAt)}` : `يبدأ في ${fmtDateTime(form.startAt)}`}
          </p>
        )}
        <div className="public-nav">
          <span />
          <button className="btn btn-primary btn-lg" onClick={start}>بدء المشاركة <ArrowLeft size={17} /></button>
        </div>
      </div>
    );
  }

  // ─── Identity ───
  if (phase === 'identity') {
    const fields = form.participantFields.filter(f => f.mode !== 'Disabled').sort((a, b) => a.order - b.order);
    const hasFields = fields.length > 0;
    const validateIdentity = () => {
      for (const f of fields) {
        if (f.mode === 'Required' && !(identity[f.fieldKey] || '').trim()) {
          setError(`الحقل «${f.label}» مطلوب.`);
          return false;
        }
      }
      return true;
    };
    const fieldInput = (f: PublicParticipantField) => {
      const key = f.fieldKey;
      const val = identity[key] || '';
      const set = (v: string) => { setIdentity(p => ({ ...p, [key]: v })); setError(''); };
      if (key === 'Department') {
        return (
          <select className="select" value={val} onChange={e => set(e.target.value)}>
            <option value="">— اختر الإدارة —</option>
            {form.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        );
      }
      const type = key === 'Email' ? 'email' : key === 'Phone' ? 'tel' : 'text';
      return <input className="input" type={type} value={val} placeholder={f.label} onChange={e => set(e.target.value)} />;
    };
    return shell(
      <div className="public-card">
        <h2 className="public-title" style={{ fontSize: '1.15rem' }}>بيانات المشارك</h2>
        <p className="public-desc">أدخل بياناتك للبدء في {form.type === 'Quiz' ? 'الاختبار' : 'الاستبيان'}.</p>
        {error && <div className="alert error mt-3"><AlertCircle size={16} /><span>{error}</span></div>}

        {hasFields && (
          <div className="col mt-3" style={{ gap: '10px' }}>
            {fields.map(f => (
              <div className="field" key={f.fieldKey} style={{ marginBottom: 0 }}>
                <label>{f.label}{!f.isCustom ? ` (${FIELD_KEY_LABEL[f.fieldKey] || f.fieldKey})` : ''}{f.mode === 'Required' && <span className="req">*</span>}</label>
                {fieldInput(f)}
              </div>
            ))}
          </div>
        )}
        {!hasFields && <div className="alert info mt-3"><AlertCircle size={16} /><span>لا تتطلب هذه المشاركة أي بيانات إضافية.</span></div>}

        <div className="public-nav">
          <button className="btn btn-ghost" onClick={() => { setError(''); setPhase('welcome'); }}><ArrowRight size={16} /> رجوع</button>
          <div className="row-wrap">
            {form.allowAnonymous && (
              <button className="btn btn-outline" disabled={busy} onClick={() => { setError(''); setAnonymous(true); void startSession(true); }}>
                {busy && anonymous ? <Loader2 size={15} className="spin" /> : null} المشاركة كمجهول
              </button>
            )}
            <button className="btn btn-primary" disabled={busy} onClick={() => {
              if (!validateIdentity()) return;
              setAnonymous(false);
              void startSession(false);
            }}>
              {busy && !anonymous ? <Loader2 size={15} /> : <ArrowLeft size={16} />} متابعة
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Done / Result ───
  if (phase === 'done') {
    const expired = finalStatus === 'Expired' || finalStatus === 'Abandoned';
    const showResult = !!result && (form.type === 'Quiz');
    const pct = result ? Math.round(result.percentage) : 0;
    const level = result?.performanceLevel || (result?.isPassed === true ? 'ناجح' : result?.isPassed === false ? 'غير ناجح' : 'النتيجة');
    return shell(
      <div className="success-stage">
        <section className="success-hero">
          <div className={`success-emblem ${expired ? 'warn' : ''}`}>
            <span className="emblem-ring r1" />
            <span className="emblem-ring r2" />
            <span className="emblem-core">{expired ? <Clock size={34} /> : <CheckCircle2 size={36} />}</span>
            <span className="emblem-spark s1" />
            <span className="emblem-spark s2" />
          </div>
          <span className="success-kicker">{expired ? 'انتهى وقت الجلسة' : 'تم الإرسال بنجاح'}</span>
          <h1>{expired ? 'انتهى وقت الجلسة' : (form.completionTitle || 'تم استلام إجاباتك')}</h1>
          <p className="success-lead">
            {expired
              ? 'تم إرسال إجاباتك تلقائيًا عند انتهاء الوقت المخصص، وتم حفظ ما أجبت عنه حتى هذه اللحظة.'
              : (form.completionMessage || form.thankYouMessage || 'شكرًا لك على المشاركة. تم حفظ إجاباتك بنجاح.')}
          </p>
          <div className="success-facts">
            <div className="success-fact">
              <span className="fact-ico"><FileText size={15} /></span>
              <span><small>النموذج</small><b>{form.title}</b></span>
            </div>
            <div className="success-fact">
              <span className="fact-ico"><CheckCircle2 size={15} /></span>
              <span><small>نوع النموذج</small><b>{form.type === 'Quiz' ? 'اختبار' : 'استبيان'} · {form.questions.length} سؤال</b></span>
            </div>
            <div className="success-fact">
              <span className="fact-ico"><ShieldCheck size={15} /></span>
              <span><small>حالة المشاركة</small><b>{expired ? 'أُرسلت تلقائيًا' : 'محفوظة ومسجلة'}</b></span>
            </div>
          </div>
        </section>

        {showResult && result && (
          <section className="success-result">
            <div className="result-score-col">
              <div className="result-ring result-ring-lg" style={{ ['--pct' as any]: `${Math.max(0, Math.min(100, pct))}%` }}>
                <span className="val num">{pct}%</span>
              </div>
              <span className="result-caption">النسبة المئوية</span>
              <div className={`result-status ${result.isPassed === true ? 'pass' : result.isPassed === false ? 'fail' : ''}`}>{level}</div>
            </div>
            <div className="result-summary-col">
              <span className="card-kicker">ملخص النتيجة</span>
              <h2>أداؤك في {form.title}</h2>
              <div className="result-metrics">
                <div className="result-metric"><small>الدرجة النهائية</small><b className="num">{Number(result.totalScore)} <em>/ {Number(result.maxScore)}</em></b></div>
                <div className="result-metric green"><small>إجابات صحيحة</small><b className="num">{result.correctCount}</b></div>
                <div className="result-metric red"><small>إجابات خاطئة</small><b className="num">{result.incorrectCount}</b></div>
                <div className="result-metric amber"><small>بدون إجابة</small><b className="num">{result.unansweredCount ?? 0}</b></div>
              </div>
            </div>
          </section>
        )}

        <section className="success-bottom">
          <div className="success-next-card">
            <span className="success-next-ico">{isSingleAttempt(form) ? <ShieldCheck size={20} /> : <RefreshCw size={20} />}</span>
            <div className="grow">
              <b>{isSingleAttempt(form) ? 'تم تسجيل مشاركتك' : 'هل تريد المشاركة مرة أخرى؟'}</b>
              <p>{isSingleAttempt(form) ? 'لا يمكن إرسال إجابات أخرى من هذا الجهاز. نشكر لك وقتك ومساهمتك.' : 'يمكنك بدء محاولة جديدة في أي وقت من هذا الجهاز.'}</p>
            </div>
            {!isSingleAttempt(form) && (
              <button className="btn btn-outline" onClick={() => { localStorage.removeItem(storageKey); setSession(null); setResult(null); setIdentity({}); setDrafts({}); loadForm(); }}>
                <RefreshCw size={15} /> العودة للبداية
              </button>
            )}
          </div>
          <div className="success-brand-card">
            <span className="success-brand-logo"><BrandMark /></span>
            <div><b>مدعوم بواسطة UniAsk</b><small>منصة الاستبيانات والاختبارات الذكية</small></div>
          </div>
        </section>

        {showResult && result && result.questionResults && result.questionResults.length > 0 && (
          <section className="public-card review-card">
            <div className="review-head">
              <div>
                <span className="card-kicker">تفاصيل الأداء</span>
                <h3>مراجعة الإجابات</h3>
              </div>
              <span className="badge">{result.questionResults.length} سؤال</span>
            </div>
            <div className="review-list">
              {result.questionResults.map((qr, idx) => {
                const q = form.questions.find(x => x.id === qr.formQuestionId);
                if (!q) return null;
                return (
                  <div key={qr.formQuestionId} className={`review-item ${qr.isCorrect === true ? 'ok' : qr.isCorrect === false ? 'bad' : ''}`}>
                    <div className="review-item-head">
                      <span className="review-num num">{String(idx + 1).padStart(2, '0')}</span>
                      <div className="grow fw-bold">{q.title}</div>
                      {qr.isCorrect === true ? <span className="badge green"><Check size={12} /> صحيحة</span>
                        : qr.isCorrect === false ? <span className="badge red"><X size={12} /> خاطئة</span>
                          : <span className="badge">بدون إجابة</span>}
                    </div>
                    {qr.score !== null && qr.score !== undefined && qr.maxScore !== null && qr.maxScore !== undefined && (
                      <div className="review-meta">الدرجة: <b className="num">{Number(qr.score)} / {Number(qr.maxScore)}</b></div>
                    )}
                    {qr.correctAnswerDisplay && <div className="review-answer"><span>الإجابة الصحيحة</span><b>{qr.correctAnswerDisplay}</b></div>}
                    {qr.explanation && <div className="review-explain">{qr.explanation}</div>}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ─── Questions / Review ───
  const isOnePerPage = form.oneQuestionPerPage;
  const curQ = isOnePerPage ? visibleQuestions[Math.min(currentIdx, totalVis - 1)] : undefined;

  const renderQuestionInput = (q: PublicQuestion, d: AnswerDraft) => {
    const setSel = (ids: string[], immediate = false) => updateDraft(q, p => ({ ...p, selectedOptionIds: ids }), immediate);

    switch (q.type) {
      case 'SingleChoice':
      case 'Dropdown':
      case 'TrueFalse':
      case 'YesNo':
      case 'RatingScale': {
        if (q.type === 'Dropdown') {
          return (
            <select className="select mt-3" value={d.selectedOptionIds[0] || ''} onChange={e => setSel(e.target.value ? [e.target.value] : [], true)}>
              <option value="">— اختر إجابة —</option>
              {q.options.map(o => <option key={o.id} value={o.id}>{o.text}</option>)}
            </select>
          );
        }
        if (q.type === 'RatingScale') {
          return (
            <div className="row-wrap mt-3" style={{ gap: 6 }}>
              {q.options.map(o => {
                const on = d.selectedOptionIds.includes(o.id);
                return (
                  <button key={o.id} type="button" className={`scale-btn ${on ? 'on' : ''}`} onClick={() => setSel([o.id], true)} title={o.text}>
                    {o.text}
                  </button>
                );
              })}
            </div>
          );
        }
        return (
          <div className="choice-list">
            {q.options.map(o => {
              const on = d.selectedOptionIds.includes(o.id);
              return (
                <button key={o.id} type="button" className={`choice ${on ? 'on' : ''}`} onClick={() => setSel([o.id], true)}>
                  <span className="marker">{on && <Check />}</span>
                  <span>{o.text}</span>
                </button>
              );
            })}
          </div>
        );
      }

      case 'MultipleChoice': {
        return (
          <div className="choice-list">
            {q.options.map(o => {
              const on = d.selectedOptionIds.includes(o.id);
              return (
                <button key={o.id} type="button" className={`choice multi ${on ? 'on' : ''}`} onClick={() => {
                  const next = on ? d.selectedOptionIds.filter(x => x !== o.id) : [...d.selectedOptionIds, o.id];
                  setSel(next, true);
                }}>
                  <span className="marker">{on && <Check />}</span>
                  <span>{o.text}</span>
                </button>
              );
            })}
          </div>
        );
      }

      case 'ShortText':
        return (
          <input className="input mt-3" value={d.text} maxLength={500}
            placeholder={q.instructions || 'اكتب إجابتك هنا…'}
            onChange={e => updateDraft(q, p => ({ ...p, text: e.target.value }))} />
        );

      case 'LongText':
        return (
          <textarea className="textarea mt-3" rows={4} value={d.text} maxLength={5000}
            placeholder={q.instructions || 'اكتب إجابتك هنا…'}
            onChange={e => updateDraft(q, p => ({ ...p, text: e.target.value }))} />
        );

      case 'Numeric':
        return (
          <input className="input mt-3 num" type="number" inputMode="decimal" value={d.numericValue} placeholder="أدخل رقمًا"
            style={{ maxWidth: 240 }}
            onChange={e => updateDraft(q, p => ({ ...p, numericValue: e.target.value }))} />
        );

      case 'LinearScale': {
        const min = q.scaleMin ?? 1;
        const max = q.scaleMax ?? 5;
        const vals: number[] = [];
        for (let i = min; i <= max && vals.length < 21; i++) vals.push(i);
        return (
          <div className="mt-3">
            <div className="row-wrap" style={{ gap: 6 }}>
              {vals.map(v => (
                <button key={v} type="button" className={`scale-btn ${d.numericValue === String(v) ? 'on' : ''}`}
                  onClick={() => updateDraft(q, p => ({ ...p, numericValue: String(v) }), true)}>
                  <span className="num">{v}</span>
                </button>
              ))}
            </div>
            {(q.scaleMinLabel || q.scaleMaxLabel) && (
              <div className="scale-labels"><span>{q.scaleMinLabel || ''}</span><span>{q.scaleMaxLabel || ''}</span></div>
            )}
          </div>
        );
      }

      case 'Date':
        return (
          <input className="input mt-3" type="date" value={d.text} style={{ maxWidth: 240 }}
            onChange={e => updateDraft(q, p => ({ ...p, text: e.target.value }), true)} />
        );

      case 'Time':
        return (
          <input className="input mt-3" type="time" value={d.text} style={{ maxWidth: 200 }}
            onChange={e => updateDraft(q, p => ({ ...p, text: e.target.value }), true)} />
        );

      case 'Ranking': {
        let order: string[] = [];
        try { order = d.jsonValue ? JSON.parse(d.jsonValue) : []; } catch { order = []; }
        const remainingOpts = q.options.filter(o => !order.includes(o.id));
        const toggle = (id: string) => {
          const next = order.includes(id) ? order.filter(x => x !== id) : [...order, id];
          updateDraft(q, p => ({ ...p, jsonValue: next.length ? JSON.stringify(next) : null }), true);
        };
        return (
          <div className="rank-list">
            {q.options.map(o => {
              const idx = order.indexOf(o.id);
              return (
                <button key={o.id} type="button" className={`rank-item ${idx >= 0 ? 'on' : ''}`} onClick={() => toggle(o.id)}>
                  <span className="rank-n num">{idx >= 0 ? idx + 1 : '·'}</span>
                  <span className="grow">{o.text}</span>
                  {idx >= 0 && <Check size={15} />}
                </button>
              );
            })}
            <div className="text-xs muted">اضغط على الخيارات بالترتيب من الأفضل إلى الأسفل. اضغط مجددًا لإلغاء الاختيار.</div>
            {order.length > 0 && remainingOpts.length >= 0 && (
              <button type="button" className="link-btn text-xs" onClick={() => updateDraft(q, p => ({ ...p, jsonValue: null }), true)}>إعادة ضبط الترتيب</button>
            )}
          </div>
        );
      }

      case 'Matrix':
      case 'MultiStatement': {
        let map: Record<string, string> = {};
        try { map = d.jsonValue ? JSON.parse(d.jsonValue) : {}; } catch { map = {}; }
        return (
          <div className="col mt-3" style={{ gap: 10 }}>
            <div className="text-xs muted">اختر إجابة واحدة لكل بند.</div>
            {q.matrixRows.map(r => (
              <div key={r.id} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px' }}>
                <div className="fw-bold" style={{ fontSize: '0.88rem', marginBottom: 8 }}>{r.label}</div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {q.options.map(o => {
                    const on = map[r.id] === o.id;
                    return (
                      <button key={o.id} type="button" className={`chip ${on ? 'on' : ''}`}
                        style={on ? { background: 'var(--brand-soft)', borderColor: 'var(--brand)', color: 'var(--brand-dark)' } : undefined}
                        onClick={() => {
                          const next = { ...map, [r.id]: o.id };
                          updateDraft(q, p => ({ ...p, jsonValue: JSON.stringify(next) }), true);
                        }}>
                        {on && <Check size={12} />} {o.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        );
      }

      case 'FileUpload': {
        let meta: { fileId?: string; name?: string; size?: number } | null = null;
        try { meta = d.jsonValue ? JSON.parse(d.jsonValue) : null; } catch { meta = null; }
        return (
          <div className="mt-3">
            {meta?.name ? (
              <div className="alert success" style={{ alignItems: 'center' }}>
                <CheckCircle2 size={16} />
                <span className="grow">{meta.name} {meta.size ? <span className="muted text-xs">({Math.round(meta.size / 1024)} KB)</span> : null}</span>
                <button type="button" className="link-btn text-xs" onClick={() => updateDraft(q, p => ({ ...p, jsonValue: null }), true)}>إزالة</button>
              </div>
            ) : (
              <label className="dropzone" style={{ display: 'block' }}>
                <input type="file" hidden onChange={e => {
                  const f = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (f) void uploadFile(q, f);
                }} />
                {busy ? <Loader2 size={26} /> : <FileUp size={26} />}
                <div className="fw-bold text-sm">اضغط لرفع ملف</div>
                <div className="text-xs muted">أقصى حجم 25 ميجابايت</div>
              </label>
            )}
            {d.jsonValue && !meta?.name && (
              <div className="alert info mt-2"><CheckCircle2 size={16} /><span>تم رفع الملف.</span></div>
            )}
          </div>
        );
      }

      default:
        return <div className="alert warn mt-3">نوع السؤال غير مدعوم.</div>;
    }
  };

  const renderQuestionCard = (q: PublicQuestion, idx: number) => {
    const d = drafts[q.id] || EMPTY_DRAFT;
    const saving = !!savingIds[q.id];
    const qTimer = q.timeLimitSeconds && isOnePerPage && q.id === curQ?.id ? qTimeLeft : null;
    return (
      <div className="public-card question-card" id={`q-${q.id}`} key={q.id}>
        <div className="row-between" style={{ marginBottom: 4 }}>
          <div className="q-number">
            {form.showQuestionNumbers !== false ? `السؤال ${idx + 1} من ${totalVis}` : ''}
            {q.isRequired && <span className="req">*</span>}
          </div>
          <div className="row" style={{ gap: 6 }}>
            {saving && <span className="text-xs muted row" style={{ gap: 4 }}><Loader2 size={12} /> جارٍ الحفظ…</span>}
            {qTimer !== null && qTimer !== undefined && (
              <span className={`timer-pill ${qTimer <= 10 ? 'warn' : ''}`} style={{ padding: '3px 9px', fontSize: '0.74rem' }}>
                <Clock size={12} /> {fmtDuration(qTimer)}
              </span>
            )}
          </div>
        </div>
        <div className="q-title">{q.title}</div>
        {q.description && <div className="q-desc">{q.description}</div>}
        {q.instructions && <div className="q-desc" style={{ fontStyle: 'italic' }}>{q.instructions}</div>}
        {q.imageUrl && <img src={q.imageUrl} alt="" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 10 }} />}
        {q.attachmentUrl && (
          <div className="mt-2"><a href={q.attachmentUrl} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline"><ArrowLeft size={13} /> مرفق السؤال</a></div>
        )}
        {renderQuestionInput(q, d)}
      </div>
    );
  };

  // Review phase
  if (phase === 'review') {
    const unanswered = visibleQuestions.filter(q => q.isRequired && !isAnsweredLocal(q, draftsRef.current[q.id]));
    return shell(
      <>
        {error && <div className="alert error"><AlertCircle size={16} /><span>{error}</span></div>}
        <div className="public-card">
          <h2 className="public-title" style={{ fontSize: '1.15rem' }}>مراجعة الإجابات</h2>
          <p className="public-desc">راجع إجاباتك قبل الإرسال النهائي. يمكنك تعديل أي إجابة بالضغط عليها.</p>
          {!form.allowBackwardNavigation && <div className="alert info mt-3"><AlertCircle size={16} /><span>الرجوع لتعديل الإجابات غير مسموح في هذا النموذج.</span></div>}
          {unanswered.length > 0 && (
            <div className="alert warn mt-3"><AlertCircle size={16} /><span>لديك {unanswered.length} سؤال مطلوب بدون إجابة. اضغط عليه للإجابة.</span></div>
          )}
          <div className="col mt-3" style={{ gap: 8 }}>
            {visibleQuestions.map((q, i) => {
              const ans = isAnsweredLocal(q, draftsRef.current[q.id]);
              return (
                <button key={q.id} type="button" className="rank-item" disabled={!form.allowBackwardNavigation} style={{ textAlign: 'start' }}
                  onClick={() => { if (form.allowBackwardNavigation) jumpTo(i); }}>
                  <span className="rank-n num">{i + 1}</span>
                  <span className="grow clip" style={{ fontWeight: 600 }}>{q.title}</span>
                  {ans ? <span className="badge green"><Check size={12} /> تمت الإجابة</span> : <span className="badge amber">بدون إجابة</span>}
                </button>
              );
            })}
          </div>
          <div className="public-nav">
            {form.allowBackwardNavigation
              ? <button className="btn btn-ghost" onClick={() => jumpTo(Math.max(0, totalVis - 1))}><ArrowRight size={16} /> تعديل الإجابات</button>
              : <span />}
            <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => void finalize(false)}>
              {busy ? <Loader2 size={16} /> : <Send size={16} />} إرسال الإجابات
            </button>
          </div>
        </div>
      </>
    );
  }

  // Questions phase — single-question mode
  if (isOnePerPage) {
    if (!curQ) {
      return shell(<div className="public-card"><div className="empty"><h4>لا توجد أسئلة</h4></div></div>);
    }
    return shell(
      <>
        {form.showProgress !== false && (
          <div className="mb-3">
            <div className="row-between text-xs muted mb-1">
              <span>السؤال {Math.min(currentIdx + 1, totalVis)} من {totalVis}</span>
              <span className="num">{progressPct}%</span>
            </div>
            <div className="progress"><span style={{ width: `${progressPct}%` }} /></div>
          </div>
        )}
        {error && <div className="alert error"><AlertCircle size={16} /><span>{error}</span></div>}
        {renderQuestionCard(curQ, currentIdx)}
        <div className="public-nav">
          {form.allowBackwardNavigation && currentIdx > 0
            ? <button className="btn btn-outline" onClick={goBack}><ArrowRight size={16} /> السابق</button>
            : <span />}
          <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => advance(false)}>
            {currentIdx < totalVis - 1 ? (form.allowReview && currentIdx === totalVis - 1 ? 'المراجعة' : 'التالي') : (form.allowReview ? 'المراجعة' : 'إرسال الإجابات')}
            {currentIdx < totalVis - 1 ? <ArrowLeft size={17} /> : <Send size={16} />}
          </button>
        </div>
        <div className="dots-nav">
          {visibleQuestions.map((q, i) => (
            <button key={q.id} type="button"
              className={`dot-btn ${isAnsweredLocal(q, draftsRef.current[q.id]) ? 'ans' : ''} ${i === currentIdx ? 'cur' : ''}`}
              disabled={!form.allowBackwardNavigation && i !== currentIdx}
              onClick={() => { if (form.allowBackwardNavigation || i === currentIdx) { setError(''); setCurrentIdx(i); } }}>
              {i + 1}
            </button>
          ))}
        </div>
      </>
    );
  }

  // Questions phase — all questions on one page
  let lastSection: string | null | undefined = undefined;
  const sectionsById = new Map(form.sections.map(s => [s.id, s]));
  return shell(
    <>
      {form.showProgress !== false && (
        <div className="mb-3">
          <div className="row-between text-xs muted mb-1">
            <span>تمت الإجابة عن {answeredCount} من {totalVis}</span>
            <span className="num">{progressPct}%</span>
          </div>
          <div className="progress"><span style={{ width: `${progressPct}%` }} /></div>
        </div>
      )}
      {error && <div className="alert error"><AlertCircle size={16} /><span>{error}</span></div>}
      {visibleQuestions.map((q, i) => {
        const sid = q.sectionId || null;
        const showSection = sid !== lastSection && (sid !== null || lastSection !== undefined);
        const sec = sid ? sectionsById.get(sid) : null;
        lastSection = sid;
        return (
          <React.Fragment key={q.id}>
            {sec && showSection && (
              <div className="public-card" style={{ padding: '12px 16px', marginBottom: 12 }}>
                <div className="fw-800" style={{ fontSize: '0.95rem', color: 'var(--brand-dark)' }}>{sec.title}</div>
                {sec.description && <div className="text-xs muted mt-1">{sec.description}</div>}
              </div>
            )}
            {renderQuestionCard(q, i)}
          </React.Fragment>
        );
      })}
      <div className="public-nav">
        <span />
        <div className="row-wrap">
          {form.allowReview && (
            <button className="btn btn-outline" onClick={() => { setError(''); setPhase('review'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              مراجعة الإجابات
            </button>
          )}
          <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => void submitWithValidation()}>
            {busy ? <Loader2 size={16} /> : <Send size={16} />} إرسال الإجابات
          </button>
        </div>
      </div>
    </>
  );
}

// Small icon re-exports kept for tree-shaking consistency with the rest of the app
void ChevronLeft; void ChevronRight; void Upload;
