import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BarChart3, CheckCircle2, Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../state/AuthContext';
import { Alert } from '../components/ui';
import { BrandLogo } from '../components/BrandLogo';

export default function Login() {
  const { login, theme, toggleTheme, user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const homeFor = (u: { restrictedFormId?: string | null } | null) => (u?.restrictedFormId ? '/my-stats' : '/dashboard');

  React.useEffect(() => {
    if (user) navigate(homeFor(user), { replace: true });
  }, [user, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError('يرجى إدخال البريد الإلكتروني أو اسم المستخدم وكلمة المرور'); return; }
    setBusy(true); setError('');
    try {
      const me = await login(email, password);
      navigate(homeFor(me), { replace: true });
    } catch (err: any) {
      setError(err?.message || 'فشل تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-split">
      <section className="auth-showcase">
        <div className="auth-showcase-top">
          <span className="auth-showcase-brand"><span className="auth-logo-plate"><BrandLogo /></span></span>
          <span className="auth-showcase-tag">منصة المؤسسات</span>
        </div>
        <div className="auth-showcase-copy">
          <span className="auth-eyebrow">الاستبيانات والاختبارات الذكية</span>
          <h1>افهم مؤسستك<br />بقرارات أوضح.</h1>
          <p>ابنِ الاختبارات والاستبيانات، اجمع الردود لحظة بلحظة، وحوّل النتائج إلى رؤى قابلة للتنفيذ — كل ذلك في مساحة عمل واحدة آمنة.</p>
        </div>
        <div className="auth-showcase-grid">
          <div><BarChart3 size={17} /><b>تحليلات فورية</b><span>نسب الإكمال، متوسطات الأداء والاتجاهات اليومية.</span></div>
          <div><ShieldCheck size={17} /><b>عزل كامل للبيانات</b><span>صلاحيات دقيقة لكل شركة وإدارة ودور.</span></div>
          <div><CheckCircle2 size={17} /><b>روابط مشاركة آمنة</b><span>استبيانات عامة ومحاولة واحدة لكل مشارك.</span></div>
        </div>

      </section>

      <section className="auth-panel">
        <div className="auth-panel-top">
          <span className="auth-mobile-brand"><span className="auth-logo-plate"><BrandLogo /></span></span>
          <button className="icon-btn" onClick={toggleTheme} aria-label="تبديل الوضع" title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
        <div className="auth-form-wrap">
          <div className="auth-heading">
            <span className="auth-kicker">تسجيل الدخول</span>
            <h2>مرحبًا بعودتك</h2>
            <p>أدخل بياناتك للوصول إلى مساحة عملك.</p>
          </div>
          {error && <Alert kind="error">{error}</Alert>}
          <form onSubmit={submit} className="auth-form">
            <div className="field">
              <label>البريد الإلكتروني أو اسم المستخدم</label>
              <div className="auth-input">
                <Mail size={16} />
                <input className="input" type="text" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@company.com أو form-xxxx" autoComplete="username" dir="ltr" />
              </div>
            </div>
            <div className="field">
              <label>كلمة المرور</label>
              <div className="auth-input">
                <Lock size={16} />
                <input className="input" type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" dir="ltr" />
                <button type="button" className="auth-eye" onClick={() => setShow(s => !s)} aria-label="إظهار كلمة المرور">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
            </div>
            <button className="btn btn-primary btn-lg w-100 auth-submit" type="submit" disabled={busy}>
              {busy ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : null}
              <span>دخول إلى مساحة العمل</span>
              {!busy && <ArrowLeft size={17} />}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
