import { useId, useState, type ReactNode, type Ref } from 'react';
import { Icon } from './Identity';
import './activity.css';

function openDialog(node: HTMLDialogElement | null) {
  if (node && !node.open) node.showModal();
}

export function ActivityDialog({
  label, title = label, icon = 'clock', triggerRef, onClose, children,
}: {
  label: string;
  title?: string;
  icon?: 'clock' | 'partner' | 'info' | 'folder';
  triggerRef?: Ref<HTMLButtonElement>;
  onClose?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const heading = useId();
  return (
    <>
      <button type="button" className="activity-trigger" aria-haspopup="dialog"
        ref={triggerRef} onClick={() => setOpen(true)}>
        <Icon name={icon} /> {label}
      </button>
      {open && (
        <dialog className="activity-dialog" aria-labelledby={heading} ref={openDialog}
          onClose={() => {
            setOpen(false);
            onClose?.();
          }}>
          <header>
            <h2 id={heading}>{title}</h2>
            <button type="button" className="cs-quiet" aria-label="Close"
              onClick={(e) => e.currentTarget.closest('dialog')!.close()}>
              <Icon name="close" />
            </button>
          </header>
          <div className="activity-body">{children}</div>
        </dialog>
      )}
    </>
  );
}
