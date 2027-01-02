import { useEffect, useRef, useState } from 'react';
import { ClientApiError, type CountershotClient } from './client';
import { Icon } from './Identity';
import { ActivityDialog } from './ActivityDialog';
import roomCamera from '../../fixtures/cleared/room-01.mp4';
import tableCamera from '../../fixtures/cleared/seat-01.mp4';

const examples = [
  {url: roomCamera, label: 'The drawing', digest: '7b3cd580bf7e46d65d51f4a2462e40f92a779678f95f446caee1cddfd6d133e0'},
  {url: tableCamera, label: 'Across the table', digest: '21813e68a0b80af7098013abe90b1f97775e9ba576a127d812cc2d3562d1afd8'},
];

export function SampleVideos({ client, disabled, onBusy }: {
  client: CountershotClient;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState('');
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), []);
  async function sample() {
    if (disabled || loading) return;
    const lifetime = new AbortController();
    transfer.current = lifetime;
    setLoading('Adding sample videos…');
    onBusy?.(true);
    setError('');
    try {
      await client.addExamplePair(examples, lifetime.signal, index => setLoading('Adding video ' + index + ' of 2…'));
      if (lifetime.signal.aborted) return;
      location.replace('/app?angles=sample#discoveries');
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message + ' ' + err.action
        : 'Couldn’t finish adding the videos. Try again to pick up where you left off.');
      onBusy?.(false);
      setLoading('');
    }
  }
  return (
    <>
      <section className="sprite-sample" aria-label="Sample meeting">
        <div className="sprite-pair" aria-hidden="true">
          {examples.map(clip => (
            <video key={clip.url} muted playsInline preload="metadata" src={clip.url + '#t=4'} />
          ))}
        </div>
        <div>
          <h3>One meeting, two angles</h3>
          <p>Add two 20-second clips to your private Library.</p>
          <button aria-live="polite" type="button" className="cs-button cs-button--primary" disabled={disabled} aria-disabled={!!loading} onClick={() => void sample()}>
            <Icon name="frames" /> {loading || 'Try two sample videos'}
          </button>
        </div>
        <ActivityDialog icon="info" label="Clip credits" title="Meeting footage">
          <h3>AMI Meeting Corpus, ES2011a</h3>
          <p>University of Edinburgh, Idiap and TNO</p>
          <p>Trimmed and amplified under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
          <p className="cs-note"><Icon name="library" />Delete the clips anytime in Library.</p>
        </ActivityDialog>
      </section>
      {error && <p className="cs-alert" role="alert">{error}</p>}
    </>
  );
}
