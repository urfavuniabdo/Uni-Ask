// Platform logo assets. Full lockup for wide surfaces, emblem mark for compact tiles.
export function BrandMark({ className = '' }: { className?: string }) {
  return <img src="/uniask-mark.png" alt="UniAsk" className={`uniask-mark ${className}`.trim()} draggable={false} />;
}

export function BrandLogo({ className = '' }: { className?: string }) {
  return <img src="/uniask-logo.webp" alt="UniAsk — منصة الاستبيانات والاختبارات الذكية" className={`uniask-logo ${className}`.trim()} draggable={false} />;
}
