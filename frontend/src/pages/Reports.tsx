import React, { useEffect, useState } from 'react';
import {
  BarChart3, Building2, ClipboardList, Download, FileDown, FileSpreadsheet, FileText, FolderTree, HelpCircle,
  ScrollText, ShieldCheck, Sparkles, Trophy,
} from 'lucide-react';
import { formsApi, reportsApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, Field, PageHeader, useToast } from '../components/ui';
import { fmtDateTime, type FormListItemDto } from '../types';

const REPORTS = [
  { type: 'overview', title: 'تقرير نظرة عامة على التحليلات', desc: 'ملخص شامل للجلسات والإكمال والترك ومتوسطات الاختبارات والاستبيانات مع توزيع المشاركة اليومية.', icon: <BarChart3 size={20} />, tone: 'blue' },
  { type: 'responses', title: 'تقرير جميع الردود', desc: 'قائمة تفصيلية بالجلسات: المشارك أو المعرّف المجهول، الإدارة، الحالة، المدة، نسبة الإكمال، الدرجة وحالة النجاح.', icon: <ClipboardList size={20} />, tone: 'green' },
  { type: 'departments', title: 'تقرير الإدارات', desc: 'أداء كل إدارة: المشاركة، متوسطات الاختبارات والاستبيانات، نسب السلبية والإيجابية وأبرز المشكلات.', icon: <Building2 size={20} />, tone: 'amber' },
  { type: 'categories', title: 'تقرير التصنيفات', desc: 'الردود والتقييمات ونسب السلبية/الإيجابية لكل تصنيف تنظيمي ووزن تأثيره السلبي.', icon: <FolderTree size={20} />, tone: 'purple' },
  { type: 'quizzes', title: 'تقرير نتائج الاختبارات', desc: 'نتائج المشاركين في الاختبارات: الدرجات والنسب ومستويات الأداء وحالة النجاح والتصنيف.', icon: <Trophy size={20} />, tone: 'teal' },
  { type: 'audit', title: 'تقرير سجل التدقيق', desc: 'جميع الإجراءات الإدارية المسجلة (إنشاء، تعديل، نشر، تصدير، تغييرات الصلاحيات) للامتثال والمراجعة.', icon: <ScrollText size={20} />, tone: 'red', needsAudit: true },
  { type: 'session', title: 'تقرير جلسة فردية', desc: 'ملف كامل لجلسة مشارك واحدة: البيانات، الإجابات وإصداراتها، الخط الزمني للأحداث والنتيجة.', icon: <FileText size={20} />, tone: 'blue', needsSession: true },
];

const TONE: Record<string, string> = { blue: 'var(--kpi-blue-bg)', green: 'var(--kpi-green-bg)', amber: 'var(--kpi-amber-bg)', purple: 'var(--kpi-purple-bg)', teal: 'var(--kpi-teal-bg)', red: 'var(--kpi-red-bg)' };

