import { useState, useEffect } from 'react';
import styles from './LaunchAdOverlay.module.css';
import { StatusPill } from './StatusPill';
import { Icon } from './Icon';
import { useLaunchAd } from '../data/hooks';

const AUTO_DISMISS_S = 4;
const CIRCUMFERENCE = 2 * Math.PI * 13; // radius=13 on a 30px circle

export function LaunchAdOverlay() {
  const adUrl = useLaunchAd();
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem('ad-seen') === '1');
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!adUrl || dismissed) return;
    const timer = setInterval(() => {
      setElapsed(prev => {
        if (prev >= AUTO_DISMISS_S - 1) {
          dismiss();
          clearInterval(timer);
          return AUTO_DISMISS_S;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [adUrl, dismissed]);

  function dismiss() {
    sessionStorage.setItem('ad-seen', '1');
    setDismissed(true);
  }

  if (!adUrl || dismissed) return null;

  const progress = elapsed / AUTO_DISMISS_S;
  const dashOffset = CIRCUMFERENCE * (1 - progress);

  return (
    <div className={styles.overlay}>
      <img
        src={adUrl}
        alt="פרסומת"
        className={styles.image}
        onClick={dismiss}
      />

      <div className={styles.label}>
        <StatusPill
          text="פרסומת"
          bgColor="rgba(255,255,255,.18)"
          fgColor="white"
        />
      </div>

      <button className={styles.skipBtn} onClick={dismiss} aria-label="דלג על הפרסומת">
        <div className={styles.countdown}>
          <svg className={styles.countdownSvg} viewBox="0 0 30 30">
            <circle className={styles.countdownTrack} cx="15" cy="15" r="13" />
            <circle
              className={styles.countdownArc}
              cx="15"
              cy="15"
              r="13"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <Icon name="close" size={14} style={{ color: 'white' }} />
        </div>
        דלג
      </button>
    </div>
  );
}

export default LaunchAdOverlay;
