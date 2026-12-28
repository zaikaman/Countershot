import { usePeople, type Profile, type Friend } from './workspace';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Captions, type CaptionCue } from './Captions';
import { Icon } from './Identity';
import { ClientApiError, type CountershotClient } from './client';

export interface RecordingItem {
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
  profile: Profile | null;
  client: CountershotClient;
  role: 'a' | 'b';
  collectionAlias: string;
  selectedId: string | null;
  onSelect: (rec: RecordingItem) => void;
  onRecordingsChange: (items: RecordingItem[]) => void;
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
      <legend>Who can request clips?</legend>
      <p className="cs-hint">
        Only selected friends can search by sound. You still approve every clip before they can watch it.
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
          {selected.length ? selected.length + ' selected' : 'Only you'}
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
  profile,
  client,
  role,
  collectionAlias,
  selectedId,
  onSelect,
  onRecordingsChange,
  onAnnounce,
  onCuesChange,
}: LibraryProps) {
  const { local } = usePeople();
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
  const [label, setLabel] = useState(
    local ? 'My camera' : role === 'a' ? "Alex's camera" : 'Contributor camera',
  );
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
  function pick(picked: File | null) {
    setError(null);
    if (picked && picked.size >= EXCLUSIVE_MAX_BYTES) {
      setError('That recording is too large. Choose a video under 30 MiB.');
      setFile(null);
      return;
    }
    setFile(picked);
    setUploadFriends([]);
    if (local && picked) setLabel(picked.name.replace(/\.mp4$/i, '').slice(0, 80));
  }
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  const fileRef = useRef<HTMLInputElement | null>(null);
  function openRecording(item: RecordingItem) {
    onSelect(item);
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
        if (!active) return;
        setItems(res.data.items);
        onRecordingsChange(res.data.items);
        if (!local && res.data.items.length > 0 && !selectedId) {
          onSelect(res.data.items[0]!);
        }
      })
      .catch(() => {
        if (active) setError('Could not load your recordings.');
      });
    return () => {
      active = false;
    };
  }, [client, onRecordingsChange, onSelect, selectedId, local]);

  async function handleUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!file) {
      setError('Select an MP4 recording first.');
      return;
    }
    if (file.size >= EXCLUSIVE_MAX_BYTES) {
      setError('Recording must be strictly under 30 MiB (31,457,280 bytes).');
      return;
    }
    const controller = new AbortController();
    upload.current = controller;
    setUploading(true);
    try {
      const csrf = await client.getSession();
      if (!csrf) {
        client.sessionExpired();
        return;
      }
      const response = await fetch('/api/recordings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'video/mp4',
          ...(local && uploadFriends.length ? { 'X-Request-Friends': uploadFriends.join(',') } : {}),
          'X-CSRF-Token': csrf?.csrfToken ?? '',
          'Idempotency-Key': crypto.randomUUID(),
          'X-Label-Encoding': 'percent-utf8',
          'X-Collection-Alias': encodeURIComponent(
            collectionAlias || (role === 'a' ? 'alex-local' : 'jo-local'),
          ),
          'X-Perspective-Label': encodeURIComponent(
            label.trim() || (local ? 'My camera' : role === 'a' ? "Alex's camera" : 'Contributor camera'),
          ),
        },
        body: file,
        signal: controller.signal,
      });
      if (response.status === 401) {
        client.sessionExpired();
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          action?: string;
        } | null;
        throw new ClientApiError(response.status, {
          code: 'unprocessable_entity',
          message: body?.message ?? 'Upload failed.',
          action: body?.action ?? 'Use a normal-speed MP4 (H.264/AAC) under 30 MiB.',
        });
      }
      const added = (await response.json()) as RecordingItem;
      if (controller.signal.aborted) return;
      setFilter('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      const next = [added, ...items.filter((i) => i.recordingId !== added.recordingId)];
      setItems(next);
      onRecordingsChange(next);
      openRecording(added);
      onAnnounce(`Added ${added.perspectiveLabel}.`);
    } catch (err) {
      if (controller.signal.aborted) {
        setError('Upload stopped. Refresh your library to check whether the recording was added.');
      } else if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not add recording right now.');
      }
    } finally {
      upload.current = null;
      setUploading(false);
    }
  }

  return (
    <section className="cs-panel cs-panel--wide" aria-labelledby="library-heading">
      <h2 id="library-heading" className="cs-subheading">
        {local ? 'Your library' : 'Your recordings'}
      </h2>
      <p className="cs-hint">
        {local
          ? 'Upload once and choose who can request clips. Your original stays private.'
          : 'Choose a normal-speed MP4 under 30 MiB with H.264 video and AAC audio. Your original stays private.'}
      </p>

      {local && (
        <div className="library-space">
          <meter max={128 * 1048576} value={usedBytes} aria-label="Library storage used" />
          <span>{(usedBytes / 1048576).toFixed(1)} of 128 MiB</span>
        </div>
      )}
      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      <form className="cs-upload-form" onSubmit={(e) => void handleUpload(e)}>
        {local && (
          <label
            className={'drop-video' + (dragging ? ' dragging' : '')}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (uploading) return;
              if (e.dataTransfer.files.length !== 1) {
                setError('Add one recording at a time.');
                return;
              }
              pick(e.dataTransfer.files[0] ?? null);
            }}
          >
            <Icon name={file ? 'check' : 'camera'} />
            <strong>{file ? file.name : 'Choose a video'}</strong>
            <span>
              {file
                ? (file.size / 1048576).toFixed(1) + ' MiB · Choose another'
                : 'Drop an MP4 here · Under 30 MiB'}
            </span>
            <input
              ref={fileRef}
              type="file"
              aria-label="Recording file (MP4)"
              disabled={uploading}
              accept="video/mp4,.mp4"
              onChange={(e) => pick(e.target.files?.[0] ?? null)}
            />
          </label>
        )}
        <div hidden={local && !file} className={local ? 'upload-details' : 'cs-inline-fields'}>
          {!local && (
            <div className="cs-field">
              <label htmlFor={`cs-file-${role}`} className="cs-label">
                Recording file (MP4)
              </label>
              <input
                ref={fileRef}
                id={`cs-file-${role}`}
                type="file"
                disabled={uploading}
                accept="video/mp4,.mp4"
                className="cs-file-input"
                onChange={(e) => pick(e.target.files?.[0] ?? null)}
              />
            </div>
          )}
          <div className="cs-field">
            <label htmlFor={`cs-perspective-${role}`} className="cs-label">
              {local ? 'Video title' : 'Perspective label'}
            </label>
            <input
              id={`cs-perspective-${role}`}
              type="text"
              maxLength={80}
              disabled={uploading}
              className="cs-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
        </div>
        {local && file && (
          <p className="cs-hint">Use a normal-speed H.264/AAC video you have permission to upload.</p>
        )}
        {local && file && (
          <FriendPicker
            friends={friends}
            selected={uploadFriends}
            onChange={setUploadFriends}
            disabled={uploading}
          />
        )}
        <button
          type="submit"
          hidden={local && !file}
          className="cs-button cs-button--primary"
          disabled={uploading}
        >
          <Icon name="plus" />
          {uploading ? 'Verifying & adding…' : 'Add recording'}
        </button>
        {uploading ? (
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => upload.current?.abort()}
          >
            Cancel upload
          </button>
        ) : null}
      </form>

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
      {items.length === 0 ? (
        <p className="cs-muted">No recordings added yet.</p>
      ) : (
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
                        <span className="cs-muted cs-tabular">
                          {formatDuration(item.durationMs)} · {item.displayWidth}×{item.displayHeight}
                        </span>
                      </span>
                    </span>
                    {local && <span className="cs-button cs-button--compact recording-action">Find a moment</span>}
                  </button>
                </div>
                {local && (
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
                        ? 'Can request clips · ' +
                          friends
                            .filter((f) => item.friends!.includes(f.id))
                            .map((f) => f.partner)
                            .join(', ')
                        : 'Only you'}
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
            Requests and playback for all friends will end. The file on your device stays intact.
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
