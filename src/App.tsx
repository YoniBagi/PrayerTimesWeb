import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { NewsPage } from './pages/NewsPage';
import { ArticlePage } from './pages/ArticlePage';
import { PrayersPage } from './pages/PrayersPage';
import { LessonsPage } from './pages/LessonsPage';
import { BusinessPage } from './pages/BusinessPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { RainPage } from './pages/RainPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AuthResolvingScreen, LoginPage } from './pages/LoginPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { ReminderProvider } from './reminders/ReminderProvider';

export function App() {
  return (
    <BrowserRouter basename="/PrayerTimesWeb">
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </BrowserRouter>
  );
}

function AuthGate() {
  const { session, requestingLogin, dismissLogin } = useAuth();

  if (session.kind === 'resolving') {
    return <AuthResolvingScreen />;
  }

  if (session.kind === 'signedOut') {
    return <LoginPage />;
  }

  if (session.kind === 'pendingVerification') {
    return <VerifyEmailPage />;
  }

  return (
    <ReminderProvider>
      <AppShell>
        <Routes>
          {/* Main tabs */}
          <Route path="/" element={<NewsPage />} />
          <Route path="/news/:id" element={<ArticlePage />} />
          <Route path="/prayers" element={<PrayersPage />} />
          <Route path="/lessons" element={<LessonsPage />} />
          <Route path="/business" element={<BusinessPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/rain" element={<RainPage />} />
          <Route path="/settings" element={<SettingsPage />} />

          {/* Backward-compatibility redirects from old routes */}
          <Route path="/shacharit" element={<Navigate to="/prayers?kind=sahrit" replace />} />
          <Route path="/mincha"    element={<Navigate to="/prayers?kind=mincha" replace />} />
          <Route path="/arvit"     element={<Navigate to="/prayers?kind=arvit"  replace />} />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
      {session.kind === 'guest' && requestingLogin && (
        <LoginPage onBack={dismissLogin} />
      )}
    </ReminderProvider>
  );
}

export default App;
