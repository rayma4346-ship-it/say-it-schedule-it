import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { Quick } from './Quick';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Quick />
  </StrictMode>,
);
