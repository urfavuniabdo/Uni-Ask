import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, ExternalLink, KeyRound, Link2, RefreshCw, UserRound } from 'lucide-react';
import { formsApi } from '../services/endpoints';
import { Alert, CopyButton, Field, SkeletonRows, useToast } from './ui';
import type { FormShareDto } from '../types';

/**
 * Share & statistics panel for one form:
 * public participation link, public stats link, and the dedicated viewer login
 * (see stats + responses of this form only). All values are stored and shown again anytime.
 */
export default function SharePanel({ formId, published }: { formId: string; published?: boolean }) {
  const toast = useToast();
  const [share, setShare] = useState<FormShareDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setShare(await formsApi.share(formId)); }
    catch (e: any) { setError(e?.message || 'فشل تحميل بيانات المشاركة'); }
    finally { setLoading(false); }
  }, [formId]);

  useEffect(() => { load(); }, [load]);

  const resetPassword = async () => {
    setBusy(true);
    try {
      const fresh = await formsApi.resetSharePassword(formId);
      setShare(fresh);
      toast.success('تم توليد كلمة مرور جديدة لمشرف الإحصائيات');
    } catch (e: any) { toast.error(e?.message || 'فشل تغيير كلمة المرور'); }
    finally { setBusy(false); }
  };

  if (loading) return <SkeletonRows rows={4} />;
  if (error || !share) return <Alert kind="error">{error || 'تعذر تحميل بيانات المشاركة'}</Alert>;

  const origin = window.location.origin;
  const publicUrl = `${origin}/forms/${share.publicToken}`;
  const statsUrl = `${origin}/stats/${share.statsToken}`;

  return (
    <div className="col" style={{ gap: 14 }}>
      {published === false && <Alert kind="warn">النموذج غير منشور بعد — رابط المشاركة يعمل فقط بعد النشر. رابط الإحصائيات وبيانات الدخول جاهزان الآن.</Alert>}

      <div className="card card-pad">
        <h3 style={{ fontSize: '0.95rem', marginBottom: 4 }}><Link2 size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />رابط المشاركة (للمشاركين)</h3>
        <p className="text-xs muted mb-2">رابط عام لا يحتاج إلى حساب. شاركه مع المشاركين في الاختبار أو الاستبيان.</p>
        <div className="input-group">
          <input className="input" dir="ltr" readOnly value={publicUrl} onClick={e => (e.target as HTMLInputElement).select()} />
          <CopyButton text={publicUrl} label="نسخ الرابط" />
          <button className="btn btn-outline btn-sm" onClick={() => window.open(publicUrl, '_blank')}><ExternalLink size={14} />فتح</button>
        </div>
      </div>

      <div className="card card-pad">
        <h3 style={{ fontSize: '0.95rem', marginBottom: 4 }}><BarChart3 size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />رابط الإحصائيات (لهذا النموذج فقط)</h3>
        <p className="text-xs muted mb-2">يفتح صفحة إحصائيات هذا النموذج فقط، ويطلب اسم المستخدم وكلمة المرور الخاصة بمشرف الإحصائيات الظاهرين بالأسفل. يمكن إرساله في أي وقت.</p>
        <div className="input-group">
          <input className="input" dir="ltr" readOnly value={statsUrl} onClick={e => (e.target as HTMLInputElement).select()} />
          <CopyButton text={statsUrl} label="نسخ الرابط" />
          <button className="btn btn-outline btn-sm" onClick={() => window.open(statsUrl, '_blank')}><ExternalLink size={14} />فتح</button>
        </div>
      </div>

      <div className="card card-pad">
        <h3 style={{ fontSize: '0.95rem', marginBottom: 4 }}><KeyRound size={16} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />حساب مشرف الإحصائيات (لهذا النموذج فقط)</h3>
        <p className="text-xs muted mb-2">يدخل صاحب الحساب من صفحة تسجيل الدخول العادية ويشاهد إحصائيات وردود هذا النموذج فقط — لا يرى أي نماذج أخرى.</p>
        <div className="form-grid">
          <Field label="اسم المستخدم">
            <div className="input-group">
              <input className="input" dir="ltr" readOnly value={share.viewerUsername || ''} onClick={e => (e.target as HTMLInputElement).select()} />
              <CopyButton text={share.viewerUsername || ''} label="نسخ" />
            </div>
          </Field>
          <Field label="كلمة المرور">
            <div className="input-group">
              <input className="input" dir="ltr" readOnly value={share.viewerPassword || ''} onClick={e => (e.target as HTMLInputElement).select()} />
              <CopyButton text={share.viewerPassword || ''} label="نسخ" />
            </div>
          </Field>
        </div>
        <div className="row-wrap mt-2">
          <button className="btn btn-outline-brand btn-sm" onClick={resetPassword} disabled={busy}>
            {busy ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> : <RefreshCw size={14} />}توليد كلمة مرور جديدة
          </button>
          <span className="text-xs muted"><UserRound size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 3 }} />رابط الدخول: {origin}/login</span>
        </div>
      </div>
    </div>
  );
}
