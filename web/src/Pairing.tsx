import { usePeople } from './workspace';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ClientApiError, type CountershotClient } from './client';
import { Icon } from './Identity';
import { Choices } from './Choices';

export interface PairState {
  status: 'unpaired' | 'pending' | 'active' | 'withdrawn' | 'expired';
  pairAlias?: string;
  twoWay?: 'enabled' | 'waiting' | 'off';
  scopeRevision?: number;
  disclosureVersion?: string;
  boxSelected?: boolean;
  searchRemoval?: 'pending' | 'overdue' | null;
  collectionAlias?: string | null;
  selfConsentedAt?: string | null;
  expiresAt?: string;
  withdrawnAt?: string | null;
}

interface ConsentInfo {
  role: 'a' | 'b';
  disclosureVersion: string;
  providerAccessNotice: string;
  featureProcessingNotice: string;
  withdrawalNotice: string;
  maxLifetimeDays: number;
  inputFolderAlias?: string;
  outputFolderAlias?: string;
  boxAvailable?: boolean;
}

interface PairingProps {
  client: CountershotClient;
  role: 'a' | 'b';
  onPairUpdate: (pair: PairState) => void;
  onAnnounce: (msg: string) => void;
}

export function Pairing({ client, role, onPairUpdate, onAnnounce }: PairingProps) {
  const { local, b } = usePeople();
  const [consent, setConsent] = useState<ConsentInfo | null>(null);
  const [pair, setPair] = useState<PairState>({ status: 'unpaired' });
  const [etag, setEtag] = useState<string | null>(null);
  const [invitation, setInvitation] = useState('');
  const [collectionAlias, setCollectionAlias] = useState(role === 'a' ? 'alex-local' : 'jo-local');
  const [optIn, setOptIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [cRes, pRes] = await Promise.all([
        client.request<ConsentInfo>('/api/consent'),
        client.request<PairState>('/api/pairs/current'),
      ]);
      setConsent(cRes.data);
      setPair(pRes.data);
      setEtag(pRes.etag);
      onPairUpdate(pRes.data);
    } catch {
      setError('Could not load pairing details right now.');
    }
  }, [client, onPairUpdate]);

  useEffect(() => {
    let active = true;
    Promise.all([
      client.request<ConsentInfo>('/api/consent'),
      client.request<PairState>('/api/pairs/current'),
    ])
      .then(([cRes, pRes]) => {
        if (!active) return;
        setConsent(cRes.data);
        setPair(pRes.data);
        setEtag(pRes.etag);
        onPairUpdate(pRes.data);
      })
      .catch(() => {
        if (active) setError('Could not load pairing details right now.');
      });
    return () => {
      active = false;
    };
  }, [client, onPairUpdate]);

  useEffect(() => {
    if (busy || (!local && pair.status !== 'pending' && pair.status !== 'active' && !pair.searchRemoval))
      return;
    let active = true;
    let refreshing = false;
    const timer = window.setInterval(
      () => {
        if (refreshing) return;
        refreshing = true;
        client
          .request<PairState>('/api/pairs/current', { background: true })
          .then((pRes) => {
            if (!active) return;
            if (
              pRes.data.status !== pair.status ||
              pRes.data.twoWay !== pair.twoWay ||
              pRes.data.searchRemoval !== pair.searchRemoval ||
              pRes.data.scopeRevision !== pair.scopeRevision ||
              pRes.data.selfConsentedAt !== pair.selfConsentedAt
            ) {
              setPair(pRes.data);
              setEtag(pRes.etag);
              onPairUpdate(pRes.data);
              if (pRes.data.status === 'active') {
                onAnnounce('Connected with your partner.');
              }
            }
          })
          .catch(() => {
            // Manual refresh remains available.
          })
          .finally(() => {
            refreshing = false;
          });
      },
      pair.status === 'pending' ? 750 : 2000,
    );
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [
    client,
    busy,
    pair.status,
    local,
    pair.twoWay,
    pair.scopeRevision,
    pair.selfConsentedAt,
    pair.searchRemoval,
    onPairUpdate,
    onAnnounce,
  ]);

  async function handleConnect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!consent) return;
    setError(null);
    if (!local && !invitation.trim()) {
      setError('Enter the single-use invitation for your account.');
      return;
    }
    if (!optIn) {
      setError('Confirm sound pattern comparison permission before connecting.');
      return;
    }
    setBusy(true);
    try {
      const res = await client.request<PairState>('/api/pairs', {
        method: 'POST',
        body: {
          invitation: local
            ? (
                await client.request<{ invitation: string }>('/api/account', {
                  method: 'POST',
                  body: { action: 'consent' },
                })
              ).data.invitation
            : invitation.trim(),
          collectionAlias: collectionAlias.trim() || (role === 'a' ? 'alex-local' : 'jo-local'),
          searchDisclosureVersion: consent.disclosureVersion,
          featureProcessingConsent: true,
          ...(local ? { twoWay: true } : {}),
        },
      });
      setInvitation('');
      setOptIn(false);
      setPair(res.data);
      setEtag(res.etag);
      onPairUpdate(res.data);
      onAnnounce(
        res.data.status === 'active' ? 'Connected with your partner.' : 'Waiting for your partner to agree.',
      );
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not connect right now. Check your invitation and retry.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function enableBothWays() {
    setBusy(true);
    setError(null);
    try {
      await client.request('/api/account', {
        method: 'POST',
        body: { action: 'mutual', pairAlias: pair.pairAlias },
      });
      await refresh();
    } catch {
      setError('Could not update permissions. Refresh your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  async function handleDisconnect() {
    if (!pair.pairAlias || !pair.scopeRevision) return;
    setError(null);
    setBusy(true);
    try {
      await client.request<void>(`/api/pairs/${encodeURIComponent(pair.pairAlias)}`, {
        method: 'DELETE',
        ifMatch: etag ?? `"${pair.scopeRevision}"`,
      });
      await refresh();
      onAnnounce('Disconnected. Searches stopped and pattern removal was requested.');
      window.requestAnimationFrame(() => headingRef.current?.focus());
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not disconnect right now.');
      }
    } finally {
      setBusy(false);
    }
  }

  const disclosure = (
    <div className="cs-disclosure">
      <strong>Compare sound with {b}</strong>
      <ul className="cs-facts">
        <li><Icon name="sound" /><span>Both of you can search permitted videos by sound. Your friend sees your question and timing.</span></li>
        <li><Icon name="lock" /><span>You approve each clip. Disconnecting stops searches and playback for both of you.</span></li>
        <li><Icon name="clock" /><span>Sound patterns stay here up to seven days. Server operators can access stored files.</span></li>
      </ul>
    </div>
  );
  return (
    <section className="cs-panel cs-panel--wide cs-pairing" aria-labelledby="pairing-heading">
      <div className="cs-section-head">
        <h2 id="pairing-heading" ref={headingRef} tabIndex={-1} className="cs-subheading">
          {local ? 'Connection settings' : 'Partner pairing'}
        </h2>
        <button
          type="button"
          className="cs-button cs-button--secondary cs-button--compact"
          onClick={() => void refresh()}
          disabled={busy}
        >
          <Icon name="reset" /> Refresh
        </button>
      </div>

      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      {pair.searchRemoval && pair.status !== 'active' ? (
        <p className="cs-status-warm" role="status">
          {pair.searchRemoval === 'overdue'
            ? 'Sound pattern removal is overdue. Ask the operator to check Pinecone access.'
            : 'Sound pattern removal pending. Searches have stopped.'}
        </p>
      ) : null}
      {pair.status === 'active' ? (
        <div>
          <p className="cs-status">
            {local
              ? pair.twoWay === 'enabled'
                ? 'Connected. You can both request and share clips.'
                : pair.twoWay === 'waiting'
                  ? 'Connected. Waiting for ' + b + ' to allow requests both ways.'
                  : 'Connected. You can now allow requests both ways.'
              : 'Connected — both owners agreed to sound pattern comparison.'}
          </p>
          <p className="cs-hint">
            {local
              ? 'Choose which videos this friend can request in Library.'
              : role === 'a'
                ? 'Pinecone uses your sound query for this search only.'
                : 'Pinecone stores sound patterns from your chosen collection until access ends.'}{' '}
            To renew, both of you must agree again.
          </p>
          {local && pair.twoWay === 'off' && (
            <div className="local-consent">
              {disclosure}
              <button
                type="button"
                className="cs-button cs-button--primary"
                disabled={busy}
                onClick={() => void enableBothWays()}
              >
                Allow requests both ways
              </button>
            </div>
          )}
          <dl className="cs-meta">
            <div>
              <dt className="cs-meta-label">Your collection</dt>
              <dd className="cs-meta-value">
                {local ? 'My uploaded recordings' : (pair.collectionAlias ?? 'Selected')}
              </dd>
            </div>
            <div>
              <dt className="cs-meta-label">Access ends</dt>
              <dd className="cs-meta-value cs-tabular">
                {pair.expiresAt ? new Date(pair.expiresAt).toLocaleDateString() : '—'}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => void handleDisconnect()}
            disabled={busy}
          >
            Disconnect
          </button>
        </div>
      ) : pair.status === 'pending' && pair.selfConsentedAt ? (
        <div>
          <p className="cs-status-warm">
            Waiting for your partner to confirm their side{local ? '.' : ' with their invitation.'}
          </p>
          <p className="cs-hint">No recordings are compared until both accounts agree separately.</p>
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => void handleDisconnect()}
            disabled={busy}
          >
            Cancel request
          </button>
        </div>
      ) : (
        <form onSubmit={(e) => void handleConnect(e)} noValidate>
          {pair.status === 'pending' ? (
            <p className="cs-hint">
              Your partner has agreed.{' '}
              {local
                ? 'Review the permissions below to connect.'
                : 'Review the collection and enter your own invitation to connect.'}
            </p>
          ) : pair.status === 'withdrawn' ? (
            <p className="cs-hint">
              Your previous pairing was disconnected.{' '}
              {local ? 'You can agree again below.' : 'Use a new invitation to pair again.'}
            </p>
          ) : pair.status === 'expired' ? (
            <p className="cs-hint">
              Your previous pairing expired.{' '}
              {local ? 'You can agree again below.' : 'Use a new invitation to pair again.'}
            </p>
          ) : null}

          <div className={local ? 'local-consent' : 'cs-pair-layout'}>
            {!local && (
              <div className="cs-pair-fields">
                <div className="cs-inline-fields">
                  <div className="cs-field">
                    <label htmlFor="cs-invitation" className="cs-label">
                      Invitation
                    </label>
                    <input
                      id="cs-invitation"
                      type="text"
                      className="cs-input"
                      autoComplete="off"
                      value={invitation}
                      onChange={(e) => setInvitation(e.target.value)}
                    />
                  </div>
                  <div className="cs-field">
                    {role === 'b' ? (
                      <Choices
                        label="Collection"
                        layout="rows"
                        value={collectionAlias}
                        onChange={(next) => {
                          setCollectionAlias(next);
                          setOptIn(false);
                        }}
                        options={[
                          { value: 'jo-local', label: <><Icon name="library" /> My local recordings</> },
                          ...(consent?.boxAvailable && consent.inputFolderAlias ? [{
                            value: consent.inputFolderAlias,
                            label: <><Icon name="folder" /> Box folder {consent.inputFolderAlias}</>,
                          }] : []),
                        ]}
                      />
                    ) : (
                      <>
                        <label htmlFor="cs-collection" className="cs-label">Collection label</label>
                        <input
                          id="cs-collection"
                          maxLength={64}
                          className="cs-input"
                          value={collectionAlias}
                          onChange={(e) => setCollectionAlias(e.target.value)}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
            {local ? (
              disclosure
            ) : consent ? (
              <div className="cs-disclosure">
                <p>
                  <strong>Find the same moment with {role === 'a' ? 'Jo' : 'Alex'}</strong>
                </p>
                <ul className="cs-facts">
                  <li><Icon name="sound" /><span>{consent.featureProcessingNotice}</span></li>
                  <li><Icon name="lock" /><span>{consent.withdrawalNotice}</span></li>
                  <li><Icon name="key" /><span>{consent.providerAccessNotice}</span></li>
                </ul>
                {role === 'b' && consent.boxAvailable && collectionAlias === consent.inputFolderAlias ? (
                  <div className="cs-inline-fields">
                    <p>
                      <strong>What Countershot will check</strong>
                      <br />
                      Only current files directly in {collectionAlias}. Older versions are excluded. Changes
                      between checks can go unseen.
                    </p>
                    <p>
                      <strong>What the Box connection allows</strong>
                      <br />
                      Account-wide read and write access, even though you chose one folder.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="cs-pair-confirm">
              <label className="cs-checkbox-row" htmlFor="cs-opt-in">
                <input
                  id="cs-opt-in"
                  type="checkbox"
                  checked={optIn}
                  onChange={(e) => setOptIn(e.target.checked)}
                />
                <span>
                  Allow sound pattern comparison{' '}
                  {local ? 'in both directions on this server' : 'with Pinecone'} for this pairing
                </span>
              </label>

              <button type="submit" className="cs-button cs-button--primary" disabled={busy || !consent}>
                {busy ? 'Connecting…' : 'Agree and connect'}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
