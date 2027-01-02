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
  touring = false,
  actions,
}: {
  page: string;
  children: ReactNode;
  footer: ReactNode;
  compact?: boolean;
  touring?: boolean;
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
      data-open={open || touring}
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
            aria-expanded={open || touring}
            onClick={() => setOpen(!open)}
          >
            {open || touring ? 'Close' : 'Menu'}
            <Icon name={open || touring ? 'close' : 'menu'} />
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

function NavGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="side-group" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

export function WorkspaceSections({ page, recordings, eventCount, inboxCount, moment, partner, guest, personal }: {
  page: string;
  recordings: number;
  eventCount?: number | undefined;
  inboxCount: number | undefined;
  moment?: ReactNode;
  partner?: ReactNode;
  guest?: boolean;
  personal?: boolean;
}) {
  const link = (id: string, title: string, icon: Parameters<typeof Icon>[0]['name'], count?: number) => (
    <WorkspaceLink id={id} title={title} icon={icon} active={page === id} count={count} />
  );
  const events = link('events', 'Events', 'events', eventCount);
  const library = link('recordings', 'Library', 'library', recordings);
  const wishes = link('wishes', 'Wishes', 'clock');
  return (
    <>
      <NavGroup label={personal ? 'Your videos' : 'Explore'}>
        {link('home', 'Home', 'home')}
        {personal && library}
        {link('discoveries', 'Discoveries', 'discover')}
        {personal ? <>{wishes}{moment}</> : events}
      </NavGroup>
      {!personal && <NavGroup label="Your videos">{library}{moment}{wishes}</NavGroup>}
      {!guest && (
        <NavGroup label="Sharing">
          {personal && events}
          {link('inbox', 'Inbox', 'inbox', inboxCount)}
          {partner}
        </NavGroup>
      )}
    </>
  );
}
