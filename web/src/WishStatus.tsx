import { usePeople } from './workspace';
import { wishLabel } from './wish-label';
import { Icon } from './Identity';
import {AgentPlan} from './AgentPlan';
import { FollowUp } from './FollowUp';
import type { RecordingItem } from './Library';
import type { PlaybackPosition } from './RequestMoment';
import type { CaptionCue } from './Captions';
import { SharedPlayer } from './SharedViews';
import type { ApprovedView } from '@shared/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientApiError, type CountershotClient } from './client';

export interface WishSummary {
  strategy?: 'lead' | 'follow' | 'whole';
  release?: ApprovedView;
  wishId: string;
  pairAlias: string;
  sourceVersionId: string;
  startMs: number;
  selectedMs: number;
  endMs: number;
  confirmedQuestion: string;
  keepLooking: boolean;
  nextCheckAt: string | null;
  canSave: boolean;
  billingUnknown: boolean;
  history: { trigger: string; at: string; outcome: string }[];
  state:
    | 'enrolling'
    | 'paused'
    | 'draft'
    | 'searching'
    | 'review'
    | 'miss'
    | 'needs_input'
    | 'incomplete'
    | 'waiting'
    | 'ready'
    | 'closed';
  statusMessage: string;
  safeAction: string | null;
  scopeRevision: number;
  progressRevision: number;
  attemptsUsed: number;
  deadlineAt: string;
  closedAt: string | null;
  updatedAt: string;
}

interface WishStatusProps {
  initial?: {id:string;at:number}|undefined;
  preparedAction?: (wish: WishSummary) => React.ReactNode;
  afterPlayback?: React.ReactNode;
  sessionEnd?: number;
  onItems?: (items: WishSummary[]) => void;
  recordings: RecordingItem[];
  tracks: Record<string, CaptionCue[]>;
  original: React.RefObject<HTMLVideoElement | null>;
  onReturn: (recording: RecordingItem, position: PlaybackPosition) => void;
  client: CountershotClient;
  latestWish: WishSummary | null;
  onAnnounce: (msg: string) => void;
}

