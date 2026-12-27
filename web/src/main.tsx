import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

type AppMode = 'owner' | 'sample';

function resolveMode(): AppMode {
  return import.meta.env.MODE === 'sample' ? 'sample' : 'owner';
}

function AppShell() {
  const mode = resolveMode();
  const isSample = mode === 'sample';

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '2rem clamp(1rem, 4vw, 4rem)',
        backgroundColor: '#11100f',
        color: '#fff9f0',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        lineHeight: 1.5,
      }}
    >
      <div style={{ maxWidth: '42rem' }}>
        <p
          style={{
            margin: '0 0 0.75rem',
            fontSize: '0.9375rem',
            color: '#c4bfb8',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Countershot
        </p>
        <h1
          style={{
            margin: '0 0 1rem',
            fontSize: 'clamp(1.625rem, 4vw, 2.75rem)',
            fontWeight: 600,
            lineHeight: 1.12,
          }}
        >
          {isSample
            ? 'Public sample shell ready'
            : 'Owner workspace shell ready'}
        </h1>
        <p style={{ margin: 0, fontSize: '1rem', color: '#c4bfb8' }}>
          {isSample
            ? 'Isolated sample mode. Cleared recordings and role simulation arrive in a later phase. No private accounts, uploads or external connectors are loaded.'
            : 'Private owner mode. Sign-in, pairing, moment selection and review controls arrive in subsequent phases. No session or media service is active yet.'}
        </p>
      </div>
    </main>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root mount element #root was not found.');
}

createRoot(container).render(
  <StrictMode>
    <AppShell />
  </StrictMode>,
);
