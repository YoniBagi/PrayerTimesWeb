import { NavLink, useLocation } from 'react-router-dom';
import styles from './TopNav.module.css';
import { BrandMark } from './BrandMark';
import { Icon } from './Icon';
import { AccountMenu } from './AccountMenu';

const NAV_ITEMS = [
  { to: '/', label: 'חדשות', icon: 'newspaper', end: true },
  { to: '/prayers', label: 'תפילות', icon: 'access_time' },
  { to: '/lessons', label: 'שיעורים', icon: 'menu_book' },
  { to: '/business', label: 'עסקים', icon: 'storefront' },
];

const MAIN_PATHS = new Set(['/', '/prayers', '/lessons', '/business']);

export function TopNav() {
  const { pathname } = useLocation();
  const showAccount = MAIN_PATHS.has(pathname);

  return (
    <header className={styles.nav} role="banner">
      <div className={styles.inner}>
        <NavLink to="/" className={styles.brand} aria-label="קהילת שורק - דף הבית">
          <BrandMark size={36} />
          <div className={styles.brandText}>
            <span className={styles.brandName}>קהילת שורק</span>
            <span className={styles.brandSubtitle}>מועצה אזורית נחל שורק</span>
          </div>
        </NavLink>

        <nav className={styles.navLinks} aria-label="ניווט ראשי">
          {NAV_ITEMS.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.active : ''}`
              }
            >
              <Icon name={item.icon} size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        {showAccount && <AccountMenu />}
      </div>
    </header>
  );
}

export default TopNav;
