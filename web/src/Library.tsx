import { usePeople, type Profile, type Friend } from './workspace';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Captions, type CaptionCue } from './Captions';
import { Icon } from './Identity';
import {BoxCollection} from './BoxCollection';
import {BoxHistory} from './BoxHistory';
import { ClientApiError, type CountershotClient } from './client';

export interface RecordingItem {
  fromBox?: true;
  visualOnly?: true;
  friends?: string[];
  revision?: number;
  recordingId: string;
  versionId: string;
  collectionAlias: string;
  perspectiveLabel: string;
  byteSize: number;
  sha256: string;
  durationMs: number;
  displayWidth: number;
  displayHeight: number;
  rotationDeg: number;
  createdAt: string;
}

interface LibraryProps {
  boxDiscovery?:boolean;
  boxFilms?:boolean;
  eventCount?: number;
  profile: Profile | null;
  client: CountershotClient;
  role: 'a' | 'b';
  collectionAlias: string;
  selectedId: string | null;
  onSelect: (rec: RecordingItem) => void;
  onRecordingsChange: (items: RecordingItem[] | null) => void;
  onCuesChange: (version: string, cues: CaptionCue[]) => void;
  onAnnounce: (msg: string) => void;
}

const EXCLUSIVE_MAX_BYTES = 31_457_280;

function formatDuration(ms: number): string {
  const s = ms / 1000;
  return `${s.toFixed(1)} s`;
}

