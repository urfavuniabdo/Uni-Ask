import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, GripVertical, Plus, Save, Trash2, X } from 'lucide-react';
import { questionsApi, taxonomyApi } from '../services/endpoints';
import { Alert, Field, Modal, Switch, useToast } from './ui';
import {
  DIFFICULTY_LABEL, QUESTION_TYPES, QUESTION_TYPE_LABEL, questionTypeMeta,
  type CategoryDto, type FormType, type OptionRequest, type QuestionDto, type QuestionType, type QuestionUpsertRequest, type Sentiment,
} from '../types';

let keySeq = 0;
const nk = () => `k${++keySeq}`;

export interface OptState { key: string; id?: string | null; text: string; description: string; score: string; isCorrect: boolean; isExclusive: boolean; sentiment: string }
export interface RowState { key: string; id?: string | null; label: string; description: string; correctOptionId: string }

const mkOpt = (text = '', extra: Partial<OptState> = {}): OptState => ({ key: nk(), text, description: '', score: '1', isCorrect: false, isExclusive: false, sentiment: '', ...extra });
const mkRow = (label = ''): RowState => ({ key: nk(), label, description: '', correctOptionId: '' });

export function defaultOptionsForType(type: QuestionType, quiz: boolean): OptState[] {
  switch (type) {
    case 'TrueFalse': return [mkOpt('صح', { isCorrect: quiz }), mkOpt('خطأ')];
    case 'YesNo': return [mkOpt('نعم', { isCorrect: quiz }), mkOpt('لا')];
    case 'SingleChoice': case 'MultipleChoice': case 'Dropdown': return [mkOpt('', { isCorrect: false }), mkOpt(), mkOpt(), mkOpt()];
    case 'Ranking': return [mkOpt('', { isCorrect: quiz, score: quiz ? '1' : '0' }), mkOpt('', { isCorrect: quiz, score: quiz ? '1' : '0' }), mkOpt('', { isCorrect: quiz, score: quiz ? '1' : '0' }), mkOpt('', { isCorrect: quiz, score: quiz ? '1' : '0' })];
    case 'Matrix': return ['ضعيف جدًا', 'ضعيف', 'متوسط', 'جيد', 'ممتاز'].map(t => mkOpt(t));
    case 'MultiStatement': return ['1', '2', '3', '4', '5'].map(t => mkOpt(t));
    default: return [];
  }
}

export interface QuestionFormState {
  title: string; description: string; instructions: string; imageUrl: string; attachmentUrl: string;
  type: QuestionType; difficulty: string; expectedSeconds: string; isRequired: boolean;
  primaryCategoryId: string; secondaryCategoryIds: string[]; tagsText: string;
  options: OptState[]; matrixRows: RowState[];
  numericAnswer: string; numericTolerance: string; acceptedAnswersText: string;
  scaleMin: string; scaleMax: string; scaleMinLabel: string; scaleMaxLabel: string;
  randomizeOptions: boolean; validationJson: string; quizMode: FormType;
}

export function emptyQuestionState(formType: FormType = 'Quiz'): QuestionFormState {
  return {
    title: '', description: '', instructions: '', imageUrl: '', attachmentUrl: '',
    type: 'SingleChoice', difficulty: 'Medium', expectedSeconds: '', isRequired: true,
    primaryCategoryId: '', secondaryCategoryIds: [], tagsText: '',
    options: defaultOptionsForType('SingleChoice', false), matrixRows: [],
    numericAnswer: '', numericTolerance: '', acceptedAnswersText: '',
    scaleMin: '1', scaleMax: '5', scaleMinLabel: '', scaleMaxLabel: '',
    randomizeOptions: false, validationJson: '', quizMode: formType,
  };
}

