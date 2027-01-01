import { useEffect, useRef } from 'react';
import { Icon } from './Identity';
import type { RecordingItem } from './Library';
import type { SoloMatch } from '@shared/solo';
import { mediaPath } from './useEvents';

// Seek a separate muted decoder so drawing the ruler never moves the player's
// clock. Leave the tick marks in place if the file is large or decoding fails.
export function Filmstrip({ item }: { item: RecordingItem }) {
  const strip = useRef<HTMLCanvasElement>(null);
  const { durationMs, byteSize } = item;
  const src = mediaPath(item);
  useEffect(() => {
    const canvas = strip.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || byteSize > 32 * 1024 * 1024) return;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const count = Math.max(4, Math.min(12, Math.round(canvas.clientWidth / 62)));
    canvas.width = Math.max(1, canvas.clientWidth * 2);
    canvas.height = Math.max(1, canvas.clientHeight * 2);
    const width = canvas.width / count;
    let i = 0;
    const seek = () => {
      video.currentTime = ((i + .5) * durationMs) / (count * 1000);
    };
    video.onloadedmetadata = seek;
    video.onseeked = () => {
      if (!video.videoWidth || !video.videoHeight) return release();
      const scale = Math.max(width / video.videoWidth, canvas.height / video.videoHeight);
      const w = width / scale;
      const h = canvas.height / scale;
      ctx.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2,
        w, h, i * width, 0, width, canvas.height);
      if (++i < count) seek();
      else release();
    };
    function release() {
      video.onloadedmetadata = video.onseeked = video.onerror = null;
      video.removeAttribute('src');
      video.load();
    }
    video.onerror = release;
    video.src = src;
    return release;
  }, [src, durationMs, byteSize]);
  return <canvas className="cs-marker-range" ref={strip} width="1440" height="108" aria-hidden="true" />;
}

export function MatchPreview({ source, target, match, watch }: {
  source: RecordingItem;
  target: RecordingItem;
  match: SoloMatch;
  watch: (match: SoloMatch) => void;
}) {
  return (
    <button type="button" className="discovery-pair" onClick={() => watch(match)}>
      {[source, target].map((item, i) => (
        <span key={item.versionId}>
          <video muted playsInline preload="metadata" aria-hidden="true"
            src={mediaPath(item) + '#t=' + (match.instantMs + (i ? match.offsetMs : 0)) / 1000} />
          <strong>{item.perspectiveLabel}</strong>
        </span>
      ))}
      <span className="pair-action"><Icon name="play" /> Show both sides</span>
    </button>
  );
}
