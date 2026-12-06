import styles from './OfflineBanner.module.css';
import { Icon } from './Icon';
import { useConnected } from '../data/hooks';

export function OfflineBanner() {
  const connected = useConnected();

  return (
    <div className={`${styles.banner} ${connected ? styles['banner--hidden'] : ''}`} role="status">
      <Icon name="wifi_off" size={16} />
      <span>אין חיבור לאינטרנט</span>
    </div>
  );
}

export default OfflineBanner;