export function questionToState(q: QuestionDto): QuestionFormState {
  const orderOpts = [...(q.options || [])].sort((a, b) => a.order - b.order);
  const orderRows = [...(q.matrixRows || [])].sort((a, b) => a.order - b.order);
  const opts: OptState[] = orderOpts.length ? orderOpts.map(o => ({ key: nk(), id: o.id || null, text: o.text, description: o.description || '', score: String(o.score ?? 0), isCorrect: !!o.isCorrect, isExclusive: !!o.isExclusive, sentiment: o.sentiment || '' })) : defaultOptionsForType(q.type, false);
  return {
    title: q.title, description: q.description || '', instructions: q.instructions || '', imageUrl: q.imageUrl || '', attachmentUrl: q.attachmentUrl || '',
    type: q.type, difficulty: q.difficulty || 'Medium', expectedSeconds: q.expectedSeconds != null ? String(q.expectedSeconds) : '',
    isRequired: q.isRequired, primaryCategoryId: q.primaryCategoryId || '',
    secondaryCategoryIds: (q.categories || []).filter(c => !c.isPrimary).map(c => c.categoryId),
    tagsText: (q.tags || []).map(t => t.name).join('، '),
    options: opts,
    matrixRows: orderRows.map(r => ({ key: nk(), id: r.id || null, label: r.label, description: r.description || '', correctOptionId: r.correctOptionId ? (opts.find(o => o.id === r.correctOptionId)?.key || '') : '' })),
    numericAnswer: q.numericAnswer != null ? String(q.numericAnswer) : '', numericTolerance: q.numericTolerance != null ? String(q.numericTolerance) : '',
    acceptedAnswersText: (q.acceptedAnswers || []).join('، '),
    scaleMin: q.scaleMin != null ? String(q.scaleMin) : '1', scaleMax: q.scaleMax != null ? String(q.scaleMax) : '5',
    scaleMinLabel: q.scaleMinLabel || '', scaleMaxLabel: q.scaleMaxLabel || '',
    randomizeOptions: q.randomizeOptions, validationJson: q.validationJson || '',
    quizMode: (q.options || []).some(o => o.isCorrect || o.score > 0) || q.numericAnswer != null ? 'Quiz' : 'Survey',
  };
}

export function buildQuestionRequest(s: QuestionFormState): QuestionUpsertRequest {
  const meta = questionTypeMeta(s.type);
  const quiz = s.quizMode === 'Quiz';
  const options: OptionRequest[] = meta.hasOptions
    ? s.options.filter(o => o.text.trim()).map(o => ({
        id: o.id || null, text: o.text.trim(), description: o.description.trim() || null, imageUrl: null,
        score: !quiz ? 0 : (s.type === 'Ranking' ? 1 : Math.max(0, Number(o.score) || 0)),
        isCorrect: quiz && (s.type === 'Ranking' ? true : o.isCorrect), isExclusive: !!o.isExclusive,
        sentiment: (o.sentiment || null) as Sentiment | null,
      }))
    : [];
  const matrixRows = meta.isMatrix && s.matrixRows.filter(r => r.label.trim()).length
    ? s.matrixRows.filter(r => r.label.trim()).map(r => ({
        id: r.id || null, label: r.label.trim(), description: r.description.trim() || null,
        correctOptionId: quiz ? (r.correctOptionId || null) : null,
      }))
    : undefined;
  const tags = s.tagsText.split(/[،,]/).map(t => t.trim()).filter(Boolean);
  return {
    title: s.title.trim(), description: s.description.trim() || null, instructions: s.instructions.trim() || null,
    imageUrl: s.imageUrl.trim() || null, attachmentUrl: s.attachmentUrl.trim() || null,
    type: s.type, difficulty: s.difficulty as import('../types').Difficulty, expectedSeconds: s.expectedSeconds ? Number(s.expectedSeconds) : null,
    isRequired: s.isRequired, primaryCategoryId: s.primaryCategoryId || null,
    secondaryCategoryIds: s.secondaryCategoryIds.filter(id => id && id !== s.primaryCategoryId),
    tags: tags.length ? tags : null,
    options: meta.hasOptions ? options : (quiz ? [] : []),
    matrixRows,
    numericAnswer: s.numericAnswer !== '' ? Number(s.numericAnswer) : null,
    numericTolerance: s.numericTolerance !== '' ? Number(s.numericTolerance) : null,
    acceptedAnswers: s.acceptedAnswersText.split(/[،,]/).map(t => t.trim()).filter(Boolean),
    scaleMin: s.scaleMin !== '' ? Number(s.scaleMin) : null, scaleMax: s.scaleMax !== '' ? Number(s.scaleMax) : null,
    scaleMinLabel: s.scaleMinLabel.trim() || null, scaleMaxLabel: s.scaleMaxLabel.trim() || null,
    randomizeOptions: s.randomizeOptions, validationJson: s.validationJson.trim() || null,
  };
}

