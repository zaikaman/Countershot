import { useEffect, useRef, useState } from 'react';
import { Choices } from './Choices';
import { Icon } from './Identity';
import type { RecordingItem } from './Library';
import { mediaPath, seconds } from './useEvents';
import type { ApiClient } from './client';

// Only fetch previews while their tile is visible, including in a long library.
function Frame({ src, durationMs }: { src: string; durationMs: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // A resize can queue both an exit and a re-entry for the same tile.
    const observer = new IntersectionObserver((entries) => setVisible(!!entries.at(-1)?.isIntersecting));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <span ref={ref} className="cs-choice-frame">
      <Icon name="camera" />
      {visible && (
        <video muted playsInline disablePictureInPicture preload="metadata" aria-hidden="true"
          src={src + '#t=' + Math.min(1, durationMs / 2000)} />
      )}
      <span className="cs-tabular">{seconds(durationMs)}</span>
    </span>
  );
}

export function RecordingChoices({ recordings, item, client, onChange }: {
  recordings: RecordingItem[];
  item: RecordingItem;
  client: ApiClient;
  onChange: (next: RecordingItem) => void;
}) {
  if (recordings.length === 1) {
    return (
      <div className="cs-source">
        <Icon name="camera" />
        <strong>{item.perspectiveLabel}</strong>
        <span className="cs-tabular">{seconds(item.durationMs)}</span>
      </div>
    );
  }
  return (
    <Choices label="Recording" layout="frames" value={item.versionId}
      onChange={(id) => onChange(recordings.find((r) => r.versionId === id)!)}
      options={recordings.map((r) => ({
        value: r.versionId,
        label: (
          <>
            <Frame src={client.url(mediaPath(r))} durationMs={r.durationMs} />
            <span className="cs-choice-name">{r.perspectiveLabel}</span>
          </>
        ),
      }))}
    />
  );
}
