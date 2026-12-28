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
        <p>Choose a video in Library and pause on the moment you want to see from a friend’s camera.</p>
        <h3>Listen for a match</h3>
        <p>
          Countershot compares sound with videos your friend allows. In Library, use Manage access on each
          video to choose who can request clips from you.
        </p>
        <h3>Watch both sides</h3>
        <p>
          Only the seconds they approve play alongside your video. Saving a copy takes separate permission.
        </p>
        <p className="cs-muted">
          Illustrative photography from{' '}
          <a href="https://unsplash.com/license" target="_blank" rel="noreferrer">
            Unsplash
          </a>
          .
        </p>
      </dialog>
    </>
  );
}
