import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown, ArrowUp, BookOpenCheck, CheckCircle2, ChevronLeft, ChevronRight, CircleDot, Clock, Copy, Eye, FileText,
  FolderPlus, GripVertical, HelpCircle, ListChecks, Palette, Plus, Rocket, Save, Settings2, Shield, Sparkles,
  Trash2, Users, X, ExternalLink, Link2, SlidersHorizontal, AlertTriangle, BarChart3,
} from 'lucide-react';
import { formsApi, questionsApi, taxonomyApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, ConfirmModal, CopyButton, EmptyState, Field, Modal, PageHeader, SkeletonRows, Switch, Tabs, useToast } from '../components/ui';
import SharePanel from '../components/SharePanel';
import {
  DIFFICULTY_LABEL, FIELD_KEY_LABEL, FORM_STATUS_COLOR, FORM_STATUS_LABEL, FORM_TYPE_LABEL, OPERATOR_LABEL, QUESTION_TYPES, QUESTION_TYPE_LABEL,
  questionTypeMeta, toLocalInput, fromLocalInput, fmtDateTime,
  type CategoryDto, type ConditionOperator, type FormBuilderDto, type FormBuilderSaveRequest, type FormQuestionDto, type FormSectionDto,
  type OptionDto, type QuestionListResult, type QuestionType,
} from '../types';

let seq = 0;
const uid = (): string => {
  seq += 1;
  try { return crypto.randomUUID(); } catch { return `id-${Date.now()}-${seq}-${Math.random().toString(16).slice(2)}`; }
};

const THEMES: { key: string; name: string; primary: string; secondary: string }[] = [
  { key: 'default', name: 'أزرق UniAsk', primary: '#2563eb', secondary: '#1d4ed8' },
  { key: 'navy', name: 'أزرق داكن', primary: '#1f4e66', secondary: '#163b4d' },
  { key: 'copper', name: 'نحاسي', primary: '#f97316', secondary: '#ea580c' },
  { key: 'amber', name: 'عنبري', primary: '#b87314', secondary: '#8f5a0f' },
  { key: 'rose', name: 'وردي ترابي', primary: '#a34d63', secondary: '#823b4e' },
];
const BACKGROUNDS = [{ key: 'waves', name: 'أمواج ناعمة' }, { key: 'gradient', name: 'تدرج لوني' }, { key: 'solid', name: 'لون سادة' }];
const FONTS = ['IBM Plex Sans Arabic', 'Cairo', 'Tajawal', 'Segoe UI'];

function newQuestion(type: QuestionType, formType: 'Quiz' | 'Survey', sectionId: string | null, order: number): FormQuestionDto {
  const quiz = formType === 'Quiz';
  const meta = questionTypeMeta(type);
  const mkOpt = (text = '', isCorrect = false, score = 1): OptionDto => ({ id: uid(), text, description: null, imageUrl: null, order: 0, score: quiz ? score : 0, isCorrect: quiz && isCorrect, isExclusive: false, sentiment: null });
  let options: OptionDto[] = [];
  let matrixRows: FormQuestionDto['matrixRows'] = [];
  if (type === 'TrueFalse') options = [mkOpt('صح', true), mkOpt('خطأ')];
  else if (type === 'YesNo') options = [mkOpt('نعم', true), mkOpt('لا')];
  else if (type === 'Matrix') { options = ['ضعيف جدًا', 'ضعيف', 'متوسط', 'جيد', 'ممتاز'].map(t => mkOpt(t)); matrixRows = [0, 1].map(() => ({ id: uid(), label: '', description: null, order: 0, correctOptionId: null })); }
  else if (type === 'MultiStatement') { options = ['1', '2', '3', '4', '5'].map(t => mkOpt(t)); matrixRows = [0, 1].map(() => ({ id: uid(), label: '', description: null, order: 0, correctOptionId: null })); }
  else if (meta.hasOptions) options = [mkOpt(), mkOpt(), mkOpt(), mkOpt()];
  options = options.map((o, i) => ({ ...o, order: i }));
  return {
    id: uid(), sectionId, questionVersionId: null, bankQuestionId: null, order, isRequired: true,
    scoreOverride: null, partialScoring: null, negativePerWrong: null, timeLimitSeconds: null, shuffleOptions: false, titleOverride: null,
    title: '', description: null, instructions: null, imageUrl: null, attachmentUrl: null, type, difficulty: 'Medium',
    expectedSeconds: null, primaryCategoryId: null, secondaryCategoryIds: [], tags: [],
    options, matrixRows,
    numericAnswer: null, numericTolerance: null, acceptedAnswers: [],
    scaleMin: meta.isScale ? 1 : null, scaleMax: meta.isScale ? 5 : null, scaleMinLabel: meta.isScale ? 'غير راضٍ جدًا' : null, scaleMaxLabel: meta.isScale ? 'راضٍ جدًا' : null,
    randomizeOptions: false, validationJson: null, conditions: [],
  };
}

function newSection(order: number): FormSectionDto {
  return { id: uid(), title: '', description: null, instructions: null, order };
}

function buildSaveRequest(f: FormBuilderDto): FormBuilderSaveRequest {
  return {
    title: f.title, description: f.description, type: f.type,
    coverImageUrl: f.coverImageUrl, logoUrl: f.logoUrl, theme: f.theme, primaryColor: f.primaryColor, secondaryColor: f.secondaryColor,
    backgroundStyle: f.backgroundStyle, fontFamily: f.fontFamily,
    welcomeTitle: f.welcomeTitle, welcomeMessage: f.welcomeMessage, completionTitle: f.completionTitle, completionMessage: f.completionMessage, thankYouMessage: f.thankYouMessage,
    startAt: f.startAt, endAt: f.endAt,
    totalTimeLimitMinutes: f.totalTimeLimitMinutes, perQuestionTimeLimitSeconds: f.perQuestionTimeLimitSeconds,
    showCountdown: f.showCountdown, allowBackwardNavigation: f.allowBackwardNavigation, allowReview: f.allowReview, allowUnanswered: f.allowUnanswered,
    autoSubmitOnTimeout: f.autoSubmitOnTimeout, allowResume: f.allowResume, maxAttempts: f.maxAttempts, allowAnswerEditing: f.allowAnswerEditing,
    randomizeQuestions: f.randomizeQuestions, randomizeOptions: f.randomizeOptions, oneQuestionPerPage: f.oneQuestionPerPage,
    showProgress: f.showProgress, showQuestionNumbers: f.showQuestionNumbers, showResultsImmediately: f.showResultsImmediately,
    showCorrectAnswers: f.showCorrectAnswers, showExplanations: f.showExplanations, allowAnonymous: f.allowAnonymous, allowEditAfterSubmit: f.allowEditAfterSubmit,
    passingPercentage: f.passingPercentage, allowPartialScoring: f.allowPartialScoring, negativePerWrong: f.negativePerWrong,
    sections: f.sections.map((s, i) => ({ ...s, order: i })),
    questions: f.questions.map((q, i) => ({ ...q, order: i })),
    participantFields: f.participantFields.map((p, i) => ({ ...p, order: i })),
    performanceLevels: f.performanceLevels.map((p, i) => ({ ...p, order: i })),
  };
}

