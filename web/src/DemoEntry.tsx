import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './inbox.css';
import './styles.css';
import { Demo } from './Demo';
import './dashboard.css';

document.title = 'Sample account · Countershot';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