function FriendPicker({
  friends,
  selected,
  onChange,
  disabled,
}: {
  friends: Friend[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="video-friends" disabled={disabled}>
      <legend>Which partners can request clips?</legend>
      <p className="cs-hint">
        You approve each clip. Event searches are separate.
      </p>
      {friends.length ? (
        <div className="friend-choices">
          {friends.map((f) => (
            <label key={f.id}>
              <input
                type="checkbox"
                checked={selected.includes(f.id)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...selected, f.id] : selected.filter((id) => id !== f.id))
                }
              />
              <span className="friend-initial" aria-hidden="true">
                {Array.from(f.partner!)[0]}
              </span>
              <span>
                <strong>{f.partner}</strong>
                <small>@{f.handle}</small>
              </span>
              <span className="friend-check" aria-hidden="true">
                <Icon name="check" />
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="cs-hint">Invite a friend in Partners to give them access later.</p>
      )}
      <div className="friend-selection">
        <span>
          <Icon name={selected.length ? 'partner' : 'lock'} />
          {selected.length ? selected.length + ' selected' : 'No partners selected'}
        </span>
        {!!selected.length && (
          <button className="cs-quiet" type="button" onClick={() => onChange([])}>
            Clear all
          </button>
        )}
      </div>
    </fieldset>
  );
}
export function Library({
  boxDiscovery,
  boxFilms,
  profile,
  client,
  role,
  collectionAlias,
  selectedId,
  onSelect,
  onRecordingsChange,
  onAnnounce,
  onCuesChange,
  eventCount,
}: LibraryProps) {
  const { local } = usePeople();
  const [boxRevision,refreshBox]=useState(0);
  const friends = profile?.spaces.filter((s) => s.partner && s.handle) ?? [];
  const [uploadFriends, setUploadFriends] = useState<string[]>([]);
  const [editing, setEditing] = useState<RecordingItem | null>(null);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [accessError, setAccessError] = useState('');
  const accessDialog = useRef<HTMLDialogElement>(null);
  async function saveAccess() {
    if (!editing || saving) return;
    setSaving(true);
    setAccessError('');
    try {
      const { data } = await client.request<RecordingItem>(
        '/api/recordings/' + encodeURIComponent(editing.recordingId) + '/access',
        {
          method: 'PUT',
          ifMatch: '"' + editing.versionId + ':' + editing.revision + '"',
          body: { friends: selectedFriends },
        },
      );
      const next = items.map((item) => (item.versionId === data.versionId ? data : item));
      setItems(next);
      onRecordingsChange(next);
      accessDialog.current?.close();
      onAnnounce('Updated who can request clips from ' + data.perspectiveLabel + '.');
    } catch (e) {
      setAccessError(
        e instanceof ClientApiError ? e.message + ' ' + e.action : 'Could not save permissions. Try again.',
      );
    } finally {
      setSaving(false);
    }
  }
  const [items, setItems] = useState<RecordingItem[]>([]);
  const [perspective, setPerspective] = useState(role === 'a' ? "Alex's camera" : 'Contributor camera');
  const [removing, setRemoving] = useState<RecordingItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const confirm = useRef<HTMLDialogElement>(null);
  async function remove() {
    if (!removing || uploading || deleting) return;
    setDeleting(true);
    try {
      await client.request('/api/recordings/' + encodeURIComponent(removing.recordingId), {
        method: 'DELETE',
        ifMatch: '"' + removing.versionId + '"',
      });
      const next = items.filter((i) => i.versionId !== removing.versionId);
      setFilter('');
      setItems(next);
      onRecordingsChange(next);
      onAnnounce('Deleted ' + removing.perspectiveLabel + '.');
      confirm.current?.close();
      requestAnimationFrame(() => fileRef.current?.focus());
    } catch (err) {
      setRemoveError(
        err instanceof ClientApiError
          ? err.message + ' ' + err.action
          : 'Couldn’t confirm deletion. Refresh to check your library.',
      );
    } finally {
      setDeleting(false);
    }
  }
  const [filter, setFilter] = useState('');
  const [dragging, setDragging] = useState(false);
  const usedBytes = items.reduce((n, v) => n + v.byteSize, 0);
  const filtered = items.filter((item) =>
    item.perspectiveLabel.toLocaleLowerCase().includes(filter.toLocaleLowerCase().trim()),
  );
  type UploadRow = {
    file: File;
    key: string;
    title: string;
    bytes: number;
    state: 'ready' | 'uploading' | 'saved' | 'failed' | 'skipped' | 'invalid';
    reason?: string;
    audience?: string[];
    visualOnly?: true;
  };
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = useRef<AbortController | null>(null);
  const stopped = useRef(false);
  const mounted = useRef(false);
  const sending = useRef(false);
  // An upload can outlast an inbox refresh or a partner disconnect.
  const selectCurrent = useRef(onSelect);
  useLayoutEffect(() => { selectCurrent.current = onSelect; }, [onSelect]);
  const selectedIdRef = useRef(selectedId);
  useLayoutEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);
  const skipped = useRef(new Set<string>());
  const fileRef = useRef<HTMLInputElement | null>(null);
  const ready = rows.filter((r) => r.state === 'ready');
  const count = rows.filter((r) => r.state === 'saved').length;
  const batchComplete = !uploading && count > 0 && ready.length === 0;
  const batch = rows.length > 1;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopped.current = true;
      upload.current?.abort();
    };
  }, []);
  function pick(files: FileList | null) {
    if (!files?.length || sending.current) return;
    setError(null);
    setUploadFriends([]);
    skipped.current.clear();
    setRows(
      Array.from(files, (file): UploadRow => {
        const reason =
          file.size >= EXCLUSIVE_MAX_BYTES
            ? 'Choose a video under 30 MiB.'
            : !file.size
              ? 'This file is empty.'
              : !/\.mp4$/i.test(file.name) && file.type !== 'video/mp4'
                ? 'Unsupported format. Only H.264 MP4 videos under 30 MiB are supported.'
                : '';
        const title = local
          ? Array.from(file.name.replace(/\.mp4$/i, ''))
              .slice(0, 80)
              .join('')
          : role === 'a'
            ? "Alex's camera"
            : 'Contributor camera';
        return {
          file,
          title,
          key: crypto.randomUUID(),
          state: reason ? 'invalid' : 'ready',
          bytes: 0,
          reason,
        };
      }),
    );
    if (fileRef.current) fileRef.current.value = '';
  }
  function update(key: string, changes: Partial<UploadRow>) {
    if (mounted.current) setRows((old) => old.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  }
  function cancel(row: UploadRow) {
    skipped.current.add(row.key);
    if (row.state === 'uploading') upload.current?.abort();
    else update(row.key, { state: 'skipped', reason: 'Skipped before upload.' });
  }
  async function send(list: UploadRow[]) {
    if (sending.current || !list.length) return;
    sending.current = true;
    stopped.current = false;
    setUploading(true);
    setError(null);
    let added = 0;
    let current = items;
    for (const row of list) {
      if (stopped.current || !mounted.current) break;
      if (skipped.current.has(row.key) && list.length > 1) continue;
      skipped.current.delete(row.key);
      const controller = new AbortController();
      upload.current = controller;
      const audience = row.audience ?? [...uploadFriends];
      update(row.key, { state: 'uploading', bytes: 0, reason: '', audience });
      try {
        const item = await client.uploadVideo<RecordingItem>(
          row.file,
          {
            collection: collectionAlias || (role === 'a' ? 'alex-local' : 'jo-local'),
            friends: audience,
            label: (local ? row.title : perspective).trim() || 'My camera',
            key: row.key,
          },
          controller.signal,
          (bytes) => update(row.key, { bytes }),
        );
        if (!mounted.current) return;
        const next = [item, ...current.filter((v) => v.recordingId !== item.recordingId)];
        current = next;
        setItems(next);
        setFilter('');
        onRecordingsChange(next);
        added++;
        update(row.key, { state: 'saved', bytes: row.file.size, ...(item.visualOnly ? { visualOnly: true, audience: [] } : {}) });
        if (!batch) {
          setRows([]);
          if (!local || location.hash === '#recordings') openRecording(item);
          onAnnounce('Added ' + item.perspectiveLabel + '.');
        }
      } catch (err) {
        if (!mounted.current) return;
        const failure = err instanceof ClientApiError ? err : null;
        if (failure && [401, 403, 429].includes(failure.status)) stopped.current = true;
        const reason = controller.signal.aborted
          ? 'Stopped. Retry to check whether it was saved.'
          : failure
            ? /^(ffmpeg|ffprobe) exited with status /i.test(failure.message)
              ? 'Couldn’t read this video. Try exporting it again as an H.264 MP4.'
              : failure.message + ' ' + failure.action
            : 'Connection interrupted. Retry to check whether it was saved.';
        const invalid =
          failure && [409, 413, 422].includes(failure.status) && !failure.message.includes('128 MiB');
        update(row.key, { state: invalid ? 'invalid' : 'failed', reason });
      } finally {
        upload.current = null;
      }
    }
    sending.current = false;
    if (!mounted.current) return;
    setUploading(false);
    if (batch) onAnnounce(added === 1 ? 'Added one video.' : added + ' videos added.');
  }

  function openRecording(item: RecordingItem) {
    selectCurrent.current(item);
    if (local || role === 'a') {
      requestAnimationFrame(() => {
        const heading = document.getElementById('request-heading');
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: 'start' });
      });
    }
  }

  useEffect(() => {
    let active = true;
    client
      .request<{ items: RecordingItem[] }>('/api/recordings')
      .then((res) => {
        if (!active || sending.current) return;
        setItems(res.data.items);
        onRecordingsChange(res.data.items);
        if (!local && res.data.items.length > 0 && !selectedIdRef.current) {
          selectCurrent.current(res.data.items[0]!);
        }
      })
      .catch(() => {
        if (active && !sending.current) {
          setError('Could not load your recordings.');
          onRecordingsChange(null);
        }
      });
    return () => {
      active = false;
    };
  }, [client, onRecordingsChange, local, boxRevision, uploading]);

  return (
    <section className="cs-panel cs-panel--wide" aria-labelledby="library-heading">
      <div className="library-head">
        <div>
          <h2 id="library-heading" className="cs-subheading">
            {local ? 'Your library' : 'Your recordings'}
          </h2>
          <p className="library-privacy"><Icon name="lock" /> Your originals stay private</p>
        </div>
        {local && (
          <div className="library-space">
            <span><strong>{(usedBytes / 1048576).toFixed(1)}</strong> of 128 MiB used</span>
            <meter max={128 * 1048576} value={usedBytes} aria-label="Library storage used" />
          </div>
        )}
      </div>
      {local && (profile?.guest ? !batchComplete : eventCount !== 0) && (
        <p className="cs-note">
          <Icon name="events" />
          <span>
            {profile?.guest && 'Only the videos you select enter your event library. '}
            {eventCount !== 0 && <>Event searches use sound. <a href="#events">View events</a></>}
          </span>
        </p>
      )}
      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      <form
        className="cs-upload-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(ready);
        }}
      >
        {!local && (
          <label className="cs-field">
            Perspective label
            <input
              className="cs-input"
              maxLength={80}
              disabled={uploading || !!rows[0]?.audience}
              value={perspective}
              onChange={(e) => setPerspective(e.target.value)}
            />
          </label>
        )}
        <label
          className={'drop-video' + (dragging ? ' dragging' : '') + (rows.length ? ' compact-picker' : '')}
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!local && e.dataTransfer.files.length !== 1) {
              setError('Choose one MP4.');
              return;
            }
            pick(e.dataTransfer.files);
          }}
        >
          <Icon name="outgoing" />
          <strong>
            {rows.length
              ? 'Choose different ' + (local ? 'videos' : 'video')
              : local
                ? 'Choose videos'
                : 'Choose a video'}
          </strong>
          {!rows.length && (
            <span>
              {local ? 'H.264 MP4 under 30 MiB each with AAC for sound' : 'Normal-speed MP4 under 30 MiB with H.264 and AAC'}
              {profile?.guest && <><br />MOV/HEVC are not supported yet.</>}
            </span>
          )}
          <input
            ref={fileRef}
            type="file"
            aria-label="Recording file (MP4)"
            disabled={uploading}
            accept="video/mp4,.mp4"
            multiple={local}
            onChange={(e) => pick(e.target.files)}
          />
        </label>
        {!!rows.length && (
          <>
            <div className="queue-summary">
              <strong role="status">
                {count || uploading
                  ? count + ' of ' + rows.length + ' added'
                  : batch
                    ? rows.length + ' videos selected'
                    : 'Selected video'}
              </strong>
              <button
                type="button"
                className="cs-quiet"
                onClick={() => {
                  if (uploading) {
                    stopped.current = true;
                    upload.current?.abort();
                  } else {
                    setRows([]);
                    fileRef.current?.focus();
                  }
                }}
              >
                {uploading
                  ? batch
                    ? 'Stop batch'
                    : 'Cancel upload'
                  : count === rows.length
                    ? 'Done'
                    : 'Clear selection'}
              </button>
            </div>
            {!!ready.length && !uploading && (
              <p className="cs-hint">Only add videos you have permission to upload.</p>
            )}
            <ol className="upload-queue">
              {rows.map((row, i) => (
                <li key={row.key}>
                  <div className="queue-name">
                    <strong>{row.file.name}</strong>
                    <span>{row.file.size < 1024 ? row.file.size + ' B'
                      : row.file.size < 1048576 ? Math.ceil(row.file.size / 1024) + ' KiB'
                      : (row.file.size / 1048576).toFixed(1) + ' MiB'}</span>
                  </div>
                  {local && row.state === 'ready' && !uploading && (
                    <label className="cs-field">
                      {'Video title' + (batch ? ' ' + (i + 1) : '')}
                      <input
                        className="cs-input"
                        maxLength={80}
                        value={row.title}
                        onChange={(e) => update(row.key, { title: e.target.value })}
                      />
                    </label>
                  )}
                  <div className="queue-action">
                    {row.state === 'uploading' ? (
                      <div className="queue-progress">
                        <progress
                          aria-label={'Sending ' + row.file.name}
                          max={row.file.size}
                          value={row.bytes}
                        />
                        <span>
                          {row.bytes === row.file.size
                            ? 'Checking video…'
                            : Math.floor((100 * row.bytes) / row.file.size) + '% sent'}
                        </span>
                      </div>
                    ) : row.state === 'saved' ? (
                      <span>
                        <Icon name="check" /> {row.visualOnly ? 'Added privately without audio' : 'Added to library'}
                      </span>
                    ) : row.reason ? (
                      <span role="alert"><Icon name="info" /> {row.reason}</span>
                    ) : uploading ? (
                      <span>Waiting</span>
                    ) : null}
                    {uploading && batch && ['ready', 'uploading'].includes(row.state) && (
                      <button type="button" className="cs-quiet" onClick={() => cancel(row)}>
                        {row.state === 'uploading' ? 'Cancel' : 'Skip'}
                      </button>
                    )}
                    {!uploading && (row.state === 'failed' || row.state === 'skipped') && (
                      <button type="button" className="cs-quiet" onClick={() => void send([row])}>
                        Retry
                      </button>
                    )}
                    {!uploading && row.state !== 'saved' && batch && (
                      <button
                        type="button"
                        className="cs-quiet"
                        onClick={() => setRows((old) => old.filter((r) => r.key !== row.key))}
                      >
                        Remove from list
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {!!ready.length && !uploading && (
              <>
                {local && !!friends.length && (
                  <FriendPicker
                    friends={friends}
                    selected={uploadFriends}
                    onChange={setUploadFriends}
                    disabled={uploading}
                  />
                )}
                <div className="upload-submit">
                  <button type="submit" className="cs-button cs-button--primary" disabled={deleting}>
                    <Icon name="plus" />
                    {ready.length === 1 ? 'Add recording' : 'Add ' + ready.length + ' recordings'}
                  </button>
                  {local && !profile?.guest && (
                    <small>
                      {uploadFriends.length ? 'Partners can request videos with sound only' : eventCount===0?'Only you':'No direct requests'}
                    </small>
                  )}
                </div>
              </>
            )}
            {batchComplete && (
              <a className="cs-button cs-button--primary" href={profile?.guest?'#events':'#discoveries'}>
                {profile?.guest?'View events':'Explore discoveries'}
              </a>
            )}
          </>
        )}
      </form>

      {boxDiscovery && local && !profile?.guest && (
        <BoxCollection client={client} count={items.length} changed={() => refreshBox(i => i + 1)} />
      )}
      {boxFilms && <BoxHistory client={client} />}
      {local && items.length > 1 && (
        <input
          className="cs-input library-search"
          type="search"
          aria-label="Search recordings"
          placeholder="Search by video title"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {items.length > 0 && !filtered.length && <p className="cs-hint">No recordings match that title.</p>}
      {items.length > 0 && (
        <ul className="cs-recording-list">
          {filtered.map((item) => {
            const active = item.recordingId === selectedId;
            return (
              <li key={item.versionId} className={`cs-recording-item ${active ? 'is-selected' : ''}`}>
                <div className="cs-recording-row">
                  <button
                    type="button"
                    className="cs-recording-select"
                    onClick={() => openRecording(item)}
                    aria-pressed={active}
                  >
                    <span className="cs-recording-title">
                      {local ? (
                        <video
                          aria-hidden="true"
                          muted
                          playsInline
                          preload="metadata"
                          src={
                            '/api/recordings/' +
                            encodeURIComponent(item.recordingId) +
                            '/media?version=' +
                            encodeURIComponent(item.versionId) +
                            '#t=0.2'
                          }
                        />
                      ) : (
                        <Icon name={active ? 'check' : 'camera'} />
                      )}
                      <span>
                        {item.perspectiveLabel}
                        <span className="cs-muted cs-tabular cs-metadata">
                          <span>{formatDuration(item.durationMs)}</span>
                          <span>{item.displayWidth}×{item.displayHeight}</span>
                          {item.fromBox && <span>From Box</span>}
                        </span>
                      </span>
                    </span>
                    {local && (
                      <span className="cs-button cs-button--compact recording-action">{item.visualOnly ? 'Watch video' : 'Find a moment'}</span>
                    )}
                  </button>
                </div>
                {item.visualOnly && <p className="cs-hint">Private video without audio</p>}
                {local && !profile?.guest && !item.visualOnly && (
                  <button
                    type="button"
                    className="video-access"
                    aria-haspopup="dialog"
                    disabled={uploading || deleting}
                    onClick={() => {
                      setAccessError('');
                      setEditing(item);
                      setSelectedFriends(item.friends ?? []);
                      accessDialog.current?.showModal();
                    }}
                  >
                    <Icon name={item.friends?.length ? 'partner' : 'lock'} />
                    <span>
                      {item.friends?.length
                        ? friends
                            .filter((f) => item.friends!.includes(f.id))
                            .map((f) => f.partner)
                            .join(', ') + ' can request clips'
                        : eventCount===0?'Only you':'No direct requests'}
                    </span>
                    <strong>Manage access</strong>
                  </button>
                )}
                <Captions
                  client={client}
                  title={item.perspectiveLabel}
                  onCuesChange={onCuesChange}
                  recordingId={item.recordingId}
                  versionId={item.versionId}
                  durationMs={item.durationMs}
                />
                {local && (
                  <button
                    type="button"
                    className="remove-recording cs-quiet"
                    aria-haspopup="dialog"
                    disabled={uploading}
                    onClick={() => {
                      setRemoveError('');
                      setRemoving(item);
                      confirm.current?.showModal();
                    }}
                  >
                    Delete video
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {local && (
        <dialog
          ref={accessDialog}
          className="video-access-dialog"
          aria-labelledby="access-title"
          onCancel={(e) => {
            if (saving) e.preventDefault();
          }}
          onClose={() => setEditing(null)}
        >
          <h2 className="cs-subheading" id="access-title">
            {editing?.perspectiveLabel}
          </h2>
          <FriendPicker
            friends={friends}
            selected={selectedFriends}
            onChange={setSelectedFriends}
            disabled={saving}
          />
          {editing?.friends?.some((id) => !selectedFriends.includes(id)) && (
            <p className="cs-status-warm" role="status">
              Removing a friend also ends their pending reviews and playback for this video.
            </p>
          )}
          {accessError && (
            <p className="cs-alert" role="alert">
              {accessError}
            </p>
          )}
          <div className="run-actions">
            <button
              type="button"
              className="cs-button cs-button--primary"
              disabled={saving}
              onClick={() => void saveAccess()}
            >
              {saving ? 'Saving…' : 'Save access'}
            </button>
            <button
              type="button"
              className="cs-quiet"
              disabled={saving}
              onClick={() => accessDialog.current?.close()}
            >
              Cancel
            </button>
          </div>
        </dialog>
      )}
      {local && (
        <dialog
          ref={confirm}
          aria-labelledby="remove-title"
          onCancel={(e) => {
            if (deleting) e.preventDefault();
          }}
          onClose={() => setRemoving(null)}
        >
          <h2 id="remove-title" className="cs-subheading">
            Delete this video?
          </h2>
          <p className="cs-hint">
            This permanently removes “{removing?.perspectiveLabel}” and its captions from your account.
            Requests and playback for all friends will end.{' '}
            {removing?.fromBox
              ? 'Your original stays in Box. Checking the same selection again won’t restore this copy.'
              : 'The file on your device stays intact.'}
          </p>
          {removeError && (
            <p className="cs-alert" role="alert">
              {removeError}
            </p>
          )}
          <div className="run-actions">
            <button className="cs-button" disabled={deleting} onClick={() => confirm.current?.close()}>
              Keep video
            </button>
            <button className="cs-button remove-confirm" disabled={deleting} onClick={() => void remove()}>
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
