import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowDown, ArrowUp, BookOpenCheck, Check, CheckCircle2, ChevronLeft, FileText, FilePlus2, Layers,
  Loader2, Merge, Plus, RefreshCw, Rocket, Scissors, Sparkles, Trash2, UploadCloud, X, XCircle, Eye, History,
} from 'lucide-react';
import { formsApi, importsApi, taxonomyApi } from '../services/endpoints';
import { Alert, Badge, ConfirmModal, EmptyState, Field, Modal, PageHeader, SkeletonRows, Switch, useToast } from '../components/ui';
import {
  DIFFICULTY_LABEL, IMPORT_STATUS_LABEL, QUESTION_TYPES, fmtDateTime, questionTypeMeta,
  type CategoryDto, type FormListResult, type ImportDraft, type ImportDraftOption, type ImportJobDetail, type ImportJobListItem, type QuestionType,
} from '../types';

const PROCESSING = ['Uploaded', 'Processing', 'Extracting', 'Cleaning', 'Categorizing'];
const STAGES = [
  { key: 'AwaitingQuestionApproval', label: 'اعتماد الأسئلة', n: 1 },
  { key: 'AwaitingCategoryApproval', label: 'اعتماد التصنيفات', n: 2 },
  { key: 'AwaitingAnswerConfiguration', label: 'ضبط الخيارات', n: 3 },
  { key: 'AwaitingFinalReview', label: 'المراجعة النهائية', n: 4 },
];
const STATUS_COLOR: Record<string, string> = {
  AwaitingQuestionApproval: 'blue', AwaitingCategoryApproval: 'purple', AwaitingAnswerConfiguration: 'amber', AwaitingFinalReview: 'teal',
  Completed: 'green', Failed: 'red', Uploaded: 'blue', Processing: 'blue', Extracting: 'blue', Cleaning: 'blue', Categorizing: 'blue',
};
const DRAFT_STATUS: Record<string, { label: string; color: string }> = {
  Pending: { label: 'بانتظار المراجعة', color: 'amber' }, Approved: { label: 'معتمد', color: 'green' },
  Rejected: { label: 'مرفوض', color: 'red' }, Merged: { label: 'مدموج', color: 'purple' },
};
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.rtf,.ppt,.pptx';

