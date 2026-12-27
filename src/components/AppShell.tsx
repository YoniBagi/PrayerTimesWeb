import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import styles from './AppShell.module.css';
import { TopNav } from './TopNav';
import { BottomNav } from './BottomNav';
import { OfflineBanner } from './OfflineBanner';
import { LaunchAdOverlay } from './LaunchAdOverlay';
import { MobileTopBar } from './MobileTopBar';
import { ReminderToast } from './ReminderToast';

interface AppShellProps {
  children: React.ReactNode;
}

const MAIN_PATHS = new Set(['/', '/prayers', '/lessons', '/business']);

export function AppShell({ children }: AppShellProps) {
  const { pathname } = useLocation();
  const showMobileBar = MAIN_PATHS.has(pathname);

  return (
    <div className={styles.shell}>
      <LaunchAdOverlay />
      <OfflineBanner />
      <TopNav />
      {showMobileBar && <MobileTopBar />}
      <main className={`${styles.main} ${showMobileBar ? styles.mainWithMobileBar : ''}`}>
        {children}
      </main>
      <ReminderToast />
      <BottomNav />
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>© קהילת שורק — מועצה אזורית נחל שורק</span>
          <div className={styles.footerLinks}>
            <Link to="/privacy">מדיניות פרטיות</Link>
            <a href="mailto:yonibagi.app@gmail.com">yonibagi.app@gmail.com</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default AppShell;
