import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/manrope';
import './variables.css';
import './styles.css';
import { MeetingPage } from './pages/Meeting/MeetingPage';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MeetingPage />
    </QueryClientProvider>
  </StrictMode>,
);
