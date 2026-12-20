// src/pages/_app.tsx
import '../index.css'; // or wherever your Tailwind CSS lives
import type { AppProps } from 'next/app';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from '@/context/ThemeContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { OnboardingProvider } from '@/context/OnboardingContext';
import { AuthProvider } from '@/context/AuthContext';
import AuthGate from '@/components/AuthGate';

export default function MyApp({ Component, pageProps }: AppProps) {
  return (
    <ThemeProvider>
      <Toaster position="top-center" />
      <AuthProvider>
        <AuthGate>
          <NotificationProvider>
            <OnboardingProvider>
              <Component {...pageProps} />
            </OnboardingProvider>
          </NotificationProvider>
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>
  );
}
