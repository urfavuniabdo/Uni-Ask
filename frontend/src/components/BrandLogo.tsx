// Platform logo assets. Full lockup for wide surfaces, emblem mark for compact tiles.
export function BrandMark({ className = '' }: { className?: string }) {
  return <img src="/unigroup-mark.jpg" alt="Uni-Group" className={`uniask-mark ${className}`.trim()} draggable={false} />;
}

export function BrandLogo({ className = '' }: { className?: string }) {
  return <img src="/unigroup-logo.webp" alt="Uni-Group" className={`uniask-logo ${className}`.trim()} draggable={false} />;
}
