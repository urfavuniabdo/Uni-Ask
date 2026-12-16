import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, FileText, HelpCircle, PlusCircle, Settings2, Sparkles } from 'lucide-react';
import { formsApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Field, PageHeader, useToast } from '../components/ui';
import type { FormType } from '../types';

const STEPS = ['المعلومات الأساسية', 'النوع والإعدادات', 'المراجعة والإنشاء'];

export default function CreateForm() {
  const navigate = useNavigate();
  const toast = useToast();
  const { activeCompany } = useAuth();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<FormType>('Quiz');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const next = () => {
    if (step === 0) {
      if (title.trim().length < 2) { setError('عنوان النموذج مطلوب (حرفان على الأقل)'); return; }
      setError('');
    }
    setStep(s => Math.min(2, s + 1));
  };

  const create = async () => {
    setBusy(true); setError('');
    try {
      const form = await formsApi.create(title.trim(), type, description.trim() || undefined);
      toast.success('تم إنشاء النموذج — يمكنك الآن إضافة الأسئلة وضبط الإعدادات');
      navigate(`/forms/${form.id}/builder`);
    } catch (e: any) { setError(e?.message || 'فشل إنشاء النموذج'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="إنشاء نموذج جديد" icon={<PlusCircle size={22} />} sub={`معالج إنشاء نموذج في مساحة عمل ${activeCompany?.companyName || ''}`}
        actions={<button className="btn btn-outline" onClick={() => navigate('/forms')}>العودة للنماذج</button>} />

      <div className="stepper">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <span className={`step ${i === step ? 'on' : i < step ? 'done' : ''}`}><span className="n">{i < step ? '✓' : i + 1}</span>{s}</span>
            {i < STEPS.length - 1 && <ArrowLeft size={15} className="step-arrow" />}
          </React.Fragment>
        ))}
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card card-pad" style={{ maxWidth: 760, margin: '0 auto' }}>
        {step === 0 && (
          <>
            <div className="row mb-3"><span className="kpi-icon" style={{ background: 'var(--brand-soft)', color: 'var(--brand)', width: 40, height: 40, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><FileText size={19} /></span><div><b>المعلومات الأساسية</b><div className="text-sm muted">عنوان النموذج ووصفه يظهران للمشاركين على الصفحة العامة.</div></div></div>
            <Field label="عنوان النموذج" required><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: استبيان رضا الموظفين للربع الأول" maxLength={200} autoFocus /></Field>
            <Field label="الوصف (اختياري)" hint="اشرح هدف النموذج وما سيحدث بعد الإرسال"><textarea className="textarea" value={description} onChange={e => setDescription(e.target.value)} placeholder="نبذة مختصرة تظهر في صفحة الترحيب..." maxLength={1000} /></Field>
          </>
        )}

        {step === 1 && (
          <>
            <div className="row mb-3"><span className="kpi-icon" style={{ background: 'var(--brand-soft)', color: 'var(--brand)', width: 40, height: 40, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Settings2 size={19} /></span><div><b>نوع النموذج</b><div className="text-sm muted">نوع النموذج يحدد قواعد التقييم وحقول المشاركين افتراضيًا — لا يمكن تغييره لاحقًا.</div></div></div>
            <div className="grid-2">
              <button type="button" className="card card-pad" onClick={() => setType('Quiz')}
                style={{ textAlign: 'start', cursor: 'pointer', borderColor: type === 'Quiz' ? 'var(--brand)' : 'var(--line)', background: type === 'Quiz' ? 'var(--brand-soft)' : 'var(--surface)', boxShadow: type === 'Quiz' ? '0 0 0 3px rgba(14,107,92,.14)' : 'var(--shadow-sm)' }}>
                <div className="row-between"><span className="badge teal"><HelpCircle size={12} /> اختبار</span>{type === 'Quiz' && <CheckCircle2 color="var(--brand)" size={20} />}</div>
                <div className="fw-bold mt-2">Quiz — اختبار</div>
                <ul className="text-sm muted" style={{ paddingInlineStart: 18, margin: '6px 0 0' }}>
                  <li>إجابات صحيحة وخيارات مصحّحة</li><li>درجات ودرجة نجاح وتقييم تلقائي</li><li>حقول المشارك (الاسم، الهاتف، القسم) إلزامية افتراضيًا</li>
                </ul>
                <div className="text-xs" style={{ marginTop: 8, color: 'var(--brand-dark)' }}>مدة الاختبار الافتراضية 60 دقيقة · درجة النجاح 50%</div>
              </button>
              <button type="button" className="card card-pad" onClick={() => setType('Survey')}
                style={{ textAlign: 'start', cursor: 'pointer', borderColor: type === 'Survey' ? 'var(--brand)' : 'var(--line)', background: type === 'Survey' ? 'var(--brand-soft)' : 'var(--surface)', boxShadow: type === 'Survey' ? '0 0 0 3px rgba(14,107,92,.14)' : 'var(--shadow-sm)' }}>
                <div className="row-between"><span className="badge blue"><ClipboardList size={12} /> استبيان</span>{type === 'Survey' && <CheckCircle2 color="var(--brand)" size={20} />}</div>
                <div className="fw-bold mt-2">Survey — استبيان</div>
                <ul className="text-sm muted" style={{ paddingInlineStart: 18, margin: '6px 0 0' }}>
                  <li>لا توجد إجابات صحيحة أو درجات</li><li>جمع الآراء والملاحظات التنظيمية</li><li>حقول المشارك اختيارية افتراضيًا + دعم مجهول كامل</li>
                </ul>
                <div className="text-xs" style={{ marginTop: 8, color: 'var(--brand-dark)' }}>مدة الاستبيان الافتراضية 30 دقيقة · مشاركة مجهولة مسموحة</div>
              </button>
            </div>
            <Alert kind="info" ><Sparkles size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /> بعد الإنشاء ستنتقل مباشرة إلى منشئ النموذج المتقدم لإضافة الأسئلة والأقسام والمؤقت والتصميم.</Alert>
          </>
        )}

        {step === 2 && (
          <>
            <div className="row mb-3"><span className="kpi-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)', width: 40, height: 40, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><CheckCircle2 size={19} /></span><div><b>مراجعة قبل الإنشاء</b><div className="text-sm muted">تحقق من البيانات التالية ثم أنشئ النموذج كمسودة جاهزة للتحرير.</div></div></div>
            <dl className="kv">
              <dt>العنوان</dt><dd className="fw-bold">{title}</dd>
              <dt>الوصف</dt><dd>{description || '—'}</dd>
              <dt>النوع</dt><dd>{type === 'Quiz' ? 'اختبار (Quiz) — تصحيح تلقائي ودرجات' : 'استبيان (Survey) — بدون إجابات صحيحة'}</dd>
              <dt>الحالة عند الإنشاء</dt><dd>مسودة (Draft)</dd>
              <dt>حقول المشاركين</dt><dd>{type === 'Quiz' ? 'الاسم، الهاتف، القسم إلزامية (قابلة للتعديل من المنشئ)' : 'الاسم، الهاتف، القسم اختيارية (قابلة للتعديل من المنشئ)'}</dd>
              <dt>مستوى التقييم</dt><dd>{type === 'Quiz' ? 'ممتاز / جيد جدًا / مقبول / ضعيف (افتراضي)' : 'لا يوجد'}</dd>
              <dt>مساحة العمل</dt><dd>{activeCompany?.companyName || '—'}</dd>
            </dl>
          </>
        )}

        <div className="wizard-nav">
          <button className="btn btn-outline" onClick={() => (step === 0 ? navigate('/forms') : setStep(s => s - 1))} disabled={busy}>
            <ArrowRight size={16} />{step === 0 ? 'إلغاء' : 'السابق'}
          </button>
          {step < 2
            ? <button className="btn btn-primary" onClick={next}>التالي<ArrowLeft size={16} /></button>
            : <button className="btn btn-gradient" onClick={create} disabled={busy}>{busy ? <span className="spinner" style={{ width: 15, height: 15, borderWidth: 2 }} /> : <PlusCircle size={16} />}إنشاء وفتح المنشئ</button>}
        </div>
      </div>
    </>
  );
}
