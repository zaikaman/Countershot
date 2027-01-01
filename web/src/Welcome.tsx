import { useRef, useState } from 'react';
import { Icon } from './Identity';
import { photos } from './photos';

export function PhotoStrip() {
  return (
    <div className="cs-photos" aria-hidden="true">
      {photos.map((src) => (
        <div key={src}>
          <img alt="" src={src} draggable={false} />
        </div>
      ))}
    </div>
  );
}

export function Guide() {
  const guide = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="cs-quiet"
        aria-label="How it works"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          guide.current?.showModal();
        }}
      >
        How it works <Icon name="info" />
      </button>
      <dialog className="cs-guide" ref={guide} aria-labelledby="guide-title" onClose={() => setOpen(false)}>
        <div className="cs-section-head">
          <h2 id="guide-title" className="cs-subheading">
            How it works
          </h2>
          <button aria-label="Close" className="cs-quiet" onClick={() => guide.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {open && <PhotoStrip />}
        <h3>Pick a moment</h3>
        <p>Pause your video on a sound both cameras caught.</p>
        <h3>Listen for a match</h3>
        <p>
          Only permitted videos are compared. Choose who can ask for clips in Library.
        </p>
        <h3>Watch both sides</h3>
        <p>
          Only the seconds they approve play alongside your video. Saving a copy takes separate permission.
        </p>
      </dialog>
    </>
  );
}
