import { useState, type FormEvent, type RefObject } from 'react';
import { Wordmark, Icon } from './Identity';
import { Guide } from './Welcome';
import { photos } from './photos';
import jump from './photos/jump.webp';
import reaction from './photos/reaction.webp';
import { Underline } from './LandingStory';

export function Access({
  magic,
  verifiedEmail,
  guestAccess,
  mode,
  signup,
  restricted,
  setupOpen,
  joining,
  error,
  busy,
  focus,
  onSubmit,
}: {
  mode: string;
  guestAccess?: boolean;
  magic?: React.ReactNode;
  verifiedEmail: string;
  signup: boolean;
  restricted: boolean;
  setupOpen: boolean;
  joining: boolean;
  error: string | null;
  busy: boolean;
  focus: RefObject<HTMLInputElement | null>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const create = signup && mode === 'signup',
    recover = signup && mode === 'recover';
  const eventLink = location.hash.startsWith('#event=');
  const login = !create && !recover;
  const publicSignup = create && !restricted && !joining && !eventLink;
  const suffix = joining || eventLink ? location.hash : '';
  const offerWorkOS = !!magic && !joining && (login || publicSignup);
  const emailSignup = !!verifiedEmail && create;
  const [show, setShow] = useState(false);
  return (
    <div className={recover ? 'access' : create ? 'access access-pair signup' : 'access access-pair'}>
      <header className="cs-header">
        <a href={signup ? '/' : '/about'}>
          <Wordmark />
        </a>
        <Guide />
      </header>
      <main>
        {recover ? (
          <div className="access-photo">
            <img alt="" src={photos[3]} />
          </div>
        ) : (
          <div className="access-scene" aria-hidden="true">
            <img className="access-cover" alt="" src={create ? jump : reaction} />
            {create ? (
              <p>Your angle.<br />Their <span>reaction.<Underline /></span></p>
            ) : (
              <p>One moment.<br />Two <span>angles.<Underline /></span></p>
            )}
            <img className="access-print" alt="" src={create ? reaction : jump} />
          </div>
        )}
        <form onSubmit={onSubmit}>
          <h1>
            {create
              ? eventLink ? 'Open your invitation' : joining
                ? 'Join your partner'
                : 'Sign up'
              : recover
                ? 'Reset password'
                : 'Sign in'}
          </h1>
          {verifiedEmail ? (
            <div className="verified-email">
              <p>WorkOS verified <strong>{verifiedEmail}</strong>. <a href="/login">Start over</a></p>
              {create ? (
                <p>Already have a library? <a href="/login?workos=finish">Link existing account</a></p>
              ) : (
                <p>Enter your Countershot password to connect this email. You can still use your password.</p>
              )}
            </div>
          ) : offerWorkOS && !eventLink ? (
            <p>{create ? 'Choose “Continue with email code”.' : 'Choose “Email sign-in code” in WorkOS.'}</p>
          ) : create && eventLink ? (
            <p>You’ll review the event before joining or allowing searches.</p>
          ) : create && joining ? (
            <p>You each approve the clips you share. The server operator can access stored files.</p>
          ) : create && restricted ? (
            <p>Use your one-time setup code to create the owner account.</p>
          ) : recover ? (
            <p>Use your single-use recovery code. Resetting signs out all other sessions.</p>
          ) : null}
          {offerWorkOS && (
            <div className="login-options">
              {magic}
              {login && guestAccess && (
                <a className="cs-button cs-button--secondary" href={'/guest' + suffix}>
                  <Icon name="mail" /> Guest email
                </a>
              )}
              <span>or use a password</span>
            </div>
          )}
          {error && (
            <p className="cs-alert" role="alert">
              {error}
            </p>
          )}
          {create && restricted && !joining && (
            <label className="cs-field">
              Owner setup code
              <input className="cs-input" name="setup" type="password" autoComplete="off" required />
            </label>
          )}
          {create && (
            <label className="cs-field">
              Your name
              <input
                className="cs-input"
                name="name"
                autoComplete="name"
                maxLength={40}
                required
                placeholder="Your display name"
              />
            </label>
          )}
          <div className="cs-field">
            <div className="field-heading">
              <label htmlFor="access-username">Username</label>
              {create && <span id="username-length">3–32 characters</span>}
            </div>
            <input
              id="access-username"
              className="cs-input"
              ref={focus}
              type="text"
              name="username"
              autoCapitalize="none"
              autoComplete="username"
              aria-describedby={create ? 'username-length' : undefined}
              spellCheck={false}
              maxLength={create ? 32 : 64}
              required
              placeholder={create ? 'e.g. maya.river' : 'Your username'}
            />
          </div>
          {recover && (
            <label className="cs-field">
              Recovery code
              <input className="cs-input" name="key" autoComplete="off" required />
            </label>
          )}
          {!emailSignup && <div className="cs-field password-field">
            <label htmlFor="access-password">{recover ? 'New password' : 'Password'}</label>
            {create && <span id="password-length">At least 15 characters</span>}
            <div className="secret-field">
              <input
                id="access-password"
                className="cs-input"
                type={show ? 'text' : 'password'}
                name="password"
                autoComplete={create || recover ? 'new-password' : 'current-password'}
                aria-describedby={create ? 'password-length' : undefined}
                maxLength={256}
                required
                placeholder={create ? 'Try a phrase' : recover ? 'At least 15 characters' : 'Your password'}
              />
              <button type="button" onClick={() => setShow(!show)}>
                <Icon name={show ? 'eyeOff' : 'eye'} />
                <span className="cs-sr-only">{show ? 'Hide password' : 'Show password'}</span>
              </button>
            </div>
            {signup && login && <a className="forgot" href={'/recover' + suffix}>Forgot password?</a>}
          </div>}
          {publicSignup && (
            <p className="signup-storage">
              <Icon name="info" />
              We store uploads on our Virginia server. Its operator can access your files.
            </p>
          )}
          <button type="submit" className="cs-button cs-button--primary" disabled={busy}>
            {busy ? 'Please wait…' : create ? 'Create account' : recover ? 'Reset and sign in' :
              verifiedEmail ? 'Link and sign in' : 'Sign in'}
          </button>
          {login && !verifiedEmail && !joining && !magic && guestAccess && (
            <div className="login-options">
              <span>or continue with</span>
              <a className="cs-button cs-button--secondary" href={'/guest' + suffix}>
                <Icon name="mail" /> Guest email
              </a>
            </div>
          )}
          {verifiedEmail ? (
            login && !restricted && <p className="alternate">New here? <a href="/signup?workos=finish">Create account</a></p>
          ) : restricted && !setupOpen && login ? (
            <p className="alternate">Joining a friend? Open the private link they sent you on this device.</p>
          ) : signup ? (
            <p className="alternate">
              {create
                ? 'Already have an account? '
                : recover
                  ? 'Remembered your password? '
                  : 'New to Countershot? '}
              <a href={(login ? '/signup' : '/login') + suffix}>
                {create || recover ? 'Sign in' : restricted ? 'Set up workspace' : 'Create account'}
              </a>
            </p>
          ) : (
            <p className="alternate">
              Need access? Ask the person running this server for your username and password.
            </p>
          )}
          {recover && <small>Without a saved code you’ll need help from the server operator.</small>}
        </form>
      </main>
    </div>
  );
}