export function validateQuestionState(s: QuestionFormState): string | null {
  if (s.title.trim().length < 2) return 'عنوان السؤال مطلوب';
  const meta = questionTypeMeta(s.type);
  const quiz = s.quizMode === 'Quiz';
  const filled = s.options.filter(o => o.text.trim());
  if (meta.hasOptions && s.type !== 'Matrix' && s.type !== 'MultiStatement' && s.type !== 'Ranking') {
    if (filled.length < 2) return 'أضف خيارين على الأقل';
    if (quiz) {
      const correct = filled.filter(o => o.isCorrect).length;
      const single = s.type === 'SingleChoice' || s.type === 'TrueFalse' || s.type === 'YesNo' || s.type === 'Dropdown';
      if (single && correct !== 1) return 'يجب تحديد إجابة صحيحة واحدة فقط لهذا النوع في الاختبارات';
      if (s.type === 'MultipleChoice' && correct < 1) return 'حدد إجابة صحيحة واحدة على الأقل';
    }
  }
  if (s.type === 'Ranking' && quiz && filled.length < 2) return 'أضف خيارين على الأقل للترتيب';
  if (meta.isMatrix) {
    if (filled.length < 2) return 'أضف عمودين (خيارات مقياس) على الأقل';
    if (s.matrixRows.filter(r => r.label.trim()).length === 0) return 'أضف صفًا واحدًا على الأقل';
    if (quiz && s.matrixRows.some(r => r.label.trim() && !r.correctOptionId)) return 'حدد الإجابة الصحيحة لكل صف في الاختبارات';
  }
  if (quiz && s.type === 'Numeric' && s.numericAnswer === '') return 'الإجابة الرقمية الصحيحة مطلوبة في الاختبارات';
  if (quiz && s.type === 'LinearScale' && s.numericAnswer === '') return 'درجة المقياس الصحيحة مطلوبة في الاختبارات';
  if (s.validationJson.trim()) { try { JSON.parse(s.validationJson); } catch { return 'قواعد التحقق يجب أن تكون JSON صالحًا'; } }
  return null;
}

