import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { NewsPage } from './pages/NewsPage';
import { ArticlePage } from './pages/ArticlePage';
import { PrayersPage } from './pages/PrayersPage';
import { LessonsPage } from './pages/LessonsPage';
import { BusinessPage } from './pages/BusinessPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { RainPage } from './pages/RainPage';

export function App() {
  return (
    <BrowserRouter basename="/PrayerTimesWeb">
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

          {/* Backward-compatibility redirects from old routes */}
          <Route path="/shacharit" element={<Navigate to="/prayers?kind=sahrit" replace />} />
          <Route path="/mincha"    element={<Navigate to="/prayers?kind=mincha" replace />} />
          <Route path="/arvit"     element={<Navigate to="/prayers?kind=arvit"  replace />} />
          <Route path="/settings"  element={<Navigate to="/" replace />} />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}

export default App;
