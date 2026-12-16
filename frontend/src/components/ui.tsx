import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Info, Inbox, X, XCircle } from 'lucide-react';

// ───────────────────────── Toasts ─────────────────────────
type ToastKind = 'success' | 'error' | 'info';
interface Toast { id: number; kind: ToastKind; text: string; }
const ToastCtx = createContext<{ push: (kind: ToastKind, text: string) => void } | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const idRef = useRef(1);
  const push = useCallback((kind: ToastKind, text: string) => {
    const id = idRef.current++;
    setItems(list => [...list.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems(list => list.filter(t => t.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {items.map(t => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'success' ? <CheckCircle2 /> : t.kind === 'error' ? <XCircle /> : <Info />}
            <span className="grow">{t.text}</span>
            <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setItems(l => l.filter(x => x.id !== t.id))} aria-label="إغلاق"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast outside ToastProvider');
  return {
    success: (t: string) => ctx.push('success', t),
    error: (t: string) => ctx.push('error', t),
    info: (t: string) => ctx.push('info', t),
  };
}

// ───────────────────────── Modal ─────────────────────────
export function Modal({ open, title, icon, onClose, children, footer, size = '' }: {
  open: boolean; title: string; icon?: React.ReactNode; onClose: () => void; children: React.ReactNode;
  footer?: React.ReactNode; size?: '' | 'sm' | 'wide' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${size}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          {icon}
          <span>{title}</span>
          <button className="icon-btn x" onClick={onClose} aria-label="إغلاق"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({ open, title, message, confirmText = 'تأكيد', danger = false, busy = false, onConfirm, onClose }: {
  open: boolean; title: string; message: React.ReactNode; confirmText?: string; danger?: boolean; busy?: boolean;
  onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} size="sm" icon={<AlertCircle size={18} color={danger ? 'var(--red)' : 'var(--brand)'} />}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose} disabled={busy}>إلغاء</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy && <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />} {confirmText}
          </button>
        </>
      }>
      <div style={{ fontSize: '0.9rem', color: 'var(--ink-2)', lineHeight: 1.7 }}>{message}</div>
    </Modal>
  );
}

// ───────────────────────── Basic building blocks ─────────────────────────
export function Spinner({ lg = false }: { lg?: boolean }) { return <span className={`spinner ${lg ? 'lg' : ''}`} />; }
export function PageLoader({ text = 'جاري التحميل...' }: { text?: string }) {
  return <div className="center-box"><Spinner lg /><span>{text}</span></div>;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card card-pad">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton sk-row" />)}
    </div>
  );
}

export function SkeletonCards({ n = 5 }: { n?: number }) {
  return <div className="kpi-grid">{Array.from({ length: n }).map((_, i) => <div key={i} className="skeleton sk-card" />)}</div>;
}

export function EmptyState({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <span className="ico">{icon || <Inbox size={26} />}</span>
      <h4>{title}</h4>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Badge({ color = '', children }: { color?: string; children: React.ReactNode }) {
  return <span className={`badge ${color}`}>{children}</span>;
}

export function KpiCard({ tone = 'blue', icon, label, value, hint, onClick }: {
  tone?: 'blue' | 'green' | 'amber' | 'purple' | 'red' | 'teal'; icon?: React.ReactNode; label: string;
  value: React.ReactNode; hint?: string; onClick?: () => void;
}) {
  return (
    <div className={`kpi ${tone} ${onClick ? 'clickable' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      <div className="kpi-head">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon">{icon}</span>
      </div>
      <span className="kpi-value num">{value}</span>
      {hint && <span className="kpi-hint">{hint}</span>}
    </div>
  );
}

export function Field({ label, required, hint, children, className = '' }: { label?: string; required?: boolean; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`field ${className}`}>
      {label && <label>{label}{required && <span className="req">*</span>}</label>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="track" />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Tabs({ tabs, active, onChange }: { tabs: { key: string; label: string; icon?: React.ReactNode }[]; active: string; onChange: (k: string) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.key} role="tab" aria-selected={active === t.key} className={`tab ${active === t.key ? 'on' : ''}`} onClick={() => onChange(t.key)}>
          {t.icon}{t.label}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  if (total <= pageSize) return null;
  return (
    <div className="pagination">
      <button onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="السابق"><ChevronRight size={16} /></button>
      <span>صفحة <b className="num">{page}</b> من <b className="num">{pages}</b> — إجمالي <b className="num">{total}</b></span>
      <button onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="التالي"><ChevronLeft size={16} /></button>
    </div>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'error' | 'warn' | 'success'; children: React.ReactNode }) {
  return (
    <div className={`alert ${kind}`}>
      {kind === 'error' ? <XCircle /> : kind === 'success' ? <CheckCircle2 /> : kind === 'warn' ? <AlertCircle /> : <Info />}
      <div>{children}</div>
    </div>
  );
}

export function PageHeader({ title, icon, sub, actions, breadcrumb }: {
  title: string; icon?: React.ReactNode; sub?: string; actions?: React.ReactNode; breadcrumb?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="page-head-main">
        {breadcrumb && <div className="breadcrumb">{breadcrumb}</div>}
        <h1>{title}</h1>
        {sub && <div className="page-sub">{sub}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

// ───────────────────────── Copy helper ─────────────────────────
export function CopyButton({ text, label = 'نسخ' }: { text: string; label?: string }) {
  const toast = useToast();
  return (
    <button className="btn btn-outline btn-sm" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); toast.success('تم النسخ إلى الحافظة'); }
      catch { toast.error('تعذر النسخ'); }
    }}>{label}</button>
  );
}