export default function AiImport() {
  const toast = useToast();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<ImportJobListItem[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [forms, setForms] = useState<FormListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [job, setJob] = useState<ImportJobDetail | null>(null);
  const [jobLoading, setJobLoading] = useState(false);

  // Upload form
  const [title, setTitle] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [fin, setFin] = useState<{ mode: 'bank' | 'newform' | 'existing'; formTitle: string; formType: 'Quiz' | 'Survey'; formId: string }>({ mode: 'newform', formTitle: '', formType: 'Quiz', formId: '' });
  const [finResult, setFinResult] = useState<{ createdQuestions: number; formId?: string | null; message: string } | null>(null);
  const [splitDraft, setSplitDraft] = useState<ImportDraft | null>(null);
  const [splitText, setSplitText] = useState('');
  const [mergeTarget, setMergeTarget] = useState<ImportDraft | null>(null);
  const [mergeInto, setMergeInto] = useState('');

  const loadJobs = useCallback(async () => {
    try { setJobs(await importsApi.list()); } catch (e: any) { setError(e?.message || 'فشل تحميل الوظائف'); }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await Promise.all([
        loadJobs(),
        taxonomyApi.categories().then(setCategories).catch(() => {}),
        formsApi.list({ pageSize: 100 }).then(setForms).catch(() => {}),
      ]);
      setLoading(false);
    })();
  }, [loadJobs]);

  const openJob = useCallback(async (id: string, silent = false) => {
    if (!silent) setJobLoading(true);
    try {
      const d = await importsApi.get(id);
      setJob(d);
    } catch (e: any) { if (!silent) toast.error(e?.message || 'فشل تحميل الوظيفة'); }
    finally { if (!silent) setJobLoading(false); }
  }, [toast]);

  // Poll while the AI pipeline is running
  useEffect(() => {
    if (!job || !PROCESSING.includes(job.status)) return;
    const t = setInterval(async () => {
      try {
        const d = await importsApi.get(job.id);
        setJob(d);
        if (!PROCESSING.includes(d.status)) { loadJobs(); }
      } catch { /* keep polling */ }
    }, 2500);
    return () => clearInterval(t);
  }, [job, loadJobs]);

  const doUpload = async () => {
    if (!title.trim()) { toast.error('أدخل عنوانًا للاستيراد'); return; }
    if (files.length === 0) { toast.error('اختر ملفًا واحدًا على الأقل'); return; }
    setUploading(true); setError('');
    try {
      const detail = await importsApi.upload(title.trim(), files);
      toast.success('تم رفع الملفات وبدأت المعالجة');
      setTitle(''); setFiles([]);
      setJob(detail);
      await loadJobs();
      // refresh detail if pipeline already progressed
      setTimeout(() => openJob(detail.id, true), 1200);
    } catch (e: any) { toast.error(e?.message || 'فشل رفع الملفات'); }
    finally { setUploading(false); }
  };

  const onPick = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list);
    const ok = picked.filter(f => /\.(pdf|docx?|xlsx?|csv|txt|rtf|pptx?)$/i.test(f.name));
    if (ok.length !== picked.length) toast.error('بعض الملفات بصيغة غير مدعومة وتم تجاهلها');
    setFiles(prev => {
      const merged = [...prev, ...ok];
      return merged.filter((f, i) => merged.findIndex(x => x.name === f.name && x.size === f.size) === i).slice(0, 5);
    });
  };

  const refreshJob = async () => { if (job) await openJob(job.id, true); };

  const run = async (fn: () => Promise<any>, okMsg?: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast.success(okMsg);
      await refreshJob();
      await loadJobs();
      return r;
    } catch (e: any) { toast.error(e?.message || 'فشل تنفيذ الإجراء'); return null; }
    finally { setBusy(false); }
  };

  const doFinalize = async () => {
    if (!job) return;
    if (fin.mode === 'newform' && !fin.formTitle.trim()) { toast.error('أدخل عنوان النموذج الجديد'); return; }
    if (fin.mode === 'existing' && !fin.formId) { toast.error('اختر النموذج الهدف'); return; }
    setBusy(true);
    try {
      const body = fin.mode === 'existing'
        ? { saveToBank: true, formId: fin.formId, formTitle: null, formType: null, addAllApproved: true }
        : { saveToBank: true, formId: null, formTitle: fin.mode === 'newform' ? fin.formTitle.trim() : null, formType: fin.formType, addAllApproved: true };
      const r = await importsApi.finalize(job.id, body);
      setFinalizeOpen(false); setFinResult(r);
      toast.success(r.message);
      await refreshJob(); await loadJobs();
    } catch (e: any) { toast.error(e?.message || 'فشل الاعتماد النهائي'); }
    finally { setBusy(false); }
  };

  const stageIdx = job ? STAGES.findIndex(s => s.key === job.status) : -1;
  const approvedCount = job ? job.drafts.filter(d => d.status === 'Approved').length : 0;
  const pendingCount = job ? job.drafts.filter(d => d.status === 'Pending').length : 0;
  const roots = categories.filter(c => !c.parentId);
  const childrenOf = (id: string) => categories.filter(c => c.parentId === id);
  const activeDrafts = job ? job.drafts.filter(d => d.status !== 'Merged').sort((a, b) => a.order - b.order) : [];

  return (
    <>
      <PageHeader title="مركز الاستيراد الذكي" icon={<Sparkles size={22} />}
        sub="حوّل مستنداتك (PDF · Word · Excel · PowerPoint · CSV · TXT) إلى أسئلة منظمة عبر مسار معالجة بالذكاء الاصطناعي مع اعتماد بشري إلزامي على 4 مراحل"
        actions={<button className="btn btn-outline" onClick={() => { loadJobs(); if (job) openJob(job.id, true); }}><RefreshCw size={16} />تحديث</button>} />

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 340px) minmax(0, 1fr)', alignItems: 'start' }}>
        {/* Left: upload + jobs */}
        <div className="col">
          <div className="card">
            <div className="card-head"><UploadCloud size={17} /> استيراد مستندات جديدة</div>
            <div className="card-body">
              <Field label="عنوان الاستيراد" required><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: أسئلة التدريب الداخلي 2026" /></Field>
              <div className={`dropzone ${dragOver ? 'dragging' : ''}`} style={dragOver ? { borderColor: 'var(--brand)', background: 'var(--brand-light)' } : undefined}
                onClick={() => fileInput.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); setDragOver(false); onPick(e.dataTransfer.files); }}>
                <UploadCloud />
                <div className="fw-bold">اسحب الملفات هنا أو اضغط للاختيار</div>
                <div className="text-xs muted mt-1">حتى 5 ملفات · PDF, DOC/DOCX, XLS/XLSX, CSV, TXT, RTF, PPT/PPTX · تتم التحقق من نوع الملف الفعلي</div>
                <input ref={fileInput} type="file" hidden multiple accept={ACCEPT} onChange={e => { onPick(e.target.files); e.target.value = ''; }} />
              </div>
              {files.length > 0 && (
                <div className="mt-2">
                  {files.map((f, i) => (
                    <div key={i} className="option-row" style={{ padding: '6px 9px' }}>
                      <FileText size={15} color="var(--brand)" />
                      <span className="grow clip text-sm">{f.name}</span>
                      <span className="text-xs muted num">{(f.size / 1024).toFixed(0)} KB</span>
                      <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => setFiles(fs => fs.filter((_, xi) => xi !== i))}><X size={13} /></button>
                    </div>
                  ))}
                </div>
              )}
              <button className="btn btn-gradient w-100 mt-2" onClick={doUpload} disabled={uploading}>
                {uploading ? <span className="spinner" style={{ width: 15, height: 15, borderWidth: 2 }} /> : <Sparkles size={16} />}بدء الاستيراد الذكي
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><History size={17} /> وظائف الاستيراد <span className="actions"><Badge>{jobs.length}</Badge></span></div>
            <div className="card-body" style={{ padding: 8 }}>
              {loading ? <SkeletonRows rows={3} /> : jobs.length === 0 ? <div className="text-sm muted text-center" style={{ padding: 16 }}>لا توجد وظائف استيراد بعد.</div> : jobs.map(j => (
                <button key={j.id} type="button" onClick={() => openJob(j.id)} style={{ display: 'block', width: '100%', textAlign: 'start', border: `1px solid ${job?.id === j.id ? 'var(--brand)' : 'var(--line)'}`, background: job?.id === j.id ? 'var(--brand-soft)' : 'var(--surface)', borderRadius: 12, padding: '9px 11px', marginBottom: 6, cursor: 'pointer' }}>
                  <div className="row-between">
                    <b className="text-sm clip">{j.title}</b>
                    <Badge color={STATUS_COLOR[j.status]}>{IMPORT_STATUS_LABEL[j.status]}</Badge>
                  </div>
                  <div className="text-xs muted mt-1">{fmtDateTime(j.createdAt)} · {j.documentsCount} مستند · {j.approvedDrafts}/{j.draftsCount} معتمد</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: job detail */}
        <div>
          {jobLoading ? <SkeletonRows rows={6} /> : !job ? (
            <div className="card"><EmptyState icon={<Sparkles size={28} />} title="ابدأ استيرادًا ذكيًا"
              text="ارفع مستندًا يحتوي أسئلة أو محتوى تدريبي، وسيقوم النظام باستخراج النص وتنظيفه واكتشاف الأسئلة وتصنيفها تلقائيًا. لن يُضاف أي سؤال إلى بنك الأسئلة أو النماذج قبل اعتمادك النهائي." /></div>
          ) : (
            <>
              <div className="card card-pad mb-3">
                <div className="row-between mb-2">
                  <div>
                    <h2 style={{ fontSize: '1.05rem' }}>{job.title}</h2>
                    <div className="text-xs muted">{fmtDateTime(job.createdAt)}{job.completedAt ? ` · اكتملت ${fmtDateTime(job.completedAt)}` : ''}</div>
                  </div>
                  <Badge color={STATUS_COLOR[job.status]}>{IMPORT_STATUS_LABEL[job.status]}</Badge>
                </div>
                {job.statusMessage && <div className="text-sm muted mb-2">{job.statusMessage}</div>}
                {job.error && <Alert kind="error">{job.error}</Alert>}
                {PROCESSING.includes(job.status) ? (
                  <div className="alert info"><Loader2 size={17} className="spin" style={{ animation: 'spin 1s linear infinite' }} /><div><b>المعالجة جارية:</b> استخراج النص ← تنظيف المحتوى ← اكتشاف الأسئلة ← التصنيف الذكي. تُحدَّث الصفحة تلقائيًا.</div></div>
                ) : job.status === 'Failed' ? (
                  <button className="btn btn-outline-brand" onClick={() => run(() => importsApi.resume(job.id), 'تمت إعادة تشغيل المعالجة')} disabled={busy}><RefreshCw size={15} />استئناف المعالجة</button>
                ) : (
                  <div className="stepper" style={{ marginBottom: 0 }}>
                    {STAGES.map((s) => {
                      const done = job.status === 'Completed' || (stageIdx >= 0 && s.n - 1 < stageIdx);
                      const on = s.key === job.status;
                      return (
                        <React.Fragment key={s.key}>
                          <span className={`step ${on ? 'on' : done ? 'done' : ''}`}><span className="n">{done ? '✓' : s.n}</span>{s.label}</span>
                          {s.n < 4 && <ChevronLeft size={15} className="step-arrow" />}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Documents */}
              {job.documents.length > 0 && (
                <div className="card mb-3">
                  <div className="card-head"><FileText size={17} /> المستندات المصدر ({job.documents.length})</div>
                  <div className="table-scroll">
                    <table className="table">
                      <thead><tr><th>الملف</th><th>النوع</th><th>الحجم</th><th>الصفحات/الأوراق</th><th>الحالة</th></tr></thead>
                      <tbody>
                        {job.documents.map(d => (
                          <tr key={d.id}>
                            <td className="fw-bold">{d.originalName}</td>
                            <td><span className="mono">{d.mimeType}</span></td>
                            <td className="num text-sm">{(d.sizeBytes / 1024).toFixed(0)} KB</td>
                            <td className="num text-sm">{d.pageCount ?? '—'}</td>
                            <td>{d.error ? <Badge color="red">{d.error}</Badge> : <Badge color={d.status === 'Extracted' || d.status === 'Processed' ? 'green' : 'blue'}>{d.status}</Badge>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Stage 1: Question approval */}
              {job.status === 'AwaitingQuestionApproval' && (
                <StageQuestions job={job} categories={categories} busy={busy}
                  onRefresh={refreshJob}
                  onApprove={(id) => run(() => importsApi.approve(job.id, id), 'تم اعتماد السؤال')}
                  onReject={(id) => run(() => importsApi.reject(job.id, id), 'تم رفض السؤال')}
                  onApproveAll={() => run(() => importsApi.approveBulk(job.id, job.drafts.filter(d => d.status === 'Pending').map(d => d.id)), 'تم اعتماد جميع الأسئلة المعلقة')}
                  onSave={(id, body) => run(() => importsApi.updateDraft(job.id, id, body), 'تم حفظ تعديلات السؤال')}
                  onMerge={(d) => { setMergeTarget(d); setMergeInto(job.drafts.find(x => x.id !== d.id && x.status !== 'Merged')?.id || ''); }}
                  onSplit={(d) => { setSplitDraft(d); setSplitText(''); }}
                  onAdvance={async () => { await run(() => importsApi.advance(job.id), 'تم تأكيد الأسئلة — انتقلنا لاعتماد التصنيفات'); }}
                  pendingCount={pendingCount} approvedCount={approvedCount}
                />
              )}

              {/* Stage 2: Category approval */}
              {job.status === 'AwaitingCategoryApproval' && (
                <StageCategories job={job} categories={categories} busy={busy}
                  onRefresh={refreshJob}
                  onSave={(id, body) => run(() => importsApi.updateDraft(job.id, id, body), 'تم حفظ التصنيف')}
                  onAcceptSuggested={async (d) => {
                    const primary = d.primaryCategoryId || d.suggestedSubCategoryId || d.suggestedCategoryId;
                    if (!primary) { toast.error('لا يوجد اقتراح تصنيف — اختر تصنيفًا يدويًا'); return; }
                    await run(() => importsApi.updateDraft(job.id, d.id, { primaryCategoryId: primary }), 'تم اعتماد التصنيف المقترح');
                  }}
                  onConfirmAll={async (items: any[]) => {
                    const missing = job.drafts.filter(d => d.status === 'Approved' && !items.find(i => i.draftId === d.id && (i.primaryCategoryId || d.primaryCategoryId || d.suggestedCategoryId || d.suggestedSubCategoryId)));
                    if (missing.length > 0) { toast.error(`حدد تصنيفًا رئيسيًا لجميع الأسئلة المعتمدة (ناقص ${missing.length})`); return; }
                    await run(() => importsApi.confirmCategories(job.id, { items, approveAllPending: true }), 'تم تأكيد التصنيفات — انتقلنا لضبط الخيارات');
                  }}
                  approvedCount={approvedCount}
                />
              )}

              {/* Stage 3: Options */}
              {job.status === 'AwaitingAnswerConfiguration' && (
                <StageAnswers job={job} busy={busy}
                  onSave={(id, body) => run(() => importsApi.updateDraft(job.id, id, body), 'تم حفظ الخيارات')}
                  onConfirm={async () => { await run(() => importsApi.confirmAnswers(job.id), 'تم تأكيد الخيارات — جاهز للمراجعة النهائية'); }}
                  approvedCount={approvedCount}
                />
              )}

              {/* Stage 4: Final review */}
              {job.status === 'AwaitingFinalReview' && (
                <StageFinal job={job} categories={categories} busy={busy} onOpen={() => {
                  setFin({ mode: job.targetFormId ? 'existing' : 'newform', formTitle: job.title, formType: 'Quiz', formId: job.targetFormId || (forms?.items.find(f => f.status === 'Draft')?.id || '') });
                  setFinalizeOpen(true);
                }} />
              )}

              {job.status === 'Completed' && (
                <div className="card card-pad">
                  <Alert kind="success"><b>اكتمل الاستيراد.</b> {job.statusMessage} — جميع الأسئلة أضيفت كأسئلة «ذكاء اصطناعي معتمدة» وقابلة للتتبع ومختلفة بوضوح عن الأسئلة اليدوية.</Alert>
                  <div className="row-wrap">
                    <button className="btn btn-primary" onClick={() => navigate('/questions')}><BookOpenCheck size={16} />فتح بنك الأسئلة</button>
                    {job.targetFormId && <button className="btn btn-outline-brand" onClick={() => navigate(`/forms/${job.targetFormId}/builder`)}><FilePlus2 size={16} />فتح النموذج المرتبط</button>}
                    <button className="btn btn-outline" onClick={() => { setJob(null); window.scrollTo(0, 0); }}>استيراد مستند آخر</button>
                  </div>
                </div>
              )}

              {/* Approvals trail */}
              {job.approvals.length > 0 && (
                <div className="card card-pad mt-3">
                  <h3 style={{ fontSize: '0.92rem', marginBottom: 8 }}>سجل الاعتمادات</h3>
                  <ul className="timeline">
                    {job.approvals.map(a => (
                      <li key={a.id} className="answered">
                        <div className="timeline-time">{fmtDateTime(a.createdAt)}</div>
                        <div className="timeline-body"><b>{a.stage === 'QuestionApproval' ? 'اعتماد الأسئلة' : a.stage === 'CategoryApproval' ? 'اعتماد التصنيفات' : a.stage === 'AnswerConfiguration' ? 'ضبط الخيارات' : 'المراجعة النهائية'}</b> — {a.decision}{a.notes ? ` (${a.notes})` : ''}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Finalize modal */}
      <Modal open={finalizeOpen} title="الاعتماد النهائي للاستيراد" icon={<Rocket size={18} />} onClose={() => setFinalizeOpen(false)}
        footer={<><button className="btn btn-outline" onClick={() => setFinalizeOpen(false)} disabled={busy}>إلغاء</button><button className="btn btn-gradient" onClick={doFinalize} disabled={busy}>{busy && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}<Rocket size={15} />اعتماد ونهائي</button></>}>
        <Alert kind="info">سيتم إنشاء الأسئلة المعتمدة ({approvedCount}) في بنك الأسئلة كأسئلة معتمدة من مصدر ذكاء اصطناعي، مع الحفاظ على ارتباطها بالمستند المصدر. لن يُنشر أي نموذج تلقائيًا.</Alert>
        <div className="col" style={{ gap: 8 }}>
          <label className="checkbox"><input type="radio" name="fin" checked={fin.mode === 'newform'} onChange={() => setFin({ ...fin, mode: 'newform' })} />إنشاء نموذج جديد يحتوي هذه الأسئلة (مسودة)</label>
          <label className="checkbox"><input type="radio" name="fin" checked={fin.mode === 'existing'} onChange={() => setFin({ ...fin, mode: 'existing' })} />إضافة الأسئلة إلى نموذج موجود</label>
          <label className="checkbox"><input type="radio" name="fin" checked={fin.mode === 'bank'} onChange={() => setFin({ ...fin, mode: 'bank' })} />حفظ في بنك الأسئلة فقط</label>
        </div>
        {fin.mode === 'newform' && (
          <div className="form-grid mt-3">
            <Field label="عنوان النموذج الجديد" required><input className="input" value={fin.formTitle} onChange={e => setFin({ ...fin, formTitle: e.target.value })} /></Field>
            <Field label="نوع النموذج">
              <select className="select" value={fin.formType} onChange={e => setFin({ ...fin, formType: e.target.value as any })}>
                <option value="Quiz">اختبار (يتطلب إجابات صحيحة وخيارات صحيحة)</option><option value="Survey">استبيان (بدون إجابات صحيحة)</option>
              </select>
            </Field>
          </div>
        )}
        {fin.mode === 'existing' && (
          <Field label="النموذج الهدف" required><select className="select" value={fin.formId} onChange={e => setFin({ ...fin, formId: e.target.value })}>
            <option value="">اختر النموذج...</option>
            {(forms?.items || []).map(f => <option key={f.id} value={f.id}>{f.title} ({f.type === 'Quiz' ? 'اختبار' : 'استبيان'} · {f.status})</option>)}
          </select></Field>
        )}
        {fin.mode === 'existing' && forms && (forms.items.find(f => f.id === fin.formId)?.type === 'Quiz') && <Alert kind="warn">النموذج الهدف اختبار — ستُحفظ الأسئلة كإجابات صحيحة وفق الخيارات التي حددتها في المرحلة الثالثة، وتأكد من تحديد الإجابات الصحيحة.</Alert>}
      </Modal>

      <Modal open={!!finResult} title="تم الاعتماد النهائي بنجاح 🎉" icon={<CheckCircle2 size={18} />} onClose={() => setFinResult(null)} size="sm"
        footer={<><button className="btn btn-outline" onClick={() => setFinResult(null)}>إغلاق</button><button className="btn btn-primary" onClick={() => { setFinResult(null); navigate('/questions'); }}>بنك الأسئلة</button>{finResult?.formId && <button className="btn btn-primary" onClick={() => navigate(`/forms/${finResult.formId}/builder`)}>فتح النموذج</button>}</>}>
        <div className="text-sm">{finResult?.message}</div>
        <div className="fw-bold mt-2 num">{finResult?.createdQuestions} سؤال أُنشئ</div>
      </Modal>

      {/* Split modal */}
      <Modal open={!!splitDraft} title="تقسيم السؤال إلى سؤالين" icon={<Scissors size={18} />} onClose={() => setSplitDraft(null)}
        footer={<><button className="btn btn-outline" onClick={() => setSplitDraft(null)} disabled={busy}>إلغاء</button><button className="btn btn-primary" disabled={busy || !splitText.trim()} onClick={async () => {
          if (!splitDraft) return;
          const r = await run(() => importsApi.split(job!.id, splitDraft.id, { newCleanedText: splitText.trim() }), 'تم تقسيم السؤال');
          if (r !== null) { setSplitDraft(null); setSplitText(''); }
        }}>تقسيم</button></>}>
        {splitDraft && <Alert kind="info">السؤال الأصلي: <b>{splitDraft.cleanedText}</b><br />اكتب نص السؤال الجديد المنفصل:</Alert>}
        <Field label="نص السؤال الجديد" required><textarea className="textarea" value={splitText} onChange={e => setSplitText(e.target.value)} /></Field>
      </Modal>

      {/* Merge modal */}
      <Modal open={!!mergeTarget} title="دمج السؤال في سؤال آخر" icon={<Merge size={18} />} onClose={() => setMergeTarget(null)}
        footer={<><button className="btn btn-outline" onClick={() => setMergeTarget(null)} disabled={busy}>إلغاء</button><button className="btn btn-primary" disabled={busy || !mergeInto} onClick={async () => {
          if (!mergeTarget) return;
          const r = await run(() => importsApi.merge(job!.id, mergeTarget.id, mergeInto), 'تم دمج السؤال');
          if (r !== null) { setMergeTarget(null); }
        }}>دمج</button></>}>
        {mergeTarget && <Alert kind="info">سيتم دمج «<b>{mergeTarget.cleanedText}</b>» في السؤال المحدد أدناه (يبقى السؤال الهدف ويُعلَّم هذا السؤال كمدموج).</Alert>}
        <Field label="ادمج في" required>
          <select className="select" value={mergeInto} onChange={e => setMergeInto(e.target.value)}>
            {(job?.drafts || []).filter(d => d.id !== mergeTarget?.id && d.status !== 'Merged').map(d => <option key={d.id} value={d.id}>{d.cleanedText.slice(0, 90)}</option>)}
          </select>
        </Field>
      </Modal>
    </>
  );
}

// ═════════════════════════ Draft editing helpers ═════════════════════════
function catOptions(categories: CategoryDto[]) {
  const roots = categories.filter(c => !c.parentId);
  return roots.map(r => ({ id: r.id, name: r.name, children: categories.filter(c => c.parentId === r.id) }));
}

function CategorySelect({ value, onChange, categories, placeholder = '— بدون تصنيف —' }: { value: string; onChange: (v: string) => void; categories: CategoryDto[]; placeholder?: string }) {
  return (
    <select className="select input-sm" value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {catOptions(categories).map(r => (
        <React.Fragment key={r.id}>
          <option value={r.id}>{r.name}</option>
          {r.children.map(c => <option key={c.id} value={c.id}>— {c.name}</option>)}
        </React.Fragment>
      ))}
    </select>
  );
}

function DraftSource({ d }: { d: ImportDraft }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <button type="button" className="link-btn text-xs" onClick={() => setOpen(o => !o)}><Eye size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 3 }} />{open ? 'إخفاء النص الأصلي' : 'عرض النص الأصلي من المستند'}</button>
      {open && (
        <div className="mt-1" style={{ background: 'var(--surface-2)', borderRadius: 10, padding: '8px 10px', border: '1px dashed var(--line)' }}>
          <div className="text-xs muted mb-1">المصدر: {d.sourceLocation || 'غير محدد'}</div>
          <div className="text-xs" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{d.originalText || d.rawQuestionText || '—'}</div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Stage 1 ─────────────────────────
function StageQuestions({ job, categories, busy, onRefresh, onApprove, onReject, onApproveAll, onSave, onMerge, onSplit, onAdvance, pendingCount, approvedCount }: {
  job: ImportJobDetail; categories: CategoryDto[]; busy: boolean; onRefresh: () => void;
  onApprove: (id: string) => void; onReject: (id: string) => void; onApproveAll: () => void;
  onSave: (id: string, body: any) => Promise<any>; onMerge: (d: ImportDraft) => void; onSplit: (d: ImportDraft) => void; onAdvance: () => void;
  pendingCount: number; approvedCount: number;
}) {
  const drafts = job.drafts.filter(d => d.status !== 'Merged').sort((a, b) => a.order - b.order);
  return (
    <>
      <Alert kind="info"><Sparkles size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /><b>المرحلة 1 من 4 — مراجعة الأسئلة المستخرجة والمنظفة.</b> راجع كل سؤال، عدّل النص أو النوع أو الصعوبة، ادمج المكرر أو قسّم المركب، ثم اعتمد أو ارفض. لا يمكن الانتقال قبل البت في جميع الأسئلة.</Alert>
      <div className="card card-pad mb-3 row-wrap">
        <Badge color="green"><CheckCircle2 size={12} /> {approvedCount} معتمد</Badge>
        <Badge color="amber"><AlertTriangle size={12} /> {pendingCount} بانتظار المراجعة</Badge>
        <Badge color="red">{drafts.filter(d => d.status === 'Rejected').length} مرفوض</Badge>
        <Badge color="purple">{drafts.filter(d => d.needsReview).length} يحتاج مراجعة يدوية (ثقة منخفضة)</Badge>
        <div className="row" style={{ marginInlineStart: 'auto' }}>
          <button className="btn btn-outline btn-sm" onClick={onRefresh} disabled={busy}><RefreshCw size={14} /></button>
          <button className="btn btn-success btn-sm" onClick={onApproveAll} disabled={busy || pendingCount === 0}><Check size={14} />اعتماد كل المعلق</button>
          <button className="btn btn-primary btn-sm" onClick={onAdvance} disabled={busy || pendingCount > 0 || approvedCount === 0} title={pendingCount > 0 ? 'راجع جميع الأسئلة المعلقة أولًا' : ''}>الانتقال لاعتماد التصنيفات<ChevronLeft size={14} /></button>
        </div>
      </div>
      {drafts.map((d, i) => <DraftQuestionCard key={d.id} d={d} index={i + 1} categories={categories} busy={busy} onSave={onSave} onApprove={onApprove} onReject={onReject} onMerge={onMerge} onSplit={onSplit} />)}
    </>
  );
}

function DraftQuestionCard({ d, index, categories, busy, onSave, onApprove, onReject, onMerge, onSplit, stage = 'questions' }: {
  d: ImportDraft; index: number; categories: CategoryDto[]; busy: boolean; onSave: (id: string, body: any) => Promise<any>;
  onApprove?: (id: string) => void; onReject?: (id: string) => void; onMerge?: (d: ImportDraft) => void; onSplit?: (d: ImportDraft) => void; stage?: 'questions' | 'categories';
}) {
  const [text, setText] = useState(d.cleanedText);
  const [desc, setDesc] = useState(d.description || '');
  const [type, setType] = useState<string>(d.finalType || d.suggestedType || 'SingleChoice');
  const [difficulty, setDifficulty] = useState<string>(d.finalDifficulty || d.suggestedDifficulty || 'Medium');
  const [primary, setPrimary] = useState<string>(d.primaryCategoryId || d.suggestedCategoryId || d.suggestedSubCategoryId || '');
  const [secondary, setSecondary] = useState<string[]>(d.secondaryCategoryIds || []);
  const [tagsText, setTagsText] = useState((d.tags.length ? d.tags : d.suggestedTags).join('، '));
  const [numAns, setNumAns] = useState(d.numericAnswer != null ? String(d.numericAnswer) : '');
  const [numTol, setNumTol] = useState(d.numericTolerance != null ? String(d.numericTolerance) : '');
  const meta = questionTypeMeta(type);
  const st = DRAFT_STATUS[d.status] || DRAFT_STATUS.Pending;

  const save = async () => {
    const body: any = stage === 'questions'
      ? {
          cleanedText: text, description: desc, type, difficulty,
          primaryCategoryId: primary || null, secondaryCategoryIds: secondary,
          tags: tagsText.split(/[،,]/).map(t => t.trim()).filter(Boolean),
          numericAnswer: type === 'Numeric' && numAns !== '' ? Number(numAns) : null,
          numericTolerance: type === 'Numeric' && numTol !== '' ? Number(numTol) : null,
        }
      : { primaryCategoryId: primary || null, secondaryCategoryIds: secondary, tags: tagsText.split(/[،,]/).map(t => t.trim()).filter(Boolean) };
    await onSave(d.id, body);
  };

  return (
    <div className="card mb-3">
      <div className="card-head" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span className="qnum" style={{ width: 26, height: 26, borderRadius: 8, background: 'var(--brand-soft)', color: 'var(--brand-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12 }}>{index}</span>
        <Badge color={st.color}>{st.label}</Badge>
        <Badge color={d.confidence >= 0.8 ? 'green' : d.confidence >= 0.55 ? 'amber' : 'red'}>ثقة {Math.round(d.confidence * 100)}%</Badge>
        {d.needsReview && <Badge color="red"><AlertTriangle size={12} /> يحتاج مراجعة{d.reviewReason ? `: ${d.reviewReason}` : ''}</Badge>}
        {d.isDuplicateCandidate && <Badge color="purple">تشابه مع سؤال آخر</Badge>}
        {d.adminEdited && <Badge>عُدّل يدويًا</Badge>}
        {d.createdQuestionId && <Badge color="teal">أُنشئ في البنك</Badge>}
        <span className="actions"><span className="text-xs muted">{d.sourceLocation}</span></span>
      </div>
      <div className="card-body">
        {stage === 'questions' ? (
          <>
            <Field label="نص السؤال (بعد التنظيف الذكي — قابل للتعديل)"><textarea className="textarea" style={{ minHeight: 64 }} value={text} onChange={e => setText(e.target.value)} /></Field>
            <div className="form-grid">
              <Field label="الوصف (اختياري)"><input className="input input-sm" value={desc} onChange={e => setDesc(e.target.value)} /></Field>
              <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <Field label="نوع السؤال">
                  <select className="select input-sm" value={type} onChange={e => setType(e.target.value)}>
                    {QUESTION_TYPES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="الصعوبة">
                  <select className="select input-sm" value={difficulty} onChange={e => setDifficulty(e.target.value)}>
                    {Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
              </div>
            </div>
            {type === 'Numeric' && (
              <div className="form-grid">
                <Field label="الإجابة الرقمية الصحيحة (للاختبارات)"><input className="input input-sm" dir="ltr" type="number" step="any" value={numAns} onChange={e => setNumAns(e.target.value)} /></Field>
                <Field label="هامش التسامح"><input className="input input-sm" dir="ltr" type="number" step="any" value={numTol} onChange={e => setNumTol(e.target.value)} /></Field>
              </div>
            )}
            <div className="form-grid">
              <Field label="التصنيف الرئيسي">
                <CategorySelect value={primary} onChange={setPrimary} categories={categories} />
                {(d.suggestedCategoryName || d.suggestedSubCategoryName) && (
                  <span className="hint">اقتراح الذكاء الاصطناعي: {d.suggestedCategoryName}{d.suggestedSubCategoryName ? ` ← ${d.suggestedSubCategoryName}` : ''}
                    {(d.suggestedCategoryId || d.suggestedSubCategoryId) && <button type="button" className="link-btn" style={{ marginInlineStart: 6 }} onClick={() => setPrimary((d.suggestedSubCategoryId || d.suggestedCategoryId)!)}>تطبيق الاقتراح</button>}
                  </span>
                )}
              </Field>
              <Field label="الوسوم"><input className="input input-sm" value={tagsText} onChange={e => setTagsText(e.target.value)} placeholder="افصل بفاصلة" /></Field>
            </div>
            {categories.length > 0 && (
              <div className="field">
                <label>تصنيفات ثانوية</label>
                <div className="row-wrap" style={{ maxHeight: 84, overflowY: 'auto' }}>
                  {categories.filter(c => c.id !== primary).map(c => {
                    const on = secondary.includes(c.id);
                    return <button type="button" key={c.id} className={`chip ${on ? 'on' : ''}`} onClick={() => setSecondary(on ? secondary.filter(x => x !== c.id) : [...secondary, c.id])}>{on && <Check size={12} />}{c.name}</button>;
                  })}
                </div>
              </div>
            )}
            <DraftSource d={d} />
          </>
        ) : (
          <>
            <div className="fw-bold mb-1">{text}</div>
            {d.description && <div className="text-sm muted mb-2">{d.description}</div>}
            <div className="form-grid">
              <Field label="التصنيف الرئيسي">
                <CategorySelect value={primary} onChange={setPrimary} categories={categories} placeholder="اختر تصنيفًا..." />
                {(d.suggestedCategoryName || d.suggestedSubCategoryName) && (
                  <span className="hint">اقتراح الذكاء الاصطناعي: {d.suggestedCategoryName}{d.suggestedSubCategoryName ? ` ← ${d.suggestedSubCategoryName}` : ''} (ثقة {Math.round(d.confidence * 100)}%)</span>
                )}
              </Field>
              <Field label="الوسوم"><input className="input input-sm" value={tagsText} onChange={e => setTagsText(e.target.value)} placeholder="افصل بفاصلة" /></Field>
            </div>
            {categories.length > 0 && (
              <div className="field">
                <label>تصنيفات ثانوية</label>
                <div className="row-wrap" style={{ maxHeight: 84, overflowY: 'auto' }}>
                  {categories.filter(c => c.id !== primary).map(c => {
                    const on = secondary.includes(c.id);
                    return <button type="button" key={c.id} className={`chip ${on ? 'on' : ''}`} onClick={() => setSecondary(on ? secondary.filter(x => x !== c.id) : [...secondary, c.id])}>{on && <Check size={12} />}{c.name}</button>;
                  })}
                </div>
              </div>
            )}
            <DraftSource d={d} />
          </>
        )}

        <div className="row-wrap mt-3" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <button className="btn btn-outline btn-sm" onClick={save} disabled={busy || d.status === 'Merged'}><Check size={14} />حفظ التعديلات</button>
          {stage === 'questions' && onApprove && onReject && onMerge && onSplit && (
            <>
              <button className="btn btn-success btn-sm" onClick={() => onApprove(d.id)} disabled={busy || d.status === 'Approved'}><CheckCircle2 size={14} />اعتماد</button>
              <button className="btn btn-danger-soft btn-sm" onClick={() => onReject(d.id)} disabled={busy || d.status === 'Rejected'}><XCircle size={14} />رفض</button>
              <button className="btn btn-ghost btn-sm" onClick={() => onMerge(d)} disabled={busy}><Merge size={14} />دمج</button>
              <button className="btn btn-ghost btn-sm" onClick={() => onSplit(d)} disabled={busy}><Scissors size={14} />تقسيم</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── Stage 2 ─────────────────────────
function StageCategories({ job, categories, busy, onRefresh, onSave, onAcceptSuggested, onConfirmAll, approvedCount }: {
  job: ImportJobDetail; categories: CategoryDto[]; busy: boolean; onRefresh: () => void;
  onSave: (id: string, body: any) => Promise<any>; onAcceptSuggested: (d: ImportDraft) => void; onConfirmAll: (items: any[]) => void; approvedCount: number;
}) {
  const approved = job.drafts.filter(d => d.status === 'Approved').sort((a, b) => a.order - b.order);
  const [primaryMap, setPrimaryMap] = useState<Record<string, string>>({});
  const [secondaryMap, setSecondaryMap] = useState<Record<string, string[]>>({});
  const [tagsMap, setTagsMap] = useState<Record<string, string>>({});
  const [autoAll, setAutoAll] = useState(false);
  const primaryOf = (d: ImportDraft) => primaryMap[d.id] ?? (d.primaryCategoryId || d.suggestedCategoryId || d.suggestedSubCategoryId || '');
  const secondaryOf = (d: ImportDraft) => secondaryMap[d.id] ?? d.secondaryCategoryIds ?? [];
  const tagsOf = (d: ImportDraft) => tagsMap[d.id] ?? (d.tags.length ? d.tags : d.suggestedTags).join('، ');

  const confirmAll = () => {
    const items = approved.map(d => ({
      draftId: d.id,
      primaryCategoryId: primaryOf(d) || null,
      secondaryCategoryIds: secondaryOf(d),
      tags: tagsOf(d).split(/[،,]/).map(t => t.trim()).filter(Boolean),
    }));
    onConfirmAll(items);
  };

  const missing = approved.filter(d => !primaryOf(d)).length;

  return (
    <>
      <Alert kind="info"><Sparkles size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /><b>المرحلة 2 من 4 — تأكيد التصنيفات.</b> راجع اقتراحات الذكاء الاصطناعي لكل سؤال معتمد. لا تُعتمد التصنيفات ذات الثقة المنخفضة تلقائيًا — يجب أن تختار لها تصنيفًا صريحًا. لا يمكن ضبط الخيارات قبل تأكيد هذه المرحلة.</Alert>
      <div className="card card-pad mb-3 row-wrap">
        <Badge color="blue">{approvedCount} سؤال معتمد</Badge>
        <Badge color={missing > 0 ? 'red' : 'green'}>{missing > 0 ? `${missing} بدون تصنيف رئيسي` : 'جميع الأسئلة مصنفة'}</Badge>
        <label className="checkbox text-xs" style={{ marginInlineStart: 'auto' }}><input type="checkbox" checked={autoAll} onChange={e => setAutoAll(e.target.checked)} />اعتماد الاقتراحات تلقائيًا للسؤال التالي عند الحفظ</label>
        <button className="btn btn-outline btn-sm" onClick={onRefresh} disabled={busy}><RefreshCw size={14} /></button>
        <button className="btn btn-primary" onClick={confirmAll} disabled={busy || missing > 0}>تأكيد جميع التصنيفات ({approved.length}) والانتقال لضبط الخيارات</button>
      </div>

      {approved.map((d, i) => {
        const primary = primaryOf(d);
        const secondary = secondaryOf(d);
        const lowConf = d.confidence < 0.6 || d.needsReview;
        return (
          <div key={d.id} className="card mb-3" style={{ borderColor: lowConf && !primary ? 'var(--red)' : undefined }}>
            <div className="card-head" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span style={{ width: 26, height: 26, borderRadius: 8, background: 'var(--brand-soft)', color: 'var(--brand-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12 }}>{i + 1}</span>
              <Badge color={d.categoryConfirmed ? 'green' : 'amber'}>{d.categoryConfirmed ? 'التصنيف مؤكد' : 'بانتظار تأكيد التصنيف'}</Badge>
              <Badge color={d.confidence >= 0.8 ? 'green' : d.confidence >= 0.55 ? 'amber' : 'red'}>ثقة {Math.round(d.confidence * 100)}%</Badge>
              {lowConf && <Badge color="red"><AlertTriangle size={12} /> ثقة منخفضة — مراجعة يدوية{d.reviewReason ? `: ${d.reviewReason}` : ''}</Badge>}
              <span className="actions"><span className="text-xs muted">{d.sourceLocation}</span></span>
            </div>
            <div className="card-body">
              <div className="fw-bold mb-1">{d.cleanedText}</div>
              {d.description && <div className="text-sm muted mb-2">{d.description}</div>}
              <div className="text-xs muted mb-2">اقتراح الذكاء الاصطناعي: <b>{d.suggestedCategoryName || '—'}</b>{d.suggestedSubCategoryName ? ` ← ${d.suggestedSubCategoryName}` : ''}{d.suggestedTags.length > 0 ? ` · وسوم: ${d.suggestedTags.join('، ')}` : ''}</div>
              <div className="form-grid">
                <Field label="التصنيف الرئيسي *">
                  <div className="input-group">
                    <CategorySelect value={primary} onChange={v => { setPrimaryMap(m => ({ ...m, [d.id]: v })); if (autoAll && v && !d.categoryConfirmed) onSave(d.id, { primaryCategoryId: v, secondaryCategoryIds: secondary, tags: tagsOf(d).split(/[،,]/).map(t => t.trim()).filter(Boolean) }); }} categories={categories} placeholder="اختر تصنيفًا رئيسيًا..." />
                    {(d.suggestedCategoryId || d.suggestedSubCategoryId) && primary !== (d.suggestedSubCategoryId || d.suggestedCategoryId) && (
                      <button className="btn btn-soft btn-sm" onClick={() => { const s = (d.suggestedSubCategoryId || d.suggestedCategoryId)!; setPrimaryMap(m => ({ ...m, [d.id]: s })); }}>قبول الاقتراح</button>
                    )}
                  </div>
                </Field>
                <Field label="الوسوم"><input className="input input-sm" value={tagsOf(d)} onChange={e => setTagsMap(m => ({ ...m, [d.id]: e.target.value }))} placeholder="افصل بفاصلة" /></Field>
              </div>
              {categories.length > 0 && (
                <div className="field">
                  <label>تصنيفات ثانوية (متعدد)</label>
                  <div className="row-wrap" style={{ maxHeight: 84, overflowY: 'auto' }}>
                    {categories.filter(c => c.id !== primary).map(c => {
                      const on = secondary.includes(c.id);
                      return <button type="button" key={c.id} className={`chip ${on ? 'on' : ''}`} onClick={() => setSecondaryMap(m => ({ ...m, [d.id]: on ? secondary.filter(x => x !== c.id) : [...secondary, c.id] }))}>{on && <Check size={12} />}{c.name}</button>;
                    })}
                  </div>
                </div>
              )}
              <div className="row-wrap" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => onSave(d.id, { primaryCategoryId: primary || null, secondaryCategoryIds: secondary, tags: tagsOf(d).split(/[،,]/).map(t => t.trim()).filter(Boolean) })}><Check size={14} />حفظ التصنيف</button>
                <span className="text-xs muted">التأكيد النهائي يتم بزر «تأكيد جميع التصنيفات» أعلى الصفحة.</span>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

// ───────────────────────── Stage 3 ─────────────────────────
function StageAnswers({ job, busy, onSave, onConfirm, approvedCount }: {
  job: ImportJobDetail; busy: boolean; onSave: (id: string, body: any) => Promise<any>; onConfirm: () => void; approvedCount: number;
}) {
  const approved = job.drafts.filter(d => d.status === 'Approved').sort((a, b) => a.order - b.order);
  const [draftOpts, setDraftOpts] = useState<Record<string, ImportDraftOption[]>>({});
  const optsOf = (d: ImportDraft): ImportDraftOption[] => draftOpts[d.id] ?? d.options.slice().sort((a, b) => a.order - b.order);
  const setOpts = (d: ImportDraft, opts: ImportDraftOption[]) => setDraftOpts(m => ({ ...m, [d.id]: opts.map((o, i) => ({ ...o, order: i })) }));
  const missing = approved.filter(d => questionTypeMeta(d.finalType || d.suggestedType).hasOptions && optsOf(d).filter(o => o.text.trim()).length < 2).length;

  const confirmAll = async () => {
    // Save pending local edits first
    for (const d of approved) {
      if (draftOpts[d.id]) {
        await onSave(d.id, { options: optsOf(d).filter(o => o.text.trim()).map(o => ({ id: o.id, text: o.text, isCorrect: o.isCorrect, score: o.score, order: o.order })) });
      }
    }
    onConfirm();
  };

  return (
    <>
      <Alert kind="info"><Sparkles size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /><b>المرحلة 3 من 4 — تكوين الخيارات.</b> أضف أو عدّل خيارات الإجابة لكل سؤال. للأسئلة الموضوعية حدد الإجابات الصحيحة والدرجات (تُستخدم عند إدراج السؤال في اختبار)، وللاستبيانات لا تُحسب إجابات صحيحة. إذا لم يقترح الذكاء الاصطناعي خيارات كافية، أضفها يدويًا.</Alert>
      <div className="card card-pad mb-3 row-wrap">
        <Badge color="blue">{approvedCount} سؤال</Badge>
        {missing > 0 ? <Badge color="red">{missing} سؤال يحتاج خيارين على الأقل</Badge> : <Badge color="green">جميع الأسئلة جاهزة</Badge>}
        <button className="btn btn-primary" style={{ marginInlineStart: 'auto' }} onClick={confirmAll} disabled={busy || missing > 0}>تأكيد تكوين الإجابات والانتقال للمراجعة النهائية</button>
      </div>
      {approved.map((d, i) => {
        const type = (d.finalType || d.suggestedType) as QuestionType;
        const meta = questionTypeMeta(type);
        const opts = optsOf(d);
        const canOptions = meta.hasOptions;
        return (
          <div key={d.id} className="card mb-3">
            <div className="card-head" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span style={{ width: 26, height: 26, borderRadius: 8, background: 'var(--brand-soft)', color: 'var(--brand-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12 }}>{i + 1}</span>
              <Badge color="teal">{meta.label}</Badge>
              <Badge color={d.optionsConfirmed ? 'green' : 'amber'}>{d.optionsConfirmed ? 'الخيارات مؤكدة' : 'بانتظار التكوين'}</Badge>
              {d.numericAnswer != null && <Badge color="purple">إجابة رقمية: {d.numericAnswer}</Badge>}
              <span className="actions"><span className="text-xs muted">{d.sourceLocation}</span></span>
            </div>
            <div className="card-body">
              <div className="fw-bold mb-2">{d.cleanedText}</div>
              {canOptions ? (
                <>
                  {opts.length === 0 && <Alert kind="warn">لا توجد خيارات مقترحة من المستند — أضف الخيارات يدويًا أدناه.</Alert>}
                  {opts.map((o, oi) => (
                    <div key={o.id || oi} className="option-row" style={{ flexWrap: 'wrap' }}>
                      <span className="text-xs muted num" style={{ width: 16 }}>{oi + 1}</span>
                      <input className="input input-sm" style={{ flex: '2 1 200px' }} placeholder={`نص الخيار ${oi + 1}`} value={o.text}
                        onChange={e => setOpts(d, opts.map((x, xi) => xi === oi ? { ...x, text: e.target.value } : x))} />
                      <label className="checkbox"><input type={['SingleChoice', 'TrueFalse', 'YesNo', 'Dropdown'].includes(type) ? 'radio' : 'checkbox'} name={`imp-correct-${d.id}`} checked={o.isCorrect}
                        onChange={() => setOpts(d, opts.map((x, xi) => ['SingleChoice', 'TrueFalse', 'YesNo', 'Dropdown'].includes(type) ? { ...x, isCorrect: xi === oi } : (xi === oi ? { ...x, isCorrect: !x.isCorrect } : x)))} />صحيحة</label>
                      <input className="input input-sm" style={{ width: 70 }} dir="ltr" type="number" min={0} step={0.5} value={o.score} title="الدرجة"
                        onChange={e => setOpts(d, opts.map((x, xi) => xi === oi ? { ...x, score: Number(e.target.value) || 0 } : x))} />
                      {o.isAiSuggested && <Badge color="purple">مقترح ذكي</Badge>}
                      <div className="row" style={{ marginInlineStart: 'auto' }}>
                        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => { const a = [...opts]; if (oi > 0) { [a[oi - 1], a[oi]] = [a[oi], a[oi - 1]]; setOpts(d, a); } }} disabled={oi === 0}><ArrowUp size={13} /></button>
                        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => { const a = [...opts]; if (oi < a.length - 1) { [a[oi + 1], a[oi]] = [a[oi], a[oi + 1]]; setOpts(d, a); } }} disabled={oi === opts.length - 1}><ArrowDown size={13} /></button>
                        <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => setOpts(d, opts.filter((_, xi) => xi !== oi))}><Trash2 size={13} /></button>
                      </div>
                    </div>
                  ))}
                  <div className="row-wrap mt-1">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpts(d, [...opts, { id: '', text: '', isCorrect: false, score: 1, order: opts.length, isAiSuggested: false }])}><Plus size={14} />إضافة خيار</button>
                    <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={() => onSave(d.id, { options: opts.filter(o => o.text.trim()).map(o => ({ id: o.id || null, text: o.text, isCorrect: o.isCorrect, score: o.score, order: o.order })) })}><Check size={14} />حفظ الخيارات</button>
                  </div>
                </>
              ) : (
                <div className="text-sm muted">هذا النوع ({meta.label}) لا يحتاج خيارات إجابة. {type === 'Numeric' && d.numericAnswer == null && <span className="text-amber">تنبيه: لم تُحدد إجابة رقمية صحيحة — إن أضفته لاحقًا إلى اختبار فسيلزم تحديدها.</span>}</div>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

// ───────────────────────── Stage 4 ─────────────────────────
function StageFinal({ job, categories, busy, onOpen }: { job: ImportJobDetail; categories: CategoryDto[]; busy: boolean; onOpen: () => void }) {
  const approved = job.drafts.filter(d => d.status === 'Approved').sort((a, b) => a.order - b.order);
  const catName = (id?: string | null) => categories.find(c => c.id === id)?.name;
  const warnings: string[] = [];
  for (const d of approved) {
    const type = d.finalType || d.suggestedType;
    if (questionTypeMeta(type).hasOptions && d.options.filter(o => o.text.trim()).length < 2) warnings.push(`السؤال «${d.cleanedText.slice(0, 40)}» يحتاج خيارين على الأقل`);
    if (d.options.some(o => o.isCorrect) && (type === 'SingleChoice' || type === 'TrueFalse' || type === 'YesNo' || type === 'Dropdown') && d.options.filter(o => o.isCorrect).length !== 1) warnings.push(`السؤال «${d.cleanedText.slice(0, 40)}» يجب أن يحتوي إجابة صحيحة واحدة فقط`);
    if (!d.categoryConfirmed) warnings.push(`السؤال «${d.cleanedText.slice(0, 40)}» لم يُؤكد تصنيفه`);
  }
  return (
    <>
      <Alert kind="info"><Sparkles size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /><b>المرحلة 4 من 4 — المراجعة النهائية.</b> راجع الملخص الكامل قبل الاعتماد النهائي. بعد الاعتماد تُنشأ الأسئلة في بنك الأسئلة (مع إمكانية إنشائها كمسودة نموذج) ولن تُنشر أي نماذج تلقائيًا.</Alert>
      {warnings.length > 0 && <Alert kind="error"><b>تحذيرات تحقق:</b><ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Alert>}
      <div className="card card-pad mb-3 row-wrap">
        <Badge color="green">{approved.length} سؤال جاهز للاعتماد</Badge>
        <Badge color="blue">{approved.reduce((s, d) => s + d.options.length, 0)} خيار</Badge>
        <Badge color="purple">{approved.filter(d => d.options.some(o => o.isCorrect)).length} سؤال بإجابات صحيحة</Badge>
        <button className="btn btn-gradient" style={{ marginInlineStart: 'auto' }} onClick={onOpen} disabled={busy || warnings.length > 0}><Rocket size={16} />الاعتماد النهائي والحفظ</button>
      </div>
      {approved.map((d, i) => {
        const type = (d.finalType || d.suggestedType) as QuestionType;
        const meta = questionTypeMeta(type);
        return (
          <div key={d.id} className="card mb-2">
            <div className="card-body" style={{ padding: '13px 15px' }}>
              <div className="row-wrap mb-1">
                <span style={{ width: 24, height: 24, borderRadius: 8, background: 'var(--brand-soft)', color: 'var(--brand-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 11 }}>{i + 1}</span>
                <Badge color="teal">{meta.label}</Badge>
                <Badge color="blue">{catName(d.primaryCategoryId) || 'بدون تصنيف'}</Badge>
                {d.tags.map(t => <Badge key={t}>{t}</Badge>)}
                <Badge color={d.confidence >= 0.8 ? 'green' : 'amber'}>ثقة {Math.round(d.confidence * 100)}%</Badge>
                {d.createdQuestionId && <Badge color="green">أُنشئ</Badge>}
              </div>
              <div className="fw-bold">{d.cleanedText}</div>
              {d.description && <div className="text-sm muted mt-1">{d.description}</div>}
              {meta.hasOptions && d.options.length > 0 && (
                <div className="row-wrap mt-2">
                  {d.options.filter(o => o.text.trim()).map(o => (
                    <span key={o.id} className={`badge ${o.isCorrect ? 'green' : ''}`}>{o.isCorrect && <Check size={11} />}{o.text}{o.isCorrect && o.score ? ` (${o.score})` : ''}</span>
                  ))}
                </div>
              )}
              {d.numericAnswer != null && <div className="text-sm mt-1">الإجابة الرقمية: <b className="num">{d.numericAnswer}</b>{d.numericTolerance ? ` ± ${d.numericTolerance}` : ''}</div>}
            </div>
          </div>
        );
      })}
    </>
  );
}
