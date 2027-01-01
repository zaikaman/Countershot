import type { ReactNode } from 'react';
import type { RecordingItem } from './Library';
import { Icon } from './Identity';

export function RecordingList({ items, local, filter, setFilter, selectedId, openRecording, actions }: {
  items: RecordingItem[];
  local: boolean;
  filter: string;
  setFilter: (value: string) => void;
  selectedId: string | null;
  openRecording: (item: RecordingItem) => void;
  actions?: (item: RecordingItem) => ReactNode;
}) {
  const filtered = items.filter((item) =>
    item.perspectiveLabel.toLocaleLowerCase().includes(filter.toLocaleLowerCase().trim()),
  );
  return (
    <>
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
                          <span>{(item.durationMs / 1000).toFixed(1)} s</span>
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
                {actions?.(item)}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
