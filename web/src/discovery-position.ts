import type { RecordingItem } from './Library';
// Tab navigation carries only a version reference and a playhead, never a
// title, question, consent or media URL. The library still supplies the item.
export function resumeVersion(): string | undefined {
  const id = history.state?.discovery?.version;
  if (location.hash === '#discoveries' && typeof id === 'string') return id;
}

export function initialMark(item?: RecordingItem) {
  const ms = history.state?.discovery?.ms;
  if (item && resumeVersion() === item.versionId && Number.isSafeInteger(ms) && ms >= 0 && ms < item.durationMs)
    return ms as number;
  return Math.floor((item?.durationMs ?? 0) / 2);
}

export function rememberMark(version: string, ms: number) {
  if (location.hash !== '#discoveries' || (resumeVersion() === version && history.state.discovery.ms === ms))
    return;
  try {
    history.replaceState({ ...history.state, discovery: { version, ms } }, '');
  } catch {
    // History writes may be unavailable or throttled. Playback still works.
  }
}