export default function FormBuilder() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { hasPerm } = useAuth();
  const canEdit = hasPerm('forms.edit');
  const canPublish = hasPerm('forms.publish');

  const [form, setForm] = useState<FormBuilderDto | null>(null);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('questions');
  const [selId, setSelId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [typePicker, setTypePicker] = useState<{ sectionId: string | null } | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankData, setBankData] = useState<QuestionListResult | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  const [bankBusy, setBankBusy] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(false);
  const [sectionForm, setSectionForm] = useState({ title: '', description: '', instructions: '' });
  const [delQ, setDelQ] = useState<FormQuestionDto | null>(null);
  const [delSection, setDelSection] = useState<FormSectionDto | null>(null);
  const [publishErrors, setPublishErrors] = useState<string[]>([]);
  const [publishedLink, setPublishedLink] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError('');
    try {
      const [b, c] = await Promise.all([formsApi.builder(id), taxonomyApi.categories().catch(() => [] as CategoryDto[])]);
      setForm(b); setCategories(c);
      setSelId(b.questions[0]?.id || null);
      setDirty(false);
    } catch (e: any) { setError(e?.message || 'فشل تحميل النموذج'); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const patch = (p: Partial<FormBuilderDto>) => { setForm(f => f ? { ...f, ...p } : f); setDirty(true); };
  const patchQ = (qid: string, p: Partial<FormQuestionDto>) => {
    setForm(f => f ? { ...f, questions: f.questions.map(q => q.id === qid ? { ...q, ...p } : q) } : f);
    setDirty(true);
  };

  // Warn on leaving with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const save = async (silent = false): Promise<FormBuilderDto | null> => {
    if (!form) return null;
    if (form.title.trim().length < 2) { toast.error('عنوان النموذج مطلوب'); return null; }
    setSaving(true); setError('');
    try {
      const saved = await formsApi.saveBuilder(form.id, buildSaveRequest(form));
      setForm(saved);
      setDirty(false);
      setSelId(prev => (prev && saved.questions.some(q => q.id === prev)) ? prev : (saved.questions[0]?.id || null));
      if (!silent) toast.success('تم حفظ النموذج بنجاح');
      return saved;
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); return null; }
    finally { setSaving(false); }
  };

  const publish = async () => {
    if (!form) return;
    setPublishing(true); setPublishErrors([]);
    try {
      const saved = await save(true);
      if (!saved) return;
      const r = await formsApi.publish(saved.id);
      if (r.success) {
        const fresh = await formsApi.builder(saved.id);
        setForm(fresh); setDirty(false);
        setPublishedLink(`${window.location.origin}/forms/${fresh.publicToken}`);
        toast.success('تم نشر النموذج وتفعيل الرابط العام');
      } else {
        setPublishErrors(r.errors);
      }
    } catch (e: any) { toast.error(e?.message || 'فشل النشر'); }
    finally { setPublishing(false); }
  };

  const openTypePicker = (sectionId: string | null) => setTypePicker({ sectionId });
  const addQuestion = (type: QuestionType) => {
    if (!form || !typePicker) return;
    const q = newQuestion(type, form.type, typePicker.sectionId, form.questions.length);
    patch({ questions: [...form.questions, q] });
    setSelId(q.id!);
    setTypePicker(null);
  };

  const moveQuestion = (qid: string, dir: -1 | 1) => {
    if (!form) return;
    const arr = [...form.questions];
    const i = arr.findIndex(q => q.id === qid);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    patch({ questions: arr });
  };
  const duplicateQuestion = (q: FormQuestionDto) => {
    if (!form) return;
    const copy: FormQuestionDto = {
      ...JSON.parse(JSON.stringify(q)), id: uid(), bankQuestionId: null, questionVersionId: null,
      options: q.options.map(o => ({ ...o, id: uid() })),
      matrixRows: q.matrixRows.map(r => ({ ...r, id: uid(), correctOptionId: null })),
      conditions: [], title: q.title + ' (نسخة)',
    };
    const idx = form.questions.findIndex(x => x.id === q.id);
    const arr = [...form.questions]; arr.splice(idx + 1, 0, copy);
    patch({ questions: arr }); setSelId(copy.id!);
  };
  const removeQuestion = (qid: string) => {
    if (!form) return;
    patch({ questions: form.questions.filter(q => q.id !== qid).map(q => ({ ...q, conditions: q.conditions.filter(c => c.dependsOnFormQuestionId !== qid) })) });
    setDelQ(null);
    setSelId(form.questions.find(q => q.id !== qid)?.id || null);
  };

  const addSection = () => {
    if (!form || !sectionForm.title.trim()) { toast.error('عنوان القسم مطلوب'); return; }
    const s = newSection(form.sections.length);
    s.title = sectionForm.title.trim(); s.description = sectionForm.description || null; s.instructions = sectionForm.instructions || null;
    patch({ sections: [...form.sections, s] });
    setSectionForm({ title: '', description: '', instructions: '' }); setSectionOpen(false);
  };
  const removeSection = (sid: string) => {
    if (!form) return;
    patch({ sections: form.sections.filter(s => s.id !== sid), questions: form.questions.map(q => q.sectionId === sid ? { ...q, sectionId: null } : q) });
    setDelSection(null);
  };
  const moveSection = (sid: string, dir: -1 | 1) => {
    if (!form) return;
    const arr = [...form.sections]; const i = arr.findIndex(s => s.id === sid); const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; patch({ sections: arr });
  };

  // Bank picker
  const loadBank = async (search = bankSearch) => {
    try { setBankData(await questionsApi.list({ search: search || undefined, pageSize: 30 })); }
    catch (e: any) { toast.error(e?.message || 'فشل تحميل بنك الأسئلة'); }
  };
  useEffect(() => { if (bankOpen) loadBank(bankSearch); }, [bankOpen, bankSearch]);

  const addFromBank = (bq: any, sectionId: string | null) => {
    if (!form) return;
    const mapOpt = (o: any): OptionDto => ({ id: uid(), text: o.text, description: o.description, imageUrl: o.imageUrl, order: o.order, score: form.type === 'Quiz' ? o.score : 0, isCorrect: form.type === 'Quiz' && !!o.isCorrect, isExclusive: !!o.isExclusive, sentiment: o.sentiment || null });
    const optIdMap = new Map<string, string>();
    const opts = (bq.options || []).map((o: any) => { const n = mapOpt(o); if (o.id) optIdMap.set(o.id, n.id!); return n; });
    const q: FormQuestionDto = {
      id: uid(), sectionId, questionVersionId: bq.questionVersionId, bankQuestionId: bq.id, order: form.questions.length,
      isRequired: true, scoreOverride: null, partialScoring: null, negativePerWrong: null, timeLimitSeconds: null,
      shuffleOptions: false, titleOverride: null, title: bq.title, description: bq.description, instructions: bq.instructions,
      imageUrl: bq.imageUrl, attachmentUrl: bq.attachmentUrl, type: bq.type, difficulty: bq.difficulty, expectedSeconds: bq.expectedSeconds,
      primaryCategoryId: bq.primaryCategoryId, secondaryCategoryIds: (bq.categories || []).filter((c: any) => !c.isPrimary).map((c: any) => c.categoryId),
      tags: (bq.tags || []).map((t: any) => t.name), options: opts,
      matrixRows: (bq.matrixRows || []).map((r: any) => ({ id: uid(), label: r.label, description: r.description, order: r.order, correctOptionId: r.correctOptionId ? (optIdMap.get(r.correctOptionId) || null) : null })),
      numericAnswer: form.type === 'Quiz' ? bq.numericAnswer : null, numericTolerance: form.type === 'Quiz' ? bq.numericTolerance : null,
      acceptedAnswers: bq.acceptedAnswers || [], scaleMin: bq.scaleMin, scaleMax: bq.scaleMax, scaleMinLabel: bq.scaleMinLabel, scaleMaxLabel: bq.scaleMaxLabel,
      randomizeOptions: bq.randomizeOptions, validationJson: bq.validationJson, conditions: [],
    };
    patch({ questions: [...form.questions, q] });
    setSelId(q.id!); setBankOpen(false);
    toast.success('تمت إضافة السؤال من بنك الأسئلة');
  };

  const roots = useMemo(() => categories.filter(c => !c.parentId), [categories]);
  const childrenOf = (cid: string) => categories.filter(c => c.parentId === cid);

  if (loading) return <><PageHeader title="منشئ النموذج" icon={<Settings2 size={22} />} /><SkeletonRows rows={8} /></>;
  if (error || !form) return <Alert kind="error">{error || 'النموذج غير موجود'}</Alert>;

  const sel = form.questions.find(q => q.id === selId) || null;
  const isQuiz = form.type === 'Quiz';
  const publicLink = `${window.location.origin}/forms/${form.publicToken}`;

  // ───────────── Question editor panel ─────────────
  const updOpt = (q: FormQuestionDto, idx: number, p: Partial<OptionDto>) => {
    const options = q.options.map((o, i) => i === idx ? { ...o, ...p } : o);
    patchQ(q.id!, { options });
  };
  const singleSelect = (t: QuestionType) => ['SingleChoice', 'TrueFalse', 'YesNo', 'Dropdown'].includes(t);
  const toggleCorrect = (q: FormQuestionDto, idx: number) => {
    const single = singleSelect(q.type);
    const options = q.options.map((o, i) => single ? { ...o, isCorrect: i === idx } : (i === idx ? { ...o, isCorrect: !o.isCorrect } : o));
    patchQ(q.id!, { options });
  };
  const moveOpt = (q: FormQuestionDto, i: number, dir: -1 | 1) => {
    const arr = [...q.options]; const j = i + dir; if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    patchQ(q.id!, { options: arr.map((o, idx) => ({ ...o, order: idx })) });
  };
  const removeOpt = (q: FormQuestionDto, i: number) => patchQ(q.id!, { options: q.options.filter((_, idx) => idx !== i).map((o, idx) => ({ ...o, order: idx })) });
  const addOpt = (q: FormQuestionDto) => patchQ(q.id!, { options: [...q.options, { id: uid(), text: '', description: null, imageUrl: null, order: q.options.length, score: isQuiz ? 1 : 0, isCorrect: false, isExclusive: false, sentiment: null }] });

  const changeQType = (q: FormQuestionDto, type: QuestionType) => {
    const meta = questionTypeMeta(type);
    const fresh = newQuestion(type, form.type, q.sectionId || null, q.order);
    patchQ(q.id!, {
      type, options: meta.hasOptions ? fresh.options : [], matrixRows: meta.isMatrix ? fresh.matrixRows : [],
      scaleMin: meta.isScale ? (q.scaleMin ?? 1) : null, scaleMax: meta.isScale ? (q.scaleMax ?? 5) : null,
      scaleMinLabel: meta.isScale ? (q.scaleMinLabel ?? 'غير راضٍ جدًا') : null, scaleMaxLabel: meta.isScale ? (q.scaleMaxLabel ?? 'راضٍ جدًا') : null,
      numericAnswer: (type === 'Numeric' || type === 'LinearScale') ? q.numericAnswer : null,
    });
  };

  const renderQuestionEditor = (q: FormQuestionDto) => {
    const meta = questionTypeMeta(q.type);
    const others = form.questions.filter(x => x.id !== q.id);
    return (
      <div className="card">
        <div className="card-head">
          <CircleDot size={17} /> تحرير السؤال
          <span className="actions">
            <button className="btn btn-outline btn-sm btn-icon" title="تكرار السؤال" onClick={() => duplicateQuestion(q)}><Copy size={14} /></button>
            <button className="btn btn-danger-soft btn-sm btn-icon" title="حذف السؤال" onClick={() => setDelQ(q)}><Trash2 size={14} /></button>
          </span>
        </div>
        <div className="card-body">
          <Field label="عنوان السؤال" required><input className="input" value={q.title} onChange={e => patchQ(q.id!, { title: e.target.value })} placeholder="اكتب نص السؤال..." /></Field>
          <div className="form-grid">
            <Field label="الوصف / السياق"><textarea className="textarea" style={{ minHeight: 58 }} value={q.description || ''} onChange={e => patchQ(q.id!, { description: e.target.value || null })} /></Field>
            <Field label="التعليمات"><textarea className="textarea" style={{ minHeight: 58 }} value={q.instructions || ''} onChange={e => patchQ(q.id!, { instructions: e.target.value || null })} /></Field>
          </div>

          <div className="label mb-1 mt-1">نوع السؤال</div>
          <div className="q-type-grid mb-2">
            {QUESTION_TYPES.map(t => (
              <button type="button" key={t.type} className={`q-type-btn ${q.type === t.type ? 'on' : ''}`} onClick={() => changeQType(q, t.type)}>{t.label}</button>
            ))}
          </div>

          {/* Options */}
          {meta.hasOptions && (
            <div className="card card-pad mb-2" style={{ background: 'var(--surface-2)' }}>
              <div className="row-between mb-2">
                <b className="text-sm">{meta.isMatrix ? (q.type === 'MultiStatement' ? 'خيارات التقييم (تظهر لكل عبارة)' : 'الاختيارات المتاحة لكل بند') : q.type === 'Ranking' ? 'عناصر الترتيب' : 'خيارات الإجابة'}</b>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => addOpt(q)}><Plus size={14} />خيار</button>
              </div>
              {q.options.map((o, i) => (
                <div key={o.id || i} className="option-row" style={{ flexWrap: 'wrap' }}>
                  <span className="handle"><GripVertical size={15} /></span>
                  <span className="text-xs muted num" style={{ width: 16 }}>{i + 1}</span>
                  <input className="input input-sm" style={{ flex: '2 1 150px' }} placeholder={`نص الخيار ${i + 1}`} value={o.text} onChange={e => updOpt(q, i, { text: e.target.value })} />
                  <input className="input input-sm" style={{ flex: '1 1 110px' }} placeholder="وصف (اختياري)" value={o.description || ''} onChange={e => updOpt(q, i, { description: e.target.value || null })} />
                  {isQuiz && q.type !== 'Matrix' && q.type !== 'MultiStatement' && q.type !== 'Ranking' && (
                    <>
                      <label className="checkbox" title="إجابة صحيحة">
                        <input type={q.type === 'MultipleChoice' ? 'checkbox' : 'radio'} name={`q-correct-${q.id}`} checked={o.isCorrect} onChange={() => toggleCorrect(q, i)} />صحيحة
                      </label>
                      {q.type === 'MultipleChoice' && <input className="input input-sm" style={{ width: 68 }} type="number" min={0} step={0.5} value={o.score} onChange={e => updOpt(q, i, { score: Number(e.target.value) || 0 })} title="الدرجة" placeholder="درجة" />}
                    </>
                  )}
                  {(q.type === 'SingleChoice' || q.type === 'MultipleChoice' || q.type === 'Dropdown') && (
                    <select className="select input-sm" style={{ width: 92 }} value={o.sentiment || ''} onChange={e => updOpt(q, i, { sentiment: (e.target.value || null) as any })} title="تصنيف المشاعر للتحليلات">
                      <option value="">محايد</option><option value="Positive">إيجابي</option><option value="Negative">سلبي</option>
                    </select>
                  )}
                  <div className="row" style={{ marginInlineStart: 'auto' }}>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => moveOpt(q, i, -1)} disabled={i === 0} title="أعلى"><ArrowUp size={14} /></button>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => moveOpt(q, i, 1)} disabled={i === q.options.length - 1} title="أسفل"><ArrowDown size={14} /></button>
                    <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => removeOpt(q, i)} title="حذف"><X size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Matrix rows */}
          {meta.isMatrix && (
            <div className="card card-pad mb-2" style={{ background: 'var(--surface-2)' }}>
              <div className="row-between mb-2">
                <b className="text-sm">{q.type === 'MultiStatement' ? 'العبارات' : 'البنود'}</b>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => patchQ(q.id!, { matrixRows: [...q.matrixRows, { id: uid(), label: '', description: null, order: q.matrixRows.length, correctOptionId: null }] })}><Plus size={14} />{q.type === 'MultiStatement' ? 'عبارة' : 'بند'}</button>
              </div>
              {q.matrixRows.map((r, i) => (
                <div key={r.id || i} className="option-row" style={{ flexWrap: 'wrap' }}>
                  <span className="text-xs muted num" style={{ width: 16 }}>{i + 1}</span>
                  <input className="input input-sm" style={{ flex: '2 1 180px' }} placeholder={q.type === 'MultiStatement' ? `نص العبارة ${i + 1}` : `نص البند ${i + 1}`} value={r.label}
                    onChange={e => patchQ(q.id!, { matrixRows: q.matrixRows.map((x, xi) => xi === i ? { ...x, label: e.target.value } : x) })} />
                  {isQuiz && (
                    <select className="select input-sm" style={{ width: 150 }} value={r.correctOptionId || ''}
                      onChange={e => patchQ(q.id!, { matrixRows: q.matrixRows.map((x, xi) => xi === i ? { ...x, correctOptionId: e.target.value || null } : x) })}>
                      <option value="">الإجابة الصحيحة...</option>
                      {q.options.map(o => <option key={o.id || ''} value={o.id || ''}>{o.text || 'خيار'}</option>)}
                    </select>
                  )}
                  <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => patchQ(q.id!, { matrixRows: q.matrixRows.filter((_, xi) => xi !== i) })}><X size={14} /></button>
                </div>
              ))}
            </div>
          )}

          <div className="form-grid">
            {meta.isScale && (
              <>
                <Field label="أقل قيمة"><input className="input" dir="ltr" type="number" value={q.scaleMin ?? 1} onChange={e => patchQ(q.id!, { scaleMin: Number(e.target.value) })} /></Field>
                <Field label="أعلى قيمة"><input className="input" dir="ltr" type="number" value={q.scaleMax ?? 5} onChange={e => patchQ(q.id!, { scaleMax: Number(e.target.value) })} /></Field>
                <Field label="وصف الحد الأدنى"><input className="input" value={q.scaleMinLabel || ''} onChange={e => patchQ(q.id!, { scaleMinLabel: e.target.value || null })} /></Field>
                <Field label="وصف الحد الأعلى"><input className="input" value={q.scaleMaxLabel || ''} onChange={e => patchQ(q.id!, { scaleMaxLabel: e.target.value || null })} /></Field>
              </>
            )}
            {(q.type === 'Numeric' || (q.type === 'LinearScale' && isQuiz)) && (
              <>
                <Field label={q.type === 'Numeric' ? 'الإجابة الرقمية الصحيحة' : 'درجة المقياس الصحيحة'} hint={isQuiz ? 'مطلوبة للتصحيح التلقائي' : 'غير مستخدمة في الاستبيانات'}>
                  <input className="input" dir="ltr" type="number" step="any" disabled={!isQuiz} value={q.numericAnswer ?? ''} onChange={e => patchQ(q.id!, { numericAnswer: e.target.value === '' ? null : Number(e.target.value) })} />
                </Field>
                <Field label="هامش التسامح (±)"><input className="input" dir="ltr" type="number" step="any" min={0} disabled={!isQuiz} value={q.numericTolerance ?? ''} onChange={e => patchQ(q.id!, { numericTolerance: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
              </>
            )}
            {(q.type === 'ShortText' || q.type === 'LongText') && isQuiz && (
              <Field label="إجابات نصية مقبولة (اختياري)" className="span-2" hint="افصل بينها بفاصلة"><input className="input" value={(q.acceptedAnswers || []).join('، ')} onChange={e => patchQ(q.id!, { acceptedAnswers: e.target.value.split(/[،,]/).map(x => x.trim()).filter(Boolean) })} /></Field>
            )}
            <Field label="مستوى الصعوبة">
              <select className="select" value={q.difficulty} onChange={e => patchQ(q.id!, { difficulty: e.target.value as any })}>
                {Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="الوقت المتوقع للإجابة (ثانية)"><input className="input" dir="ltr" type="number" min={0} value={q.expectedSeconds ?? ''} onChange={e => patchQ(q.id!, { expectedSeconds: e.target.value === '' ? null : Number(e.target.value) })} placeholder="60" /></Field>
            <Field label="حد زمني خاص بهذا السؤال (ثانية)" hint="اتركه فارغًا لاستخدام الافتراضي"><input className="input" dir="ltr" type="number" min={0} value={q.timeLimitSeconds ?? ''} onChange={e => patchQ(q.id!, { timeLimitSeconds: e.target.value === '' ? null : Number(e.target.value) })} placeholder="بدون حد" /></Field>
            {isQuiz && (
              <Field label="درجة السؤال (تجاوز الدرجة المحسوبة)" hint="اتركها فارغة لحساب الدرجة من الخيارات"><input className="input" dir="ltr" type="number" min={0} step={0.5} value={q.scoreOverride ?? ''} onChange={e => patchQ(q.id!, { scoreOverride: e.target.value === '' ? null : Number(e.target.value) })} placeholder="تلقائي" /></Field>
            )}
            {isQuiz && (
              <>
                <Field label="درجة جزئية (للاختيار المتعدد)"><Switch checked={!!q.partialScoring} onChange={v => patchQ(q.id!, { partialScoring: v })} label={q.partialScoring ? 'تُمنح درجة لكل خيار صحيح' : 'إجابة كاملة فقط'} /></Field>
                <Field label="خصم لكل إجابة خاطئة"><input className="input" dir="ltr" type="number" min={0} step={0.5} value={q.negativePerWrong ?? ''} onChange={e => patchQ(q.id!, { negativePerWrong: e.target.value === '' ? null : Number(e.target.value) })} placeholder="بدون خصم" /></Field>
              </>
            )}
            <Field label="صورة السؤال (رابط)"><input className="input" dir="ltr" value={q.imageUrl || ''} onChange={e => patchQ(q.id!, { imageUrl: e.target.value || null })} placeholder="https://..." /></Field>
            <Field label="ملف مرجعي (رابط)"><input className="input" dir="ltr" value={q.attachmentUrl || ''} onChange={e => patchQ(q.id!, { attachmentUrl: e.target.value || null })} placeholder="https://..." /></Field>
          </div>

          <div className="divider" />
          <div className="label mb-1">التصنيف والوسوم</div>
          <div className="form-grid">
            <Field label="التصنيف الرئيسي">
              <select className="select" value={q.primaryCategoryId || ''} onChange={e => patchQ(q.id!, { primaryCategoryId: e.target.value || null, secondaryCategoryIds: (q.secondaryCategoryIds || []).filter(x => x !== e.target.value) })}>
                <option value="">— بدون تصنيف —</option>
                {roots.map(r => (
                  <React.Fragment key={r.id}>
                    <option value={r.id}>{r.name}</option>
                    {childrenOf(r.id).map(c => <option key={c.id} value={c.id}>— {c.name}</option>)}
                  </React.Fragment>
                ))}
              </select>
            </Field>
            <Field label="الوسوم" hint="افصل بفاصلة"><input className="input" value={(q.tags || []).join('، ')} onChange={e => patchQ(q.id!, { tags: e.target.value.split(/[،,]/).map(x => x.trim()).filter(Boolean) })} /></Field>
            <div className="field span-2">
              <label>تصنيفات ثانوية</label>
              <div className="row-wrap" style={{ maxHeight: 96, overflowY: 'auto' }}>
                {categories.filter(c => c.id !== q.primaryCategoryId).map(c => {
                  const on = (q.secondaryCategoryIds || []).includes(c.id);
                  return (
                    <button type="button" key={c.id} className={`chip ${on ? 'on' : ''}`} onClick={() => patchQ(q.id!, { secondaryCategoryIds: on ? (q.secondaryCategoryIds || []).filter(x => x !== c.id) : [...(q.secondaryCategoryIds || []), c.id] })}>
                      {on && <CheckCircle2 size={12} />}{c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="label mb-1 mt-1">التحكم والعرض</div>
          <div className="row-wrap" style={{ gap: 18 }}>
            <Switch checked={q.isRequired} onChange={v => patchQ(q.id!, { isRequired: v })} label="إلزامي" />
            <Switch checked={!!q.shuffleOptions} onChange={v => patchQ(q.id!, { shuffleOptions: v })} label="خلط الخيارات" />
            {meta.hasOptions && <Switch checked={!!q.randomizeOptions} onChange={v => patchQ(q.id!, { randomizeOptions: v })} label="ترتيب عشوائي" />}
          </div>

          {/* Conditions */}
          <div className="divider" />
          <div className="row-between mb-1">
            <div><b className="text-sm">الظهور الشرطي (Branching)</b><div className="text-xs muted">أظهر أو أخفِ هذا السؤال بناءً على إجابة سؤال سابق.</div></div>
            <button type="button" className="btn btn-outline btn-sm" disabled={others.length === 0} onClick={() => patchQ(q.id!, { conditions: [...(q.conditions || []), { id: uid(), dependsOnFormQuestionId: others[0].id!, operator: 'Equals', value: '', hideWhenMatched: false }] })}><Plus size={14} />شرط</button>
          </div>
          {others.length === 0 && <div className="text-xs muted">أضف سؤالًا آخر أولًا لتمكين الشروط.</div>}
          {(q.conditions || []).map((c, ci) => {
            const dep = form.questions.find(x => x.id === c.dependsOnFormQuestionId);
            const ops: ConditionOperator[] = ['Equals', 'NotEquals', 'Contains', 'GreaterThan', 'LessThan', 'IsAnswered', 'IsNotAnswered'];
            const needsValue = !['IsAnswered', 'IsNotAnswered'].includes(c.operator);
            const upd = (p: Partial<typeof c>) => patchQ(q.id!, { conditions: q.conditions.map((x, xi) => xi === ci ? { ...x, ...p } : x) });
            return (
              <div key={c.id || ci} className="option-row" style={{ flexWrap: 'wrap' }}>
                <select className="select input-sm" style={{ flex: '1 1 150px' }} value={c.dependsOnFormQuestionId} onChange={e => upd({ dependsOnFormQuestionId: e.target.value })}>
                  {others.map(o => <option key={o.id} value={o.id!}>{o.title || QUESTION_TYPE_LABEL[o.type]}</option>)}
                </select>
                <select className="select input-sm" style={{ width: 130 }} value={c.operator} onChange={e => upd({ operator: e.target.value as ConditionOperator })}>
                  {ops.map(o => <option key={o} value={o}>{OPERATOR_LABEL[o]}</option>)}
                </select>
                {needsValue && (
                  dep && dep.options.length > 0 ? (
                    <select className="select input-sm" style={{ flex: '1 1 130px' }} value={c.value || ''} onChange={e => upd({ value: e.target.value })}>
                      <option value="">اختر القيمة...</option>
                      {dep.options.map(o => <option key={o.id || o.text} value={o.id || o.text}>{o.text}</option>)}
                    </select>
                  ) : <input className="input input-sm" style={{ flex: '1 1 120px' }} placeholder="القيمة" value={c.value || ''} onChange={e => upd({ value: e.target.value })} />
                )}
                <label className="checkbox text-xs"><input type="checkbox" checked={c.hideWhenMatched} onChange={e => upd({ hideWhenMatched: e.target.checked })} />إخفاء عند التحقق</label>
                <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => patchQ(q.id!, { conditions: q.conditions.filter((_, xi) => xi !== ci) })}><X size={14} /></button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // ───────────── Question list (grouped by sections) ─────────────
  const renderList = () => {
    const ungrouped = form.questions.filter(q => !q.sectionId || !form.sections.some(s => s.id === q.sectionId));
    const item = (q: FormQuestionDto, num: number) => (
      <div key={q.id} className={`builder-q ${selId === q.id ? 'on' : ''}`} onClick={() => setSelId(q.id!)}>
        <span className="qnum">{num}</span>
        <div className="grow">
          <div className="qtitle">{q.title || 'سؤال بدون عنوان'}</div>
          <div className="text-xs muted">{QUESTION_TYPE_LABEL[q.type]}{q.isRequired ? ' · إلزامي' : ''}{q.conditions.length ? ' · شرطي' : ''}</div>
        </div>
        <div className="row" style={{ gap: 0 }} onClick={e => e.stopPropagation()}>
          <button className="btn btn-ghost btn-sm btn-icon" title="أعلى" onClick={() => moveQuestion(q.id!, -1)}><ArrowUp size={13} /></button>
          <button className="btn btn-ghost btn-sm btn-icon" title="أسفل" onClick={() => moveQuestion(q.id!, 1)}><ArrowDown size={13} /></button>
        </div>
      </div>
    );
    let num = 0;
    return (
      <div className="card card-pad builder-list">
        <div className="row-between mb-2">
          <b>أسئلة النموذج <span className="muted num">({form.questions.length})</span></b>
          {canEdit && <button className="btn btn-outline btn-sm" onClick={() => setSectionOpen(true)}><FolderPlus size={14} />قسم</button>}
        </div>
        {form.sections.map((s, si) => {
          const qs = form.questions.filter(q => q.sectionId === s.id);
          return (
            <div key={s.id} style={{ marginBottom: 10 }}>
              <div className="row" style={{ padding: '6px 4px', background: 'var(--brand-soft)', borderRadius: 10, marginBottom: 6 }}>
                <span className="badge blue">قسم {si + 1}</span>
                <b className="text-sm grow clip">{s.title || 'قسم بدون عنوان'}</b>
                <button className="btn btn-ghost btn-sm btn-icon" title="أعلى" onClick={() => moveSection(s.id!, -1)}><ArrowUp size={13} /></button>
                <button className="btn btn-ghost btn-sm btn-icon" title="أسفل" onClick={() => moveSection(s.id!, 1)}><ArrowDown size={13} /></button>
                <button className="btn btn-danger-soft btn-sm btn-icon" title="حذف القسم" onClick={() => setDelSection(s)}><Trash2 size={13} /></button>
              </div>
              {s.description && <div className="text-xs muted" style={{ margin: '0 4px 6px' }}>{s.description}</div>}
              {qs.map(q => item(q, ++num))}
              {qs.length === 0 && <div className="text-xs muted" style={{ padding: '4px 6px 8px' }}>لا توجد أسئلة في هذا القسم.</div>}
              {canEdit && <button className="btn btn-ghost btn-sm w-100" style={{ border: '1px dashed var(--line)' }} onClick={() => openTypePicker(s.id!)}><Plus size={14} />إضافة سؤال للقسم</button>}
            </div>
          );
        })}
        {ungrouped.length > 0 && (
          <div>
            {form.sections.length > 0 && <div className="msn-label">أسئلة غير مصنفة</div>}
            {ungrouped.map(q => item(q, ++num))}
          </div>
        )}
        {form.questions.length === 0 && (
          <div className="text-sm muted" style={{ padding: '8px 4px 12px' }}>لم تضف أي أسئلة بعد. ابدأ بإضافة سؤال جديد أو من بنك الأسئلة.</div>
        )}
        {canEdit && (
          <div className="col mt-2">
            <button className="btn btn-primary w-100" onClick={() => openTypePicker(null)}><Plus size={16} />إضافة سؤال جديد</button>
            <button className="btn btn-outline w-100" onClick={() => setBankOpen(true)}><BookOpenCheck size={16} />إضافة من بنك الأسئلة</button>
          </div>
        )}
      </div>
    );
  };

  // ───────────── Static preview ─────────────
  const PreviewBody = () => {
    const [idx, setIdx] = useState(0);
    const [ans, setAns] = useState<Record<string, any>>({});
    const qs = form.questions;
    const q = qs[idx];
    const go = (d: number) => setIdx(i => Math.max(0, Math.min(qs.length - 1, i + d)));
    if (qs.length === 0) return <EmptyState title="لا توجد أسئلة للمعاينة" text="أضف أسئلة إلى النموذج أولاً." />;
    if (!q) return null;
    const meta = questionTypeMeta(q.type);
    const a = ans[q.id!] || {};
    const set = (p: any) => setAns(s => ({ ...s, [q.id!]: { ...a, ...p } }));
    const inpStyle = { ...({} as any) };
    return (
      <div>
        <div className="row-between mb-2">
          <Badge color="blue">معاينة تفاعلية — لا تُحفظ الإجابات</Badge>
          <span className="text-sm muted num">{idx + 1} / {qs.length}</span>
        </div>
        {form.showProgress && <div className="progress mb-3"><span style={{ width: `${((idx + 1) / qs.length) * 100}%` }} /></div>}
        <div className="question-card">
          {form.showQuestionNumbers && <div className="q-number">السؤال {idx + 1}{q.isRequired ? ' *' : ''}</div>}
          <div className="q-title">{q.title || 'سؤال بدون عنوان'}</div>
          {q.description && <div className="q-desc">{q.description}</div>}
          {q.imageUrl && <img src={q.imageUrl} alt="" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 10 }} />}
          {q.options.length > 0 && q.type !== 'Dropdown' && q.type !== 'Matrix' && q.type !== 'MultiStatement' && q.type !== 'Ranking' && (
            <div className="choice-list">
              {q.options.map(o => {
                const single = singleSelect(q.type);
                const on = single ? a.single === o.id : (a.multi || []).includes(o.id);
                return (
                  <button type="button" key={o.id || o.text} className={`choice ${q.type === 'MultipleChoice' ? 'multi' : ''} ${on ? 'on' : ''}`}
                    onClick={() => single ? set({ single: o.id }) : set({ multi: on ? (a.multi || []).filter((x: string) => x !== o.id) : [...(a.multi || []), o.id] })}>
                    <span className="marker">{on && <CheckCircle2 />}</span><span>{o.text}{o.description && <div className="text-xs muted">{o.description}</div>}</span>
                  </button>
                );
              })}
            </div>
          )}
          {q.type === 'Dropdown' && (
            <select className="select mt-2" value={a.single || ''} onChange={e => set({ single: e.target.value })}>
              <option value="">اختر...</option>{q.options.map(o => <option key={o.id || o.text} value={o.id || ''}>{o.text}</option>)}
            </select>
          )}
          {meta.isScale && (
            <>
              <div className="scale-row">
                {Array.from({ length: Math.max(2, (q.scaleMax ?? 5) - (q.scaleMin ?? 1) + 1) }).map((_, i) => {
                  const v = (q.scaleMin ?? 1) + i;
                  return <button type="button" key={v} className={`scale-btn ${a.num === v ? 'on' : ''}`} onClick={() => set({ num: v })}>{v}</button>;
                })}
              </div>
              <div className="scale-labels"><span>{q.scaleMinLabel || ''}</span><span>{q.scaleMaxLabel || ''}</span></div>
            </>
          )}
          {(q.type === 'ShortText' || q.type === 'Date' || q.type === 'Time') && <input className="input mt-2" placeholder="إجابتك..." />}
          {q.type === 'LongText' && <textarea className="textarea mt-2" placeholder="إجابتك..." />}
          {q.type === 'Numeric' && <input className="input mt-2" type="number" dir="ltr" placeholder="0" />}
          {q.type === 'FileUpload' && <div className="dropzone mt-2"><p>اسحب ملفًا هنا أو اضغط للرفع</p></div>}
          {q.type === 'Ranking' && <div className="rank-list">{q.options.map((o, i) => <div key={o.id || i} className="rank-item"><span className="rank-n">{i + 1}</span>{o.text || `عنصر ${i + 1}`}</div>)}</div>}
          {(q.type === 'Matrix' || q.type === 'MultiStatement') && (
            <div className="table-wrap mt-2"><table className="table"><thead><tr><th></th>{q.options.map(o => <th key={o.id || o.text} className="text-center">{o.text}</th>)}</tr></thead>
              <tbody>{q.matrixRows.map(r => <tr key={r.id || r.label}><td>{r.label || '—'}</td>{q.options.map(o => <td key={o.id || o.text} className="text-center"><input type="radio" name={`pv-${q.id}-${r.id}`} /></td>)}</tr>)}</tbody></table></div>
          )}
        </div>
        <div className="public-nav">
          <button className="btn btn-outline" disabled={idx === 0 || !form.allowBackwardNavigation} onClick={() => go(-1)}><ChevronRight size={16} />السابق</button>
          {idx < qs.length - 1
            ? <button className="btn btn-primary" onClick={() => go(1)}>التالي<ChevronLeft size={16} /></button>
            : <button className="btn btn-success" onClick={() => { setIdx(0); setAns({}); toast.info('هذه معاينة فقط — لم تُرسل أي إجابات'); }}>إعادة المعاينة</button>}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        title={form.title || 'نموذج بدون عنوان'}
        icon={<Settings2 size={22} />}
        breadcrumb={<button className="link-btn" onClick={() => navigate('/forms')}>النماذج</button>}
        sub={`${FORM_TYPE_LABEL[form.type]} · ${FORM_STATUS_LABEL[form.status]} · ${form.questions.length} سؤال${dirty ? ' · توجد تغييرات غير محفوظة' : ''}`}
        actions={<>
          <Badge color={FORM_STATUS_COLOR[form.status]}>{FORM_STATUS_LABEL[form.status]}</Badge>
          {form.status === 'Published' && (
            <>
              <button className="btn btn-outline btn-sm" onClick={() => window.open(publicLink, '_blank')}><ExternalLink size={15} />فتح الرابط العام</button>
              <CopyButton text={publicLink} label="نسخ الرابط" />
              <button className="btn btn-outline btn-sm btn-icon" title="تحليلات النموذج" onClick={() => navigate(`/analytics?formId=${form.id}`)}><BarChart3 size={15} /></button>
            </>
          )}
          <button className="btn btn-outline" onClick={() => setPreviewOpen(true)}><Eye size={16} />معاينة</button>
          {canEdit && <button className="btn btn-outline-brand" onClick={() => save()} disabled={saving}>{saving ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> : <Save size={16} />}حفظ</button>}
          {canPublish && <button className="btn btn-gradient" onClick={publish} disabled={publishing}>{publishing ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> : <Rocket size={16} />}{form.status === 'Draft' ? 'نشر النموذج' : 'حفظ ونشر التغييرات'}</button>}
        </>}
      />

      {publishErrors.length > 0 && (
        <Alert kind="error">
          <b>تعذر نشر النموذج — صحح الملاحظات التالية:</b>
          <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>{publishErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </Alert>
      )}
      {form.status !== 'Draft' && form.status !== 'Published' && <Alert kind="warn">حالة النموذج: {FORM_STATUS_LABEL[form.status]} — التعديلات تُحفظ على المسودة التالية دون تغيير النسخة المنشورة.</Alert>}

      <Tabs active={tab} onChange={setTab} tabs={[
        { key: 'questions', label: 'الأسئلة والأقسام', icon: <ListChecks size={15} /> },
        { key: 'general', label: 'الإعدادات العامة والهوية', icon: <Palette size={15} /> },
        { key: 'timing', label: 'الوقت والتنقل', icon: <Clock size={15} /> },
        { key: 'behavior', label: 'السلوك والعرض', icon: <SlidersHorizontal size={15} /> },
        { key: 'participants', label: 'بيانات المشاركين', icon: <Users size={15} /> },
        { key: 'share', label: 'المشاركة والإحصائيات', icon: <Link2 size={15} /> },
      ]} />

      {tab === 'questions' && (
        <div className="builder-grid">
          {renderList()}
          <div>
            {sel ? renderQuestionEditor(sel) : (
              <div className="card"><EmptyState icon={<HelpCircle size={26} />} title="اختر سؤالًا لتحريره"
                text="أضف سؤالًا جديدًا من الأنواع الـ 16 المتاحة أو اختر سؤالًا موجودًا من القائمة لتحرير خياراته وتصنيفه وشروطه." /></div>
            )}
          </div>
        </div>
      )}

      {tab === 'general' && (
        <div className="grid-2">
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>المعلومات الأساسية</h3>
            <Field label="عنوان النموذج" required><input className="input" value={form.title} onChange={e => patch({ title: e.target.value })} /></Field>
            <Field label="الوصف"><textarea className="textarea" value={form.description || ''} onChange={e => patch({ description: e.target.value })} /></Field>
            <div className="form-grid">
              <Field label="صورة الغلاف (رابط)"><input className="input" dir="ltr" value={form.coverImageUrl || ''} onChange={e => patch({ coverImageUrl: e.target.value || null })} placeholder="https://..." /></Field>
              <Field label="شعار النموذج (رابط)"><input className="input" dir="ltr" value={form.logoUrl || ''} onChange={e => patch({ logoUrl: e.target.value || null })} placeholder="https://..." /></Field>
            </div>
            <div className="divider" />
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>شاشات المشارك</h3>
            <div className="form-grid">
              <Field label="عنوان شاشة الترحيب"><input className="input" value={form.welcomeTitle || ''} onChange={e => patch({ welcomeTitle: e.target.value || null })} /></Field>
              <Field label="رسالة الترحيب"><input className="input" value={form.welcomeMessage || ''} onChange={e => patch({ welcomeMessage: e.target.value || null })} /></Field>
              <Field label="عنوان شاشة الإكمال"><input className="input" value={form.completionTitle || ''} onChange={e => patch({ completionTitle: e.target.value || null })} /></Field>
              <Field label="رسالة الإكمال"><input className="input" value={form.completionMessage || ''} onChange={e => patch({ completionMessage: e.target.value || null })} /></Field>
              <Field label="رسالة الشكر" className="span-2"><input className="input" value={form.thankYouMessage || ''} onChange={e => patch({ thankYouMessage: e.target.value || null })} /></Field>
            </div>
          </div>
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>الهوية البصرية</h3>
            <div className="label mb-1">السمة</div>
            <div className="row-wrap mb-3">
              {THEMES.map(t => (
                <button type="button" key={t.key} className={`chip ${form.theme === t.key ? 'on' : ''}`} style={{ padding: '7px 12px' }}
                  onClick={() => patch({ theme: t.key, primaryColor: t.primary, secondaryColor: t.secondary })}>
                  <span className="dot" style={{ background: t.primary }} />{t.name}
                </button>
              ))}
            </div>
            <div className="form-grid">
              <Field label="اللون الأساسي"><div className="row"><input type="color" className="color-input" value={form.primaryColor} onChange={e => patch({ primaryColor: e.target.value })} /><input className="input" dir="ltr" value={form.primaryColor} onChange={e => patch({ primaryColor: e.target.value })} /></div></Field>
              <Field label="اللون الثانوي"><div className="row"><input type="color" className="color-input" value={form.secondaryColor} onChange={e => patch({ secondaryColor: e.target.value })} /><input className="input" dir="ltr" value={form.secondaryColor} onChange={e => patch({ secondaryColor: e.target.value })} /></div></Field>
              <Field label="نمط الخلفية">
                <select className="select" value={form.backgroundStyle} onChange={e => patch({ backgroundStyle: e.target.value })}>
                  {BACKGROUNDS.map(b => <option key={b.key} value={b.key}>{b.name}</option>)}
                </select>
              </Field>
              <Field label="الخط">
                <select className="select" value={form.fontFamily} onChange={e => patch({ fontFamily: e.target.value })}>
                  {FONTS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </Field>
            </div>
            <div className="divider" />
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>موعد البدء والإغلاق التلقائي</h3>
            <div className="form-grid">
              <Field label="تاريخ ووقت البدء" hint="اتركه فارغًا للبدء فور النشر"><input className="input" type="datetime-local" value={toLocalInput(form.startAt)} onChange={e => patch({ startAt: fromLocalInput(e.target.value) })} /></Field>
              <Field label="تاريخ ووقت الإغلاق التلقائي" hint="عند وصول هذا الموعد يتوقف استقبال الإجابات وتظهر للمشارك رسالة أن المدة انتهت"><input className="input" type="datetime-local" value={toLocalInput(form.endAt)} onChange={e => patch({ endAt: fromLocalInput(e.target.value) })} /></Field>
            </div>
            {form.endAt && (
              <Alert kind={form.status === 'Published' ? 'warn' : 'info'}>
                <b>موعد الإغلاق:</b> {fmtDateTime(form.endAt)} — {form.status === 'Published'
                  ? <>لتطبيق الموعد (أو أي تغيير عليه) على الرابط المنشور اضغط <b>«حفظ ونشر التغييرات»</b>. بعد الموعد يرى من يفتح الرابط رسالة أن المدة انتهت، وتبقى لوحة الإحصائيات والردود كما هي.</>
                  : <>يُطبَّق عند نشر النموذج.</>}
              </Alert>
            )}
            {form.startAt && new Date(form.startAt) > new Date() && <Alert kind="info">عند النشر قبل تاريخ البدء ستتحول حالة النموذج إلى «مجدول» تلقائيًا.</Alert>}
          </div>
        </div>
      )}

      {tab === 'timing' && (
        <div className="grid-2">
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}><Clock size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />إعدادات الوقت</h3>
            <div className="form-grid">
              <Field label="الحد الزمني الكلي للنموذج (دقيقة)" hint="0 أو فارغ = بدون حد. يُفرض على الخادم."><input className="input" dir="ltr" type="number" min={0} value={form.totalTimeLimitMinutes ?? ''} onChange={e => patch({ totalTimeLimitMinutes: e.target.value === '' ? null : Number(e.target.value) })} placeholder="بدون حد" /></Field>
              <Field label="الحد الافتراضي لكل سؤال (ثانية)" hint="يمكن تجاوزه لكل سؤال على حدة"><input className="input" dir="ltr" type="number" min={0} value={form.perQuestionTimeLimitSeconds ?? ''} onChange={e => patch({ perQuestionTimeLimitSeconds: e.target.value === '' ? null : Number(e.target.value) })} placeholder="بدون حد" /></Field>
              <Field label="عرض العدّاد التنازلي للمشارك"><Switch checked={form.showCountdown} onChange={v => patch({ showCountdown: v })} label={form.showCountdown ? 'ظاهر' : 'مخفي'} /></Field>
              <Field label="الإرسال التلقائي عند انتهاء الوقت"><Switch checked={form.autoSubmitOnTimeout} onChange={v => patch({ autoSubmitOnTimeout: v })} label={form.autoSubmitOnTimeout ? 'نعم' : 'لا'} /></Field>
              <Field label="السماح بالرجوع للسؤال السابق"><Switch checked={form.allowBackwardNavigation} onChange={v => patch({ allowBackwardNavigation: v })} label={form.allowBackwardNavigation ? 'مسموح' : 'غير مسموح'} /></Field>
              <Field label="مراجعة الإجابات قبل الإرسال"><Switch checked={form.allowReview} onChange={v => patch({ allowReview: v })} label={form.allowReview ? 'مسموح' : 'غير مسموح'} /></Field>
              <Field label="السماح بأسئلة غير مجابة"><Switch checked={form.allowUnanswered} onChange={v => patch({ allowUnanswered: v })} label={form.allowUnanswered ? 'مسموح (مع تجاهل الإلزامي)' : 'إلزامي للأسئلة الإلزامية'} /></Field>
              <Field label="استئناف الجلسة بعد الانقطاع"><Switch checked={form.allowResume} onChange={v => patch({ allowResume: v })} label={form.allowResume ? 'مسموح (بنفس المتصفح)' : 'غير مسموح'} /></Field>
              <Field label="تعديل الإجابة بعد حفظها"><Switch checked={form.allowAnswerEditing} onChange={v => patch({ allowAnswerEditing: v })} label={form.allowAnswerEditing ? 'مسموح (مع حفظ الإصدارات)' : 'غير مسموح'} /></Field>
              <Field label="السماح بتعديل الإرسال بعد التسليم"><Switch checked={form.allowEditAfterSubmit} onChange={v => patch({ allowEditAfterSubmit: v })} label={form.allowEditAfterSubmit ? 'مسموح' : 'غير مسموح'} /></Field>
              <Field label="الحد الأقصى للمحاولات" hint="فارغ = محاولة واحدة (أو غير محدود إذا فُعّل تعدد المحاولات)"><input className="input" dir="ltr" type="number" min={1} value={form.maxAttempts ?? ''} onChange={e => patch({ maxAttempts: e.target.value === '' ? null : Number(e.target.value) })} placeholder="تلقائي" /></Field>
            </div>
            <Alert kind="info">الحدود الزمنية تُنفَّذ على الخادم: الجلسة لها وقت انتهاء محسوب، وعامل الخلفية يرصد الجلسات المنتهية ويُغلقها تلقائيًا.</Alert>
          </div>
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}><Sparkles size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />العرض والترتيب</h3>
            <div className="col" style={{ gap: 12 }}>
              <Switch checked={form.oneQuestionPerPage} onChange={v => patch({ oneQuestionPerPage: v })} label={form.oneQuestionPerPage ? 'عرض سؤال واحد في كل صفحة' : 'عرض جميع الأسئلة في صفحة واحدة'} />
              <Switch checked={form.randomizeQuestions} onChange={v => patch({ randomizeQuestions: v })} label="خلط ترتيب الأسئلة لكل مشارك" />
              <Switch checked={form.randomizeOptions} onChange={v => patch({ randomizeOptions: v })} label="خلط ترتيب الخيارات افتراضيًا" />
              <Switch checked={form.showProgress} onChange={v => patch({ showProgress: v })} label="عرض شريط نسبة التقدم" />
              <Switch checked={form.showQuestionNumbers} onChange={v => patch({ showQuestionNumbers: v })} label="عرض أرقام الأسئلة" />
            </div>
            <div className="divider" />
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>إظهار النتائج</h3>
            <div className="col" style={{ gap: 12 }}>
              <Switch checked={form.showResultsImmediately} onChange={v => patch({ showResultsImmediately: v })} label="إظهار النتيجة للمشارك فور الإرسال" />
              {isQuiz && <Switch checked={form.showCorrectAnswers} onChange={v => patch({ showCorrectAnswers: v })} label="عرض الإجابات الصحيحة بعد التسليم" />}
              {isQuiz && <Switch checked={form.showExplanations} onChange={v => patch({ showExplanations: v })} label="عرض شرح/تفسير الإجابات" />}
            </div>
            <div className="divider" />
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}><Shield size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />الخصوصية والمشاركة</h3>
            <Switch checked={form.allowAnonymous} onChange={v => patch({ allowAnonymous: v })} label={form.allowAnonymous ? 'المشاركة المجهولة مسموحة (مع تسجيل كامل للأحداث)' : 'المشاركة المجهولة غير مسموحة'} />
            {isQuiz && !form.allowAnonymous && <div className="text-xs muted mt-2">في الاختبارات تكون حقول المشارك (الاسم، الهاتف، القسم) إلزامية افتراضيًا — يمكنك تغييرها من تبويب «بيانات المشاركين».</div>}
          </div>
        </div>
      )}

      {tab === 'behavior' && (
        <div className="grid-2">
          {isQuiz ? (
            <>
              <div className="card card-pad">
                <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>قواعد التصحيح</h3>
                <div className="form-grid">
                  <Field label="نسبة النجاح (%)"><input className="input" dir="ltr" type="number" min={0} max={100} value={form.passingPercentage ?? ''} onChange={e => patch({ passingPercentage: e.target.value === '' ? null : Number(e.target.value) })} placeholder="50" /></Field>
                  <Field label="خصم عام لكل إجابة خاطئة"><input className="input" dir="ltr" type="number" min={0} step={0.5} value={form.negativePerWrong} onChange={e => patch({ negativePerWrong: Number(e.target.value) || 0 })} /></Field>
                  <Field label="التصحيح الجزئي للاختيار المتعدد" className="span-2"><Switch checked={form.allowPartialScoring} onChange={v => patch({ allowPartialScoring: v })} label={form.allowPartialScoring ? 'مفعّل' : 'معطّل'} /></Field>
                </div>
                <Alert kind="info">أسئلة الاختيار الواحد تحتاج خيارًا صحيحًا واحدًا، والاختيار المتعدد يحتاج خيارًا صحيحًا على الأقل، والأسئلة الرقمية تحتاج إجابة صحيحة — يُتحقق من ذلك عند الحفظ والنشر.</Alert>
              </div>
              <div className="card card-pad">
                <div className="row-between mb-2">
                  <h3 style={{ fontSize: '0.95rem' }}>مستويات الأداء</h3>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => patch({ performanceLevels: [...form.performanceLevels, { name: 'مستوى جديد', minPercentage: 0, maxPercentage: 50, color: '#2563eb', order: form.performanceLevels.length }] })}><Plus size={14} />مستوى</button>
                </div>
                {form.performanceLevels.map((l, i) => (
                  <div key={i} className="option-row" style={{ flexWrap: 'wrap' }}>
                    <input type="color" className="color-input" style={{ width: 36, height: 34 }} value={l.color} onChange={e => patch({ performanceLevels: form.performanceLevels.map((x, xi) => xi === i ? { ...x, color: e.target.value } : x) })} />
                    <input className="input input-sm" style={{ flex: '1 1 110px' }} value={l.name} onChange={e => patch({ performanceLevels: form.performanceLevels.map((x, xi) => xi === i ? { ...x, name: e.target.value } : x) })} />
                    <input className="input input-sm" style={{ width: 66 }} dir="ltr" type="number" min={0} max={100} value={l.minPercentage} onChange={e => patch({ performanceLevels: form.performanceLevels.map((x, xi) => xi === i ? { ...x, minPercentage: Number(e.target.value) } : x) })} title="من %" />
                    <span className="muted">—</span>
                    <input className="input input-sm" style={{ width: 66 }} dir="ltr" type="number" min={0} max={100} value={l.maxPercentage} onChange={e => patch({ performanceLevels: form.performanceLevels.map((x, xi) => xi === i ? { ...x, maxPercentage: Number(e.target.value) } : x) })} title="إلى %" />
                    <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => patch({ performanceLevels: form.performanceLevels.filter((_, xi) => xi !== i) })}><X size={14} /></button>
                  </div>
                ))}
                {form.performanceLevels.length === 0 && <div className="text-sm muted">لا توجد مستويات — ستظهر النسبة المئوية فقط.</div>}
              </div>
            </>
          ) : (
            <div className="card card-pad span-2">
              <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>قواعد الاستبيان</h3>
              <Alert kind="info">الاستبيانات لا تحتوي إجابات صحيحة أو درجات أو درجة نجاح. تُستخدم جميع الإجابات للتحليل التنظيمي حسب الإدارات والتصنيفات، ويمكن تصنيف الخيارات (إيجابي/سلبي) لحساب مؤشرات الرضا والمشكلات.</Alert>
              <p className="text-sm muted">لضبط التصنيف العاطفي للخيارات (إيجابي / سلبي / محايد) استخدم محرر الخيارات في تبويب «الأسئلة والأقسام».</p>
            </div>
          )}
        </div>
      )}

      {tab === 'participants' && (
        <div className="card">
          <div className="card-head"><Users size={17} /> حقول بيانات المشارك
            <span className="actions"><button className="btn btn-outline btn-sm" onClick={() => patch({ participantFields: [...form.participantFields, { id: uid(), fieldKey: 'custom_' + uid().slice(0, 8), label: '', mode: 'Optional', isCustom: true, order: form.participantFields.length }] })}><Plus size={14} />حقل مخصص</button></span>
          </div>
          <div className="card-body">
            {isQuiz && !form.allowAnonymous && <Alert kind="info">الاختبار يتطلب حقول: الاسم الكامل، رقم الهاتف، الإدارة/القسم (إلزامية). يمكنك إعادة تفعيلها من هنا أو السماح بالمشاركة المجهولة من تبويب «الوقت والتنقل».</Alert>}
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>الحقل</th><th>التسمية الظاهرة</th><th>الإلزام</th><th></th></tr></thead>
                <tbody>
                  {form.participantFields.map((f, i) => (
                    <tr key={f.id || i}>
                      <td><Badge color={f.isCustom ? 'purple' : 'blue'}>{f.isCustom ? 'حقل مخصص' : (FIELD_KEY_LABEL[f.fieldKey] || f.fieldKey)}</Badge>{f.isCustom && <div className="mono text-xs muted mt-1">{f.fieldKey}</div>}</td>
                      <td><input className="input input-sm" value={f.label} placeholder="التسمية الظاهرة للمشارك" onChange={e => patch({ participantFields: form.participantFields.map((x, xi) => xi === i ? { ...x, label: e.target.value } : x) })} /></td>
                      <td>
                        <select className="select input-sm" style={{ width: 130 }} value={f.mode} onChange={e => patch({ participantFields: form.participantFields.map((x, xi) => xi === i ? { ...x, mode: e.target.value as any } : x) })}>
                          <option value="Required">إلزامي</option><option value="Optional">اختياري</option><option value="Disabled">معطّل</option>
                        </select>
                      </td>
                      <td>{f.isCustom && <button className="btn btn-danger-soft btn-sm btn-icon" onClick={() => patch({ participantFields: form.participantFields.filter((_, xi) => xi !== i) })}><Trash2 size={14} /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="text-xs muted mt-2">تُحفظ بيانات المشارك بمعزل عن أجوبته التاريخية، والجلسات المجهولة تحصل على معرّف مجهول فريد (ANON-…) مع سجل أحداث كامل دون أي بيانات هوية.</div>
          </div>
        </div>
      )}

      {tab === 'share' && <SharePanel formId={form.id} published={form.status === 'Published'} />}

      {/* Type picker */}
      <Modal open={!!typePicker} title="اختر نوع السؤال" icon={<Plus size={18} />} onClose={() => setTypePicker(null)} size="wide">
        <div className="q-type-grid">
          {QUESTION_TYPES.map(t => (
            <button type="button" key={t.type} className="q-type-btn" onClick={() => addQuestion(t.type)}>{t.label}</button>
          ))}
        </div>
      </Modal>

      {/* Bank picker */}
      <Modal open={bankOpen} title="إضافة من بنك الأسئلة" icon={<BookOpenCheck size={18} />} onClose={() => setBankOpen(false)} size="xl">
        <div className="row mb-2">
          <input className="input" placeholder="بحث في البنك..." value={bankSearch} onChange={e => setBankSearch(e.target.value)} />
        </div>
        {!bankData ? <SkeletonRows rows={4} /> : bankData.items.length === 0 ? <EmptyState title="لا توجد أسئلة في البنك" text="أضف أسئلة من صفحة بنك الأسئلة أو أنشئ أسئلة مباشرة." /> : (
          <div className="table-scroll" style={{ maxHeight: 420 }}>
            <table className="table">
              <thead><tr><th>السؤال</th><th>النوع</th><th>التصنيف</th><th>الصعوبة</th><th></th></tr></thead>
              <tbody>
                {bankData.items.map(q => (
                  <tr key={q.id}>
                    <td className="fw-bold" style={{ maxWidth: 320 }}>{q.title}</td>
                    <td><Badge color="teal">{QUESTION_TYPE_LABEL[q.type]}</Badge></td>
                    <td className="text-sm">{q.primaryCategoryName || '—'}</td>
                    <td className="text-sm">{DIFFICULTY_LABEL[q.difficulty]}</td>
                    <td><button className="btn btn-soft btn-sm" onClick={() => addFromBank(q, null)}><Plus size={14} />إضافة</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="text-xs muted mt-2">الأسئلة المضافة من البنك تحتفظ بإصدارها الحالي؛ إذا عدّلت نص السؤال داخل النموذج يُنشأ إصدار جديد في البنك دون التأثير على النماذج الأخرى.</div>
      </Modal>

      {/* Add section */}
      <Modal open={sectionOpen} title="قسم جديد" icon={<FolderPlus size={18} />} onClose={() => setSectionOpen(false)}
        footer={<><button className="btn btn-outline" onClick={() => setSectionOpen(false)}>إلغاء</button><button className="btn btn-primary" onClick={addSection}>إضافة القسم</button></>}>
        <Field label="عنوان القسم" required><input className="input" value={sectionForm.title} onChange={e => setSectionForm({ ...sectionForm, title: e.target.value })} placeholder="مثال: خدمة العملاء" /></Field>
        <Field label="وصف القسم"><input className="input" value={sectionForm.description} onChange={e => setSectionForm({ ...sectionForm, description: e.target.value })} /></Field>
        <Field label="تعليمات القسم"><input className="input" value={sectionForm.instructions} onChange={e => setSectionForm({ ...sectionForm, instructions: e.target.value })} /></Field>
      </Modal>

      {/* Delete question / section confirms */}
      <ConfirmModal open={!!delQ} title="حذف السؤال" danger confirmText="حذف"
        message={<>سيتم حذف السؤال «<b>{delQ?.title || 'بدون عنوان'}</b>» من هذا النموذج (يبقى في بنك الأسئلة).</>}
        onConfirm={() => { if (delQ) removeQuestion(delQ.id!); }} onClose={() => setDelQ(null)} />
      <ConfirmModal open={!!delSection} title="حذف القسم" danger confirmText="حذف القسم"
        message={<>سيتم حذف القسم «<b>{delSection?.title}</b>». لن تُحذف أسئلته، بل ستصبح غير مصنفة.</>}
        onConfirm={() => { if (delSection) removeSection(delSection.id!); }} onClose={() => setDelSection(null)} />

      {/* Publish success link */}
      <Modal open={!!publishedLink} title="تم نشر النموذج بنجاح 🎉" icon={<Rocket size={18} />} onClose={() => setPublishedLink(null)} size="sm"
        footer={<><button className="btn btn-outline" onClick={() => setPublishedLink(null)}>إغلاق</button>{publishedLink && <button className="btn btn-primary" onClick={() => window.open(publishedLink, '_blank')}><ExternalLink size={15} />فتح الرابط</button>}</>}>
        <div className="text-sm muted mb-2">شارك هذا الرابط مع المشاركين — لا يحتاجون إلى حساب:</div>
        <div className="input-group"><input className="input" dir="ltr" readOnly value={publishedLink || ''} onClick={e => (e.target as HTMLInputElement).select()} /><CopyButton text={publishedLink || ''} /></div>
        <div className="text-xs muted mt-2"><Link2 size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />رابط الإحصائيات وبيانات دخول مشرف الإحصائيات متاحة في تبويب «المشاركة والإحصائيات».</div>
        <button className="btn btn-outline-brand btn-sm mt-2" onClick={() => { setPublishedLink(null); setTab('share'); }}><BarChart3 size={14} />عرض روابط المشاركة والإحصائيات</button>
      </Modal>

      {/* Preview modal */}
      <Modal open={previewOpen} title={`معاينة: ${form.title}`} icon={<Eye size={18} />} onClose={() => setPreviewOpen(false)} size="wide">
        {previewOpen && <PreviewBody />}
      </Modal>
    </>
  );
}
