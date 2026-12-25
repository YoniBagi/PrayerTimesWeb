import { Link } from 'react-router-dom';
import styles from './MobileTopBar.module.css';
import { BrandMark } from './BrandMark';
import { AccountMenu } from './AccountMenu';
import { strings } from '../strings/he';

export function MobileTopBar() {
  return (
    <header className={styles.bar} role="banner">
      <Link to="/" className={styles.brand} aria-label={strings.app_name}>
        <BrandMark size={32} />
        <span className={styles.name}>{strings.app_name}</span>
      </Link>
      <AccountMenu />
    </header>
  );
}

export default MobileTopBar;