export default function Reports() {
  const toast = useToast();
  const { hasPerm } = useAuth();
  const canAudit = hasPerm('audit.view');
  const [forms, setForms] = useState<FormListItemDto[]>([]);
  const [formId, setFormId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'pdf'>('xlsx');
  const [busy, setBusy] = useState('');

  useEffect(() => { formsApi.list({ pageSize: 100 }).then(r => setForms(r.items)).catch(() => {}); }, []);

  const run = async (type: string, f: 'csv' | 'xlsx' | 'pdf' = format) => {
    if (type === 'session' && !sessionId.trim()) { toast.error('أدخل معرّف الجلسة (Session ID) لتصدير تقرير الجلسة الفردية'); return; }
    setBusy(type + f);
    try {
      await reportsApi.export(type, f, { formId: type === 'session' ? undefined : (formId || undefined), from: from || undefined, to: to || undefined, sessionId: type === 'session' ? sessionId.trim() : undefined });
      toast.success('تم إنشاء التقرير وتنزيله');
    } catch (e: any) { toast.error(e?.message || 'فشل التصدير'); }
    finally { setBusy(''); }
  };

  return (
    <>
      <PageHeader title="التقارير والتصدير" icon={<FileSpreadsheet size={22} />}
        sub="تصدير البيانات بصيغ Excel وCSV وPDF — جميع التقارير محصورة تلقائيًا في نطاق الشركة النشطة وتحترم الصلاحيات" />

      <Alert kind="info"><ShieldCheck size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /> كل عمليات التصدير تتطلب صلاحية «تصدير التقارير»، وتُسجَّل في سجل التدقيق. تصدير سجل التدقيق يتطلب أيضًا صلاحية عرض سجل التدقيق. لا يمكن تصدير بيانات أي شركة أخرى.</Alert>

      <div className="card card-pad mb-3">
        <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>فلاتر التقارير (تُطبق على التقارير التحليلية)</h3>
        <div className="form-grid cols-3">
          <Field label="النموذج">
            <select className="select" value={formId} onChange={e => setFormId(e.target.value)}>
              <option value="">كل النماذج</option>
              {forms.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
          </Field>
          <Field label="من تاريخ"><input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
          <Field label="الصيغة الافتراضية">
            <div className="segmented">
              {(['xlsx', 'csv', 'pdf'] as const).map(f => <button key={f} type="button" className={format === f ? 'on' : ''} onClick={() => setFormat(f)}>{f === 'xlsx' ? 'Excel' : f === 'csv' ? 'CSV' : 'PDF'}</button>)}
            </div>
          </Field>
          <Field label="معرّف الجلسة (لتقرير الجلسة الفردية)" hint="انسخه من رابط صفحة تفاصيل الجلسة">
            <input className="input mono" dir="ltr" value={sessionId} onChange={e => setSessionId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
          </Field>
        </div>
      </div>

      <div className="grid-auto">
        {REPORTS.map(r => {
          const blocked = (r.needsAudit && !canAudit);
          return (
            <div key={r.type} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="row-between">
                <span className="kpi-icon" style={{ background: TONE[r.tone], width: 42, height: 42, borderRadius: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--brand-dark)', marginBottom: 0 }}>{r.icon}</span>
                {r.needsAudit && <Badge color={canAudit ? 'green' : 'red'}>{canAudit ? 'لديك صلاحية' : 'يتطلب صلاحية التدقيق'}</Badge>}
                {r.needsSession && <Badge color="blue">يتطلب معرّف جلسة</Badge>}
              </div>
              <div>
                <div className="fw-bold" style={{ fontSize: '0.93rem' }}>{r.title}</div>
                <div className="text-sm muted mt-1" style={{ lineHeight: 1.7 }}>{r.desc}</div>
              </div>
              <div className="row-wrap" style={{ marginTop: 'auto', paddingTop: 6 }}>
                {(['xlsx', 'csv', 'pdf'] as const).map(f => (
                  <button key={f} className={`btn btn-sm ${f === format ? 'btn-primary' : 'btn-outline'}`} disabled={blocked || !!busy} onClick={() => run(r.type, f)}>
                    {f === 'pdf' ? <FileDown size={14} /> : f === 'csv' ? <Download size={14} /> : <FileSpreadsheet size={14} />}
                    {busy === r.type + f ? '...' : f === 'xlsx' ? 'Excel' : f === 'csv' ? 'CSV' : 'PDF'}
                  </button>
                ))}
              </div>
              {blocked && <div className="text-xs text-red">تصدير سجل التدقيق يتطلب صلاحية «عرض سجل التدقيق».</div>}
            </div>
          );
        })}
      </div>

      <div className="card card-pad mt-3">
        <div className="row-wrap">
          <Sparkles size={17} color="var(--brand)" />
          <div className="text-sm muted">ملاحظة: تُنفَّذ التصديرات الكبيرة في الخلفية عبر خدمة التصدير مع مراعاة النطاق الزمني (UTC) والتصنيفات والإدارات. تُحفظ أسماء الملفات بتاريخ التصدير لتسهيل الأرشفة. — آخر تحديث للبيانات: {fmtDateTime(new Date().toISOString())}</div>
        </div>
      </div>
    </>
  );
}
