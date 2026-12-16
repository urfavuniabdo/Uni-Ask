import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export default function Forbidden() {
  const navigate = useNavigate();
  return (
    <div className="card card-pad" style={{ maxWidth: 520, margin: '60px auto', textAlign: 'center' }}>
      <div className="empty">
        <span className="ico" style={{ background: 'var(--red-soft)', color: 'var(--red)' }}><ShieldAlert size={26} /></span>
        <h4>ليست لديك صلاحية للوصول إلى هذه الصفحة</h4>
        <p>تتطلب هذه الصفحة صلاحية لا يمتلكها دورك الحالي في مساحة العمل النشطة. يمكنك الرجوع إلى لوحة التحكم أو طلب الصلاحية من مدير الشركة.</p>
        <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>العودة إلى لوحة التحكم</button>
      </div>
    </div>
  );
}