// ───────────── Reusable fields body (used by Bank editor; builder has its own copy) ─────────────
export function QuestionFields({ state, setState, categories }: {
  state: QuestionFormState; setState: (updater: (s: QuestionFormState) => QuestionFormState) => void; categories: CategoryDto[];
}) {
  const meta = questionTypeMeta(state.type);
  const quiz = state.quizMode === 'Quiz';
  const stype: string = state.type;
  const roots = useMemo(() => categories.filter(c => !c.parentId), [categories]);
  const childrenOf = (id: string) => categories.filter(c => c.parentId === id);
  const catById = (id: string) => categories.find(c => c.id === id);

  const upd = (patch: Partial<QuestionFormState>) => setState(s => ({ ...s, ...patch }));

  const changeType = (t: QuestionType) => {
    setState(s => {
      const m = questionTypeMeta(t);
      const keepOpts = s.options.filter(o => o.text.trim());
      const needReset = m.hasOptions && keepOpts.length === 0;
      return {
        ...s, type: t,
        options: m.hasOptions ? (needReset ? defaultOptionsForType(t, s.quizMode === 'Quiz') : keepOpts) : [],
        matrixRows: m.isMatrix ? (s.matrixRows.length ? s.matrixRows : [mkRow(), mkRow()]) : [],
        scaleMin: m.isScale && !s.scaleMin ? '1' : s.scaleMin, scaleMax: m.isScale && !s.scaleMax ? '5' : s.scaleMax,
        numericAnswer: t === 'Numeric' || t === 'LinearScale' ? s.numericAnswer : '',
      };
    });
  };

  const updOpt = (key: string, patch: Partial<OptState>) => setState(s => ({ ...s, options: s.options.map(o => o.key === key ? { ...o, ...patch } : o) }));
  const moveOpt = (i: number, dir: -1 | 1) => setState(s => {
    const arr = [...s.options]; const j = i + dir; if (j < 0 || j >= arr.length) return s;
    [arr[i], arr[j]] = [arr[j], arr[i]]; return { ...s, options: arr };
  });
  const removeOpt = (key: string) => setState(s => ({ ...s, options: s.options.filter(o => o.key !== key), matrixRows: s.matrixRows.map(r => ({ ...r, correctOptionId: '' })) }));
  const toggleCorrect = (key: string) => {
    setState(s => {
      const single = s.type === 'SingleChoice' || s.type === 'TrueFalse' || s.type === 'YesNo' || s.type === 'Dropdown';
      return { ...s, options: s.options.map(o => single ? { ...o, isCorrect: o.key === key } : (o.key === key ? { ...o, isCorrect: !o.isCorrect } : o)) };
    });
  };

  const updRow = (key: string, patch: Partial<RowState>) => setState(s => ({ ...s, matrixRows: s.matrixRows.map(r => r.key === key ? { ...r, ...patch } : r) }));

  return (
    <>
      <div className="form-grid">
        <Field label="عنوان السؤال" required className="span-2"><input className="input" value={state.title} onChange={e => upd({ title: e.target.value })} placeholder="اكتب نص السؤال..." /></Field>
        <Field label="الوصف / السياق الإضافي" className="span-2"><textarea className="textarea" style={{ minHeight: 58 }} value={state.description} onChange={e => upd({ description: e.target.value })} /></Field>
        <Field label="التعليمات (تظهر أسفل السؤال)"><input className="input" value={state.instructions} onChange={e => upd({ instructions: e.target.value })} /></Field>
        <Field label="طبيعة الاستخدام" hint="يحدد ظهور الإجابات الصحيحة والدرجات — الأسئلة المحفوظة في البنك قابلة للاستخدام في الحالتين">
          <select className="select" value={state.quizMode} onChange={e => {
            const qm = e.target.value as FormType;
            setState(s => ({
              ...s, quizMode: qm,
              options: s.options.map(o => ({
                ...o, score: qm === 'Survey' ? '0' : o.score,
                isCorrect: qm === 'Survey' ? false : (s.type === 'Ranking' ? true : o.isCorrect),
              })),
              numericAnswer: qm === 'Survey' ? '' : s.numericAnswer,
              matrixRows: s.matrixRows.map(r => ({ ...r, correctOptionId: qm === 'Survey' ? '' : r.correctOptionId })),
            }));
          }}>
            <option value="Quiz">اختبار — إجابات صحيحة ودرجات</option>
            <option value="Survey">استبيان — بدون إجابات صحيحة</option>
          </select>
        </Field>
      </div>

      <div className="label mb-1 mt-1">نوع السؤال</div>
      <div className="q-type-grid mb-2">
        {QUESTION_TYPES.map(t => (
          <button type="button" key={t.type} className={`q-type-btn ${state.type === t.type ? 'on' : ''}`} onClick={() => changeType(t.type)}>
            <span style={{ fontWeight: 800 }}>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Options */}
      {meta.hasOptions && (
        <div className="card card-pad mb-2" style={{ background: 'var(--surface-2)' }}>
          <div className="row-between mb-2">
            <b className="text-sm">{meta.isMatrix ? (state.type === 'MultiStatement' ? 'خيارات التقييم (تظهر لكل عبارة)' : 'الاختيارات المتاحة لكل بند') : state.type === 'Ranking' ? 'عناصر الترتيب' : 'خيارات الإجابة'}</b>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setState(s => ({ ...s, options: [...s.options, mkOpt()] }))}><Plus size={14} />خيار</button>
          </div>
          {state.options.map((o, i) => (
            <div key={o.key} className="option-row" style={{ flexWrap: 'wrap' }}>
              <span className="handle"><GripVertical size={15} /></span>
              <span className="text-xs muted num" style={{ width: 16 }}>{i + 1}</span>
              <input className="input input-sm" style={{ flex: '2 1 150px' }} placeholder={`نص الخيار ${i + 1}`} value={o.text} onChange={e => updOpt(o.key, { text: e.target.value })} />
              <input className="input input-sm" style={{ flex: '1 1 120px' }} placeholder="وصف (اختياري)" value={o.description} onChange={e => updOpt(o.key, { description: e.target.value })} />
              {quiz && stype !== 'Matrix' && stype !== 'MultiStatement' && (
                <>
                  {stype !== 'Ranking' && (
                    <label className="checkbox" title="إجابة صحيحة">
                      <input type={stype === 'MultipleChoice' || stype === 'Ranking' ? 'checkbox' : 'radio'} name={`correct-${stype}`} checked={stype === 'Ranking' ? true : o.isCorrect} disabled={stype === 'Ranking'} onChange={() => toggleCorrect(o.key)} />
                      صحيحة
                    </label>
                  )}
                  {stype !== 'SingleChoice' && stype !== 'TrueFalse' && stype !== 'YesNo' && stype !== 'Dropdown' && stype !== 'Ranking' && (
                    <input className="input input-sm" style={{ width: 70 }} type="number" min={0} step={0.5} value={o.score} onChange={e => updOpt(o.key, { score: e.target.value })} title="الدرجة" placeholder="درجة" />
                  )}
                </>
              )}
              {(stype === 'SingleChoice' || stype === 'MultipleChoice' || stype === 'Dropdown') && (
                <select className="select input-sm" style={{ width: 96 }} value={o.sentiment} onChange={e => updOpt(o.key, { sentiment: e.target.value })} title="تصنيف المشاعر للتحليلات">
                  <option value="">محايد</option><option value="Positive">إيجابي</option><option value="Negative">سلبي</option>
                </select>
              )}
              {(stype === 'MultipleChoice' || stype === 'SingleChoice') && (
                <label className="checkbox text-xs" title="لا يمكن اختياره مع خيارات أخرى"><input type="checkbox" checked={o.isExclusive} onChange={e => updOpt(o.key, { isExclusive: e.target.checked })} />حصري</label>
              )}
              <div className="row" style={{ marginInlineStart: 'auto' }}>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => moveOpt(i, -1)} disabled={i === 0} title="أعلى"><ArrowUp size={14} /></button>
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => moveOpt(i, 1)} disabled={i === state.options.length - 1} title="أسفل"><ArrowDown size={14} /></button>
                <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => removeOpt(o.key)} title="حذف"><X size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Matrix rows */}
      {meta.isMatrix && (
        <div className="card card-pad mb-2" style={{ background: 'var(--surface-2)' }}>
          <div className="row-between mb-2">
            <b className="text-sm">{state.type === 'MultiStatement' ? 'العبارات' : 'البنود'}</b>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setState(s => ({ ...s, matrixRows: [...s.matrixRows, mkRow()] }))}><Plus size={14} />{state.type === 'MultiStatement' ? 'عبارة' : 'بند'}</button>
          </div>
          {state.matrixRows.map((r, i) => (
            <div key={r.key} className="option-row" style={{ flexWrap: 'wrap' }}>
              <span className="text-xs muted num" style={{ width: 16 }}>{i + 1}</span>
              <input className="input input-sm" style={{ flex: '2 1 180px' }} placeholder={state.type === 'MultiStatement' ? `نص العبارة ${i + 1}` : `نص البند ${i + 1}`} value={r.label} onChange={e => updRow(r.key, { label: e.target.value })} />
              <input className="input input-sm" style={{ flex: '1 1 120px' }} placeholder="وصف (اختياري)" value={r.description} onChange={e => updRow(r.key, { description: e.target.value })} />
              {quiz && (
                <select className="select input-sm" style={{ width: 140 }} value={r.correctOptionId} onChange={e => updRow(r.key, { correctOptionId: e.target.value })}>
                  <option value="">الإجابة الصحيحة...</option>
                  {state.options.filter(o => o.text.trim()).map(o => <option key={o.key} value={o.key}>{o.text}</option>)}
                </select>
              )}
              <button type="button" className="btn btn-danger-soft btn-sm btn-icon" onClick={() => setState(s => ({ ...s, matrixRows: s.matrixRows.filter(x => x.key !== r.key) }))}><X size={14} /></button>
            </div>
          ))}
        </div>
      )}

      {/* Type specific */}
      <div className="form-grid">
        {meta.isScale && (
          <>
            <Field label="أقل قيمة للمقياس"><input className="input" dir="ltr" type="number" value={state.scaleMin} onChange={e => upd({ scaleMin: e.target.value })} /></Field>
            <Field label="أعلى قيمة للمقياس"><input className="input" dir="ltr" type="number" value={state.scaleMax} onChange={e => upd({ scaleMax: e.target.value })} /></Field>
            <Field label="وصف الحد الأدنى"><input className="input" value={state.scaleMinLabel} onChange={e => upd({ scaleMinLabel: e.target.value })} placeholder="غير راضٍ جدًا" /></Field>
            <Field label="وصف الحد الأعلى"><input className="input" value={state.scaleMaxLabel} onChange={e => upd({ scaleMaxLabel: e.target.value })} placeholder="راضٍ جدًا" /></Field>
          </>
        )}
        {(state.type === 'Numeric' || (state.type === 'LinearScale' && quiz)) && (
          <>
            <Field label={state.type === 'Numeric' ? 'الإجابة الرقمية الصحيحة' : 'درجة المقياس الصحيحة'} required={quiz}><input className="input" dir="ltr" type="number" step="any" value={state.numericAnswer} onChange={e => upd({ numericAnswer: e.target.value })} disabled={!quiz} /></Field>
            <Field label="هامش التسامح (±)" hint="0 = تطابق تام"><input className="input" dir="ltr" type="number" step="any" min={0} value={state.numericTolerance} onChange={e => upd({ numericTolerance: e.target.value })} disabled={!quiz} /></Field>
          </>
        )}
        {(state.type === 'ShortText' || state.type === 'LongText') && quiz && (
          <Field label="إجابات مقبولة نصيًا (اختياري)" className="span-2" hint="افصل بين الإجابات بفاصلة — تُقارن نصيًا مع تجاهل حالة الأحرف والمسافات">
            <input className="input" value={state.acceptedAnswersText} onChange={e => upd({ acceptedAnswersText: e.target.value })} />
          </Field>
        )}
        <Field label="مستوى الصعوبة">
          <select className="select" value={state.difficulty} onChange={e => upd({ difficulty: e.target.value })}>
            {Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="الوقت المتوقع للإجابة (ثانية)"><input className="input" dir="ltr" type="number" min={0} value={state.expectedSeconds} onChange={e => upd({ expectedSeconds: e.target.value })} placeholder="60" /></Field>
        <Field label="صورة السؤال (رابط)"><input className="input" dir="ltr" value={state.imageUrl} onChange={e => upd({ imageUrl: e.target.value })} placeholder="https://..." /></Field>
        <Field label="ملف مرفق مرجعي (رابط)"><input className="input" dir="ltr" value={state.attachmentUrl} onChange={e => upd({ attachmentUrl: e.target.value })} placeholder="https://..." /></Field>
      </div>

      <div className="divider" />
      <div className="label mb-1">التصنيف والوسوم</div>
      <div className="form-grid">
        <Field label="التصنيف الرئيسي">
          <select className="select" value={state.primaryCategoryId} onChange={e => upd({ primaryCategoryId: e.target.value, secondaryCategoryIds: state.secondaryCategoryIds.filter(x => x !== e.target.value) })}>
            <option value="">— بدون تصنيف —</option>
            {roots.map(r => (
              <React.Fragment key={r.id}>
                <option value={r.id}>{r.name}</option>
                {childrenOf(r.id).map(ch => <option key={ch.id} value={ch.id}>— {ch.name}</option>)}
              </React.Fragment>
            ))}
          </select>
        </Field>
        <Field label="الوسوم" hint="افصل بين الوسوم بفاصلة"><input className="input" value={state.tagsText} onChange={e => upd({ tagsText: e.target.value })} placeholder="مثال: خدمة العملاء، تدريب" /></Field>
        <div className="field span-2">
          <label>تصنيفات ثانوية (يمكن ربط السؤال بعدة تصنيفات)</label>
          <div className="row-wrap" style={{ maxHeight: 120, overflowY: 'auto', padding: '4px 0' }}>
            {categories.filter(c => c.id !== state.primaryCategoryId).map(c => {
              const on = state.secondaryCategoryIds.includes(c.id);
              return (
                <button type="button" key={c.id} className={`chip ${on ? 'on' : ''}`}
                  onClick={() => upd({ secondaryCategoryIds: on ? state.secondaryCategoryIds.filter(x => x !== c.id) : [...state.secondaryCategoryIds, c.id] })}>
                  {on && <Check size={12} />}<span className="dot" style={{ background: c.color, width: 7, height: 7 }} />{catById(c.parentId || '') ? `${catById(c.parentId!)!.name} / ` : ''}{c.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="row-wrap" style={{ gap: 18 }}>
        <Switch checked={state.isRequired} onChange={v => upd({ isRequired: v })} label="سؤال إلزامي" />
        <Switch checked={state.randomizeOptions} onChange={v => upd({ randomizeOptions: v })} label="خلط ترتيب الخيارات" />
      </div>
      <Field label="قواعد تحقق مخصصة (JSON — اختياري)" hint='مثال: {"min":3,"max":200} للنص، {"min":0,"max":100} للأرقام'>
        <input className="input" dir="ltr" value={state.validationJson} onChange={e => upd({ validationJson: e.target.value })} placeholder='{"min":3,"max":200}' />
      </Field>
    </>
  );
}

// ───────────── Modal wrapper for Question Bank ─────────────
export default function QuestionEditorModal({ open, initial, defaultFormType = 'Quiz', categories, onClose, onSaved }: {
  open: boolean; initial?: QuestionDto | null; defaultFormType?: FormType; categories: CategoryDto[];
  onClose: () => void; onSaved: (q: QuestionDto) => void;
}) {
  const toast = useToast();
  const [state, setState] = useState<QuestionFormState>(emptyQuestionState(defaultFormType));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadedId, setLoadedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initial) {
      // Fetch full question if options weren't loaded (list items already include full data)
      setState(questionToState(initial));
      setLoadedId(initial.id);
    } else {
      setState(emptyQuestionState(defaultFormType));
      setLoadedId(null);
    }
  }, [open, initial, defaultFormType]);

  const save = async () => {
    const err = validateQuestionState(state);
    if (err) { setError(err); return; }
    setBusy(true); setError('');
    try {
      // Matrix/MultiStatement in quiz mode need option IDs before rows can reference them:
      // first save without row answers, then re-save rows with option IDs resolved.
      const meta = questionTypeMeta(state.type);
      let body = buildQuestionRequest(state);
      let saved: QuestionDto;
      if (initial && loadedId) saved = await questionsApi.update(loadedId, body, state.quizMode);
      else saved = await questionsApi.create(body, state.quizMode);

      if (meta.isMatrix && state.quizMode === 'Quiz') {
        const freshOpts = [...(saved.options || [])].sort((a, b) => a.order - b.order);
        const oldFilled = state.options.filter(o => o.text.trim());
        const map = new Map<string, string>();
        oldFilled.forEach((o, i) => { if (freshOpts[i]) map.set(o.key, freshOpts[i].id!); });
        const rowsWithCorrect = state.matrixRows.filter(r => r.label.trim()).map(r => ({
          id: null as string | null, label: r.label.trim(), description: r.description.trim() || null,
          correctOptionId: r.correctOptionId ? (map.get(r.correctOptionId) || null) : null,
        }));
        // match freshly saved rows by order for row ids
        const freshRows = [...(saved.matrixRows || [])].sort((a, b) => a.order - b.order);
        rowsWithCorrect.forEach((r, i) => { if (freshRows[i]) r.id = freshRows[i].id || null; });
        // Preserve round-trip: use update with body containing resolved correctOptionIds
        const body2: QuestionUpsertRequest = { ...body, options: freshOpts.map(o => ({ id: o.id, text: o.text, description: o.description, imageUrl: o.imageUrl, score: o.score, isCorrect: o.isCorrect, isExclusive: o.isExclusive, sentiment: o.sentiment })), matrixRows: rowsWithCorrect };
        saved = await questionsApi.update(saved.id, body2, state.quizMode);
      }
      toast.success(initial ? 'تم تحديث السؤال (إصدار جديد مع الحفاظ على السجلات التاريخية)' : 'تم إضافة السؤال إلى بنك الأسئلة');
      onSaved(saved);
      onClose();
    } catch (e: any) { setError(e?.message || 'فشل حفظ السؤال'); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} title={initial ? `تعديل سؤال (الإصدار ${initial.versionNumber})` : 'سؤال جديد'} icon={<Save size={18} />} onClose={onClose} size="xl"
      footer={<>
        <button className="btn btn-outline" onClick={onClose} disabled={busy}>إلغاء</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />}<Save size={15} />حفظ السؤال</button>
      </>}>
      {error && <Alert kind="error">{error}</Alert>}
      {initial && <Alert kind="info">تعديل سؤال مستخدم في نماذج منشورة يُنشئ إصدارًا جديدًا فقط — تحتفظ النماذج والنتائج التاريخية بالإصدار الأصلي.</Alert>}
      <QuestionFields state={state} setState={setState} categories={categories} />
    </Modal>
  );
}

export { taxonomyApi, Trash2 };
