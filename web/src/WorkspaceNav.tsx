import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, Wordmark } from './Identity';

export function WorkspaceLink({ id, title, icon, active, count }: {
  id: string;
  title: string;
  icon: Parameters<typeof Icon>[0]['name'];
  active: boolean;
  count?: number | undefined;
}) {
  return (
    <a href={'#' + id} aria-current={active ? 'page' : undefined}>
      <Icon name={icon} />
      <span>{title}</span>
      {!!count && <small aria-hidden="true">{count}</small>}
    </a>
  );
}

export function WorkspaceNav({
  page,
  children,
  footer,
  compact = true,
  actions,
}: {
  page: string;
  children: ReactNode;
  footer: ReactNode;
  compact?: boolean;
  actions?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, []);
  return (
    <aside
      data-open={open}
      data-compact={compact}
      onKeyDown={(e) => {
        if (
          open &&
          e.key === 'Escape' &&
          !e.defaultPrevented &&
          !e.currentTarget.querySelector('dialog[open]')
        ) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      onClick={(e) => {
        const link = (e.target as Element).closest('a');
        if (open && link) {
          setOpen(false);
          if (link.hash === '#' + page) document.querySelector('main')?.focus({ preventScroll: true });
        }
      }}
    >
      <div className="side-logo">
        <a href="#home">
          <Wordmark />
        </a>
        {compact && (
          <button
            className="workspace-menu"
            ref={trigger}
            type="button"
            aria-controls="workspace-navigation"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Close' : 'Menu'}
            <Icon name={open ? 'close' : 'menu'} />
          </button>
        )}
        {actions}
      </div>
      <nav id="workspace-navigation" aria-label="Workspace">
        {children}
      </nav>
      <div className="side-base">{footer}</div>
    </aside>
  );
}