export function WishStatus({
  initial,
  preparedAction,
  afterPlayback,
  sessionEnd,
  client,
  latestWish,
  onItems,
  onAnnounce,
  recordings,
  tracks,
  original,
  onReturn,
}: WishStatusProps) {
  const [items, setItems] = useState<WishSummary[]>([]);
  const [loaded,setLoaded] = useState(false);
  const { b, local } = usePeople();
  useEffect(() => onItems?.(items), [items, onItems]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [savedOnly, setSavedOnly] = useState(false);
  const saved = items.filter((w) => w.keepLooking && w.state !== 'closed');
  const loading = useRef<number | null>(null);
  const serial = useRef(0);
  const refresh = useRef<HTMLButtonElement>(null);
  const previous = useRef<Map<string, string>>(new Map());
  const load = useCallback(
    async (background = false) => {
      if (background && loading.current !== null) return;
      const id = ++serial.current;
      loading.current = id;
      try {
        const res = await client.request<{ items: WishSummary[] }>('/api/wishes', { background });
        if (serial.current !== id) return;
        setError(null);
        const label = (w: WishSummary) => wishLabel(w, b, sessionEnd !== undefined);
        const changed = res.data.items.find(
          (w) => previous.current.has(w.wishId) && previous.current.get(w.wishId) !== label(w),
        );
        previous.current = new Map(res.data.items.map((w) => [w.wishId, label(w)]));
        if (changed) onAnnounce(label(changed));
        setItems(res.data.items);
        setLoaded(true);
      } catch {
        if (serial.current !== id) return;
        setItems((previous) => previous.filter((item) => item.state !== 'ready'));
        setError('Could not load your requests right now.');
      } finally {
        if (loading.current === id) loading.current = null;
      }
    },
    [client, onAnnounce, b, sessionEnd],
  );

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => {
      serial.current += 1;
      window.clearTimeout(first);
    };
  }, [load, latestWish]);

  const pending = items.some(
    (w) =>
      w.state === 'enrolling' ||
      (w.keepLooking && w.state !== 'closed') ||
      w.state === 'searching' ||
      w.state === 'review' ||
      w.state === 'ready',
  );
  useEffect(() => {
    if (!pending && !error) return;
    const timer = window.setInterval(() => void load(true), 2000);
    return () => window.clearInterval(timer);
  }, [load, pending, error]);

  async function handleCancel(
    wish: WishSummary,
    action: 'save' | 'check' | 'cancel' = 'cancel',
    deadlineAt?: string,
  ) {
    const { wishId } = wish;
    setError(null);
    setBusyId(wishId);
    try {
      const cancel = action === 'cancel';
      await client.request('/api/wishes/' + encodeURIComponent(wishId) + (cancel ? '' : '/' + action), {
        method: cancel ? 'DELETE' : 'POST',
        ...(!cancel ? { body: deadlineAt ? { deadlineAt } : {} } : {}),
        ifMatch: '"' + wish.scopeRevision + ':' + wish.progressRevision + '"',
      });
      if (cancel) onAnnounce('Request cancelled.');
      await load();
      if (action !== 'check') refresh.current?.focus();
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not update this request. Refresh its status.');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="cs-panel cs-panel--wide" aria-labelledby="wish-status-heading">
      <div className="cs-section-head">
        <h2 id="wish-status-heading" tabIndex={-1} className="cs-subheading">
          {initial?'The first look':'Your requests'}
        </h2>
        <button
          ref={refresh}
          type="button"
          className="cs-button cs-button--secondary cs-button--compact"
          onClick={() => void load()}
        >
          <Icon name="reset" /> Refresh status
        </button>
      </div>

      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      {(!initial || saved.length !== items.length || savedOnly) && (saved.length || savedOnly) ? (
        <button
          type="button"
          className="cs-button cs-button--secondary cs-button--compact"
          aria-pressed={savedOnly}
          onClick={() => setSavedOnly(!savedOnly)}
        >
          {savedOnly ? 'Show all requests' : 'Saved wishes (' + saved.length + ')'}
        </button>
      ) : null}
      {savedOnly && !saved.length ? <p className="cs-note"><Icon name="clock" /> No active saved wishes.</p> : null}
      {!loaded ? (error ? null : <p role="status">Checking your requests…</p>) : items.length === 0 ? (
        <p className="cs-note"><Icon name="outgoing" /> No requests sent yet.</p>
      ) : (
        <ul className="cs-wish-list">
          {(savedOnly ? saved : items).map((w) => {
            const prepared = initial?.id === w.wishId && !!preparedAction;
            const recording = recordings.find((r) => r.versionId === w.sourceVersionId);
            const source = local && <RequestSource recording={recording} wish={w} prepared={prepared} />;
            const details = (
              <>
                {initial?.id === w.wishId && <strong>Prepared sample wish<time className="cs-stamp">{new Date(initial.at).toLocaleTimeString()}</time></strong>}
                {local && !initial && (
                  <p className="request-source">
                    {recording?.perspectiveLabel ?? 'Recording'}<time className="cs-stamp" dateTime={w.updatedAt}>{new Date(w.updatedAt).toLocaleDateString()}</time>
                  </p>
                )}
                <div className="cs-wish-head">
                  <span className="cs-wish-state">{wishLabel(w, b, sessionEnd !== undefined)}</span>
                  <span className="cs-muted cs-tabular">
                    Marked at {(w.selectedMs / 1000).toFixed(1)} s <span className="cs-stamp">Cut {(w.startMs / 1000).toFixed(1)}–{(w.endMs / 1000).toFixed(1)} s</span>
                  </span>
                </div>
                {w.confirmedQuestion ? <p className="cs-hint">{w.confirmedQuestion}</p> : null}
                {w.strategy && (!initial || !w.keepLooking) && <AgentPlan strategy={w.strategy} expanded={w.attemptsUsed>1}/>}
                {local && !prepared && w.state === 'review' && (
                  <p className="cs-hint">
                    {b} can now review the match.
                  </p>
                )}
                {w.billingUnknown ? (
                  <p className="cs-hint">
                    We couldn’t confirm the planning charge. This request won’t be sent again automatically.
                  </p>
                ) : null}
                {w.safeAction && !w.canSave ? (
                  <p className="cs-muted">{w.safeAction.replace(/\bJo\b/g, () => b)}</p>
                ) : null}
                {prepared && !error && preparedAction(w)}
                {w.state === 'ready' && w.release ? (
                  <SharedPlayer
                    key={[
                      w.release.grantAlias,
                      w.release.grantRevision,
                      w.scopeRevision,
                      w.progressRevision,
                      w.sourceVersionId,
                      w.release.startA,
                      w.release.endA,
                    ].join(':')}
                    playOnOpen={sessionEnd !== undefined}
                    afterPlayback={prepared ? afterPlayback : null}
                    fallback={refresh}
                    client={client}
                    wish={w}
                    view={w.release}
                    original={original}
                    onReturn={prepared ? undefined : onReturn}
                    recording={recording}
                    cues={tracks[w.sourceVersionId] ?? []}
                  />
                ) : null}
              </>
            );
            return (
              <li key={w.wishId} className="cs-wish-item">
                {prepared ? (
                  <div className="wedding-wish">
                    {source}
                    <div>{details}</div>
                  </div>
                ) : (
                  <>{source}{details}</>
                )}
                <FollowUp
                  prepared={prepared}
                  sessionEnd={sessionEnd}
                  wish={w}
                  recording={recording}
                  busy={busyId === w.wishId}
                  act={(action, date) => void handleCancel(w, action, date)}
                />
                {w.state !== 'closed' && !w.canSave && (!w.keepLooking || w.state === 'ready') ? (
                  <button
                    type="button"
                    className="cs-button cs-button--secondary cs-button--compact"
                    onClick={() => void handleCancel(w)}
                    disabled={busyId === w.wishId}
                  >
                    Cancel request
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RequestSource({ recording, wish, prepared }: { recording: RecordingItem | undefined; wish: WishSummary; prepared: boolean }) {
  if (!recording || (wish.keepLooking && !prepared)) return null;
  return (
    <video
      className="request-thumb"
      muted
      playsInline
      aria-hidden="true"
      preload="metadata"
      src={
        '/api/recordings/' +
        encodeURIComponent(recording.recordingId) +
        '/media?version=' +
        encodeURIComponent(recording.versionId) +
        '#t=' +
        wish.selectedMs / 1000
      }
    />
  );
}
