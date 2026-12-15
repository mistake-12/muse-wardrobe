import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface MuseSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  fullHeight?: boolean;
  onClose: () => void;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function MuseSheet({
  open,
  title,
  subtitle,
  fullHeight = false,
  onClose,
  headerAction,
  children,
}: MuseSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div
      className="m2-overlay-layer m2-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`m2-overlay-sheet${fullHeight ? ' full' : ''}`}>
        <div className="m2-overlay-handle" aria-hidden="true" />
        <header className="m2-overlay-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <small>{subtitle}</small>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {headerAction}
            <button
              type="button"
              className="m2-icon-btn"
              aria-label={`关闭${title}`}
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="m2-overlay-body">{children}</div>
      </div>
    </div>
  );

  const portalTarget = typeof document !== 'undefined' ? document.querySelector('.phone') : null;
  return portalTarget ? createPortal(content, portalTarget) : content;
}
