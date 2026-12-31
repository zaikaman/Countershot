import type { DatabaseSync } from 'node:sqlite';
import type { SelectionBounds } from '../../shared/timing.js';
import { extractPcmWindow } from '../media/audio.js';
import { rankAuthorizedWindows } from './policy.js';
import { planSearch, type Strategy } from './planner.js';
import type { ModelSetup } from './model.js';

export async function planSelection(
  db: DatabaseSync,
  model: ModelSetup,
  operation: string,
  question: string,
  full: SelectionBounds,
  file: string,
  current: () => boolean,
) {
  const { startMs, endMs, instantMs } = full;
  if (!current()) throw Error('Search ended');
  const pcm = await extractPcmWindow(file, startMs, endMs);
  const windows = rankAuthorizedWindows(
    pcm.samples,
    pcm.sampleRateHz,
    0,
    endMs - startMs,
    instantMs - startMs,
  ).sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs));
  const [selected] = await planSearch(db, model, operation, 1, question, windows, current);
  if (!selected || !current()) throw Error('Search ended');
  const strategy: Strategy = selected === windows[0] ? 'whole' : selected.startMs === 0 ? 'lead' : 'follow';
  const window =
    strategy === 'whole'
      ? full
      : { startMs: startMs + selected.startMs, endMs: startMs + selected.endMs, instantMs };
  return { window, strategy };
}
