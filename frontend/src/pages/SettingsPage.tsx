import React, { useEffect, useState } from 'react';
import {
  Building2, CheckCircle2, Copy, Cpu, Eye, EyeOff, RefreshCw, Save, Settings, ShieldCheck, Sparkles, TestTube2, Info,
} from 'lucide-react';
import { settingsApi } from '../services/endpoints';
import { authApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, CopyButton, Field, PageHeader, SkeletonRows, Switch, Tabs, useToast } from '../components/ui';
import { fmtDate, type AiSettings, type CompanyDto } from '../types';

export default function SettingsPage() {
  const toast = useToast();
  const { refreshUser, activeCompany } = useAuth();
  const [tab, setTab] = useState('company');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [company, setCompany] = useState<CompanyDto | null>(null);
  const [settings, setSettings] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  const [ai, setAi] = useState<AiSettings | null>(null);
  const [aiForm, setAiForm] = useState({ provider: 'none', baseUrl: '', model: '', apiKey: '', temperature: '0.1', maxTokens: '4000', timeoutSeconds: '60', maxRetries: '2', isEnabled: true });
  const [showKey, setShowKey] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiTest, setAiTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [aiError, setAiError] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [c, a] = await Promise.all([settingsApi.company(), settingsApi.ai().catch(() => null)]);
      setCompany(c.company);
      setSettings(c.settings || {});
      setAi(a);
      if (a) setAiForm({ provider: a.provider || 'none', baseUrl: a.baseUrl || '', model: a.model || '', apiKey: '', temperature: String(a.temperature ?? 0.1), maxTokens: String(a.maxTokens ?? 4000), timeoutSeconds: String(a.timeoutSeconds ?? 60), maxRetries: String(a.maxRetries ?? 2), isEnabled: a.isEnabled });
    } catch (e: any) { setError(e?.message || 'فشل تحميل الإعدادات'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const saveCompanySettings = async () => {
    setSaving(true);
    try {
      const r = await settingsApi.updateCompany(settings);
      setSettings(r.settings || settings);
      toast.success('تم حفظ إعدادات الشركة');
    } catch (e: any) { toast.error(e?.message || 'فشل الحفظ'); }
    finally { setSaving(false); }
  };

  const saveAi = async () => {
    setAiError('');
    if (aiForm.provider !== 'none') {
      if (!aiForm.baseUrl.trim() || !aiForm.model.trim()) { setAiError('عنوان المزود (Base URL) واسم النموذج مطلوبان عند تفعيل مزود ذكاء اصطناعي خارجي'); return; }
      if (!aiForm.apiKey.trim() && !ai?.hasApiKey) { setAiError('مفتاح API مطلوب عند تفعيل مزود خارجي'); return; }
    }
    setAiBusy(true);
    try {
      const r = await settingsApi.updateAi({
        provider: aiForm.provider, baseUrl: aiForm.provider === 'none' ? null : aiForm.baseUrl.trim(), model: aiForm.provider === 'none' ? null : aiForm.model.trim(),
        apiKey: aiForm.apiKey.trim() || null, temperature: Number(aiForm.temperature) || 0.1, maxTokens: Number(aiForm.maxTokens) || 4000,
        timeoutSeconds: Number(aiForm.timeoutSeconds) || 60, maxRetries: Number(aiForm.maxRetries) || 2, isEnabled: aiForm.isEnabled,
      });
      setAi(r); setAiForm(f => ({ ...f, apiKey: '' }));
      toast.success('تم حفظ إعدادات الذكاء الاصطناعي');
    } catch (e: any) { setAiError(e?.message || 'فشل الحفظ'); }
    finally { setAiBusy(false); }
  };

  const testAi = async () => {
    setAiBusy(true); setAiTest(null); setAiError('');
    try { const r = await settingsApi.testAi(); setAiTest(r); }
    catch (e: any) { setAiError(e?.message || 'فشل الاختبار'); }
    finally { setAiBusy(false); }
  };

  if (loading) return <><PageHeader title="الإعدادات" icon={<Settings size={22} />} /><SkeletonRows rows={6} /></>;

  return (
    <>
      <PageHeader title="الإعدادات" icon={<Settings size={22} />}
        sub={`إعدادات مساحة العمل ${company?.name || activeCompany?.companyName || ''} ومزود الذكاء الاصطناعي للاستيراد`}
        actions={<button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button>} />
      {error && <Alert kind="error">{error}</Alert>}

      <Tabs active={tab} onChange={setTab} tabs={[
        { key: 'company', label: 'إعدادات الشركة', icon: <Building2 size={15} /> },
        { key: 'ai', label: 'الذكاء الاصطناعي للاستيراد', icon: <Sparkles size={15} /> },
        { key: 'info', label: 'معلومات النظام', icon: <Info size={15} /> },
      ]} />

      {tab === 'company' && company && (
        <div className="grid-2">
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}><Building2 size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />هوية الشركة</h3>
            <div className="row mb-3">
              <span className="company-avatar" style={{ width: 52, height: 52, fontSize: 20, background: company.primaryColor, color: '#fff' }}>
                {company.logoUrl ? <img src={company.logoUrl} alt="" /> : company.name.slice(0, 1)}
              </span>
              <div><b style={{ fontSize: '1rem' }}>{company.name}</b><div className="text-xs muted"><span className="mono">{company.code}</span> · {company.status === 'Active' ? 'نشطة' : company.status === 'Suspended' ? 'موقوفة' : 'مؤرشفة'} · منذ {fmtDate(company.createdAt)}</div></div>
            </div>
            {company.description && <p className="text-sm muted mb-2">{company.description}</p>}
            <dl className="kv">
              <dt>جهة الاتصال</dt><dd>{company.contactName || '—'}</dd>
              <dt>البريد</dt><dd dir="ltr">{company.contactEmail || '—'}</dd>
              <dt>الهاتف</dt><dd dir="ltr">{company.contactPhone || '—'}</dd>
              <dt>الألوان</dt><dd><span className="row" style={{ gap: 6 }}><span className="dot" style={{ background: company.primaryColor, width: 14, height: 14 }} /><span className="mono">{company.primaryColor}</span><span className="dot" style={{ background: company.secondaryColor, width: 14, height: 14 }} /><span className="mono">{company.secondaryColor}</span></span></dd>
              <dt>الإحصائيات</dt><dd className="text-sm">{company.formsCount} نموذج · {company.usersCount} مستخدم · {company.sessionsCount} جلسة</dd>
            </dl>
            <Alert kind="info">تعديل بيانات الشركة الأساسية (الاسم، الكود، الشعار، الألوان) متاح لمدير المنصة من صفحة «إدارة الشركات».</Alert>
          </div>
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}><ShieldCheck size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />سياسات مساحة العمل</h3>
            <div className="form-grid">
              <Field label="الوضع الافتراضي للمشاركين">
                <select className="select" value={settings.DefaultParticipantMode || 'Identified'} onChange={e => setSettings({ ...settings, DefaultParticipantMode: e.target.value })}>
                  <option value="Identified">معرّف (يتطلب بيانات المشارك)</option><option value="Anonymous">مجهول</option><option value="Both">كلاهما متاح</option>
                </select>
              </Field>
              <Field label="مدة الاحتفاظ بالبيانات (أيام)" hint="0 = بدون حد"><input className="input" dir="ltr" type="number" min={0} value={settings.DataRetentionDays || ''} onChange={e => setSettings({ ...settings, DataRetentionDays: e.target.value })} placeholder="0" /></Field>
              <Field label="السماح بالاستبيانات المجهولة">
                <select className="select" value={settings.AllowAnonymousSurveys || 'true'} onChange={e => setSettings({ ...settings, AllowAnonymousSurveys: e.target.value })}><option value="true">نعم</option><option value="false">لا</option></select>
              </Field>
              <Field label="السماح بالاختبارات المجهولة">
                <select className="select" value={settings.AllowAnonymousQuizzes || 'false'} onChange={e => setSettings({ ...settings, AllowAnonymousQuizzes: e.target.value })}><option value="false">لا</option><option value="true">نعم</option></select>
              </Field>
              <Field label="اللغة الافتراضية">
                <select className="select" value={settings.DefaultLanguage || 'ar'} onChange={e => setSettings({ ...settings, DefaultLanguage: e.target.value })}><option value="ar">العربية</option><option value="en">English</option></select>
              </Field>
              <Field label="السماح بالتصدير">
                <select className="select" value={settings.AllowExports || 'true'} onChange={e => setSettings({ ...settings, AllowExports: e.target.value })}><option value="true">نعم</option><option value="false">لا</option></select>
              </Field>
              <Field label="بريد الإشعارات"><input className="input" dir="ltr" type="email" value={settings.NotificationEmail || ''} onChange={e => setSettings({ ...settings, NotificationEmail: e.target.value })} /></Field>
              <Field label="مهلة ترك الجلسة (دقائق)" hint="بعدها يُعلَّم المشارك كمتروك"><input className="input" dir="ltr" type="number" min={1} value={settings.SessionAbandonMinutes || ''} onChange={e => setSettings({ ...settings, SessionAbandonMinutes: e.target.value })} placeholder="30" /></Field>
            </div>
            <button className="btn btn-primary" onClick={saveCompanySettings} disabled={saving}>{saving ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> : <Save size={16} />}حفظ السياسات</button>
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <div className="grid-2">
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}><Cpu size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />مزود الذكاء الاصطناعي للاستيراد الذكي</h3>
            {aiError && <Alert kind="error">{aiError}</Alert>}
            <Field label="المزود" hint="«محرك القواعد المحلي» يعمل دون إنترنت أو مفاتيح: يستخرج الأسئلة وينظفها ويصنفها بقواعد حتمية. المزود الخارجي متوافق مع OpenAI (/chat/completions) مع مخرجات JSON مُتحقق منها.">
              <select className="select" value={aiForm.provider} onChange={e => setAiForm({ ...aiForm, provider: e.target.value })}>
                <option value="none">محرك القواعد المحلي (بدون مزود خارجي)</option>
                <option value="openai">OpenAI</option>
                <option value="openai-compatible">مزود متوافق مع OpenAI (Base URL مخصص)</option>
              </select>
            </Field>
            {aiForm.provider !== 'none' && (
              <>
                <div className="form-grid">
                  <Field label="Base URL" required hint="مثال: https://api.openai.com/v1"><input className="input" dir="ltr" value={aiForm.baseUrl} onChange={e => setAiForm({ ...aiForm, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" /></Field>
                  <Field label="اسم النموذج" required><input className="input" dir="ltr" value={aiForm.model} onChange={e => setAiForm({ ...aiForm, model: e.target.value })} placeholder="gpt-4o-mini" /></Field>
                </div>
                <Field label="مفتاح API" hint={ai?.hasApiKey ? 'يوجد مفتاح محفوظ ومشفّر مسبقًا — أدخل مفتاحًا جديدًا فقط لتغييره' : 'يُحفظ المفتاح مشفّرًا (Data Protection) ولا يُعرض مرة أخرى'}>
                  <div className="input-group">
                    <input className="input" dir="ltr" type={showKey ? 'text' : 'password'} value={aiForm.apiKey} onChange={e => setAiForm({ ...aiForm, apiKey: e.target.value })} placeholder={ai?.hasApiKey ? '•••••••• (محفوظ)' : 'sk-...'} autoComplete="off" />
                    <button type="button" className="btn btn-outline btn-sm btn-icon" onClick={() => setShowKey(s => !s)}>{showKey ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  </div>
                </Field>
                <div className="form-grid cols-3">
                  <Field label="Temperature"><input className="input" dir="ltr" type="number" step={0.05} min={0} max={2} value={aiForm.temperature} onChange={e => setAiForm({ ...aiForm, temperature: e.target.value })} /></Field>
                  <Field label="حد الرموز (Max Tokens)"><input className="input" dir="ltr" type="number" min={100} value={aiForm.maxTokens} onChange={e => setAiForm({ ...aiForm, maxTokens: e.target.value })} /></Field>
                  <Field label="المهلة (ثانية)"><input className="input" dir="ltr" type="number" min={5} value={aiForm.timeoutSeconds} onChange={e => setAiForm({ ...aiForm, timeoutSeconds: e.target.value })} /></Field>
                </div>
                <Field label="عدد إعادة المحاولات"><input className="input" dir="ltr" type="number" min={0} max={5} value={aiForm.maxRetries} onChange={e => setAiForm({ ...aiForm, maxRetries: e.target.value })} /></Field>
              </>
            )}
            <div className="col" style={{ gap: 12, marginBottom: 12 }}>
              <Switch checked={aiForm.isEnabled} onChange={v => setAiForm({ ...aiForm, isEnabled: v })} label={aiForm.isEnabled ? 'المزود مفعّل' : 'المزود معطّل (يُستخدم محرك القواعد)'} />
            </div>
            <div className="row-wrap">
              <button className="btn btn-primary" onClick={saveAi} disabled={aiBusy}>{aiBusy ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> : <Save size={16} />}حفظ الإعدادات</button>
              <button className="btn btn-outline" onClick={testAi} disabled={aiBusy}><TestTube2 size={16} />اختبار الاتصال</button>
            </div>
            {aiTest && <div className={`alert ${aiTest.ok ? 'success' : 'warn'} mt-2`}><CheckCircle2 size={16} /><div>{aiTest.message}</div></div>}
          </div>
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>كيف يعمل الاستيراد الذكي؟</h3>
            <ul className="text-sm muted" style={{ paddingInlineStart: 18, lineHeight: 2, margin: 0 }}>
              <li>رفع الملفات مع التحقق من البصمة الفعلية (Magic Bytes) والحجم والنوع.</li>
              <li>استخراج النص والجداول والعناوين مع حفظ الموقع (صفحة/ورقة/مقطع) والاحتفاظ بالنص الأصلي.</li>
              <li>تنظيف المحتوى: إزالة التكرار، تصحيح الصياغة، اكتشاف الأسئلة الناقصة والمكررة.</li>
              <li>اكتشاف الأسئلة والخيارات والأقسام، ثم اقتراح النوع والتصنيف والوسوم والصعوبة مع درجة ثقة.</li>
              <li>الأسئلة منخفضة الثقة تُعلَّم تلقائيًا «تحتاج مراجعة يدوية» ولا تُعتمد تلقائيًا.</li>
              <li>اعتماد بشري إلزامي على 4 مراحل: الأسئلة ← التصنيفات ← الخيارات ← المراجعة النهائية.</li>
              <li>محتوى المستند يُعامل كبيانات غير موثوقة فقط — لا تُنفَّذ تعليماته أبدًا.</li>
            </ul>
            <Alert kind="info">عند تعذر الاتصال بالمزود الخارجي أو إرجاعه JSON غير صالح، يتحول النظام تلقائيًا إلى محرك القواعد المحلي مع تسجيل ذلك في نتيجة المعالجة.</Alert>
          </div>
        </div>
      )}

      {tab === 'info' && (
        <div className="grid-2">
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>معلومات النظام</h3>
            <dl className="kv">
              <dt>المنصة</dt><dd>UniAsk Enterprise — منصة الاختبارات والاستبيانات</dd>
              <dt>الإصدار</dt><dd>1.0.0</dd>
              <dt>الواجهة الخلفية</dt><dd>ASP.NET Core 8 · EF Core 8 · SQL Server · SignalR</dd>
              <dt>الواجهة الأمامية</dt><dd>React 19 · TypeScript · Vite</dd>
              <dt>المستأجر النشط</dt><dd>{company?.name || '—'} <span className="mono text-xs muted">({sessionCompany()})</span></dd>
            </dl>
          </div>
          <div className="card card-pad">
            <h3 style={{ fontSize: '0.95rem', marginBottom: 10 }}>أمان العزل بين الشركات</h3>
            <ul className="text-sm muted" style={{ paddingInlineStart: 18, lineHeight: 2, margin: 0 }}>
              <li>كل سجل مملوك لشركة يرتبط بـ CompanyId مع فلاتر استعلام عامة (Global Query Filters).</li>
              <li>طبقة الحفظ تمنع كتابة أو تعديل سجلات تنتمي لشركة أخرى.</li>
              <li>الأدوار والصلاحيات تُحسب حسب الشركة النشطة (X-Company-Id) — تبديل الشركة يبدّل الصلاحيات.</li>
              <li>الملفات والتقارير والوظائف الخلفية وبث SignalR كلها مقيدة بنطاق الشركة.</li>
              <li>سجل التدقيق والجداول الملحقة (الأحداث، إصدارات الإجابات، سجلات التدقيق) غير قابلة للتعديل.</li>
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

function sessionCompany(): string {
  try { return localStorage.getItem('uniask-company') || '—'; } catch { return '—'; }
}
