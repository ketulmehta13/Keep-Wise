import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { queryClient } from './queryClient';
import { router } from './router';
import { startThemeSync, useThemeStore } from '@/stores/theme.store';

export function App() {
  const mode = useThemeStore((s) => s.mode);
  useEffect(() => startThemeSync(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <RouterProvider router={router} />
        <Toaster
          position="bottom-right"
          // Keep toasts above the mobile tab bar.
          mobileOffset={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}
          theme={mode}
          closeButton
          toastOptions={{
            classNames: {
              toast: '!bg-surface !text-ink !border-line !font-sans !rounded-xl',
              description: '!text-ink-muted',
            },
          }}
        />
      </MotionConfig>
    </QueryClientProvider>
  );
}
