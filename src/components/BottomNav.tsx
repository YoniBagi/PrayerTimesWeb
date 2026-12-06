import { NavLink } from 'react-router-dom';
import styles from './BottomNav.module.css';
import { Icon } from './Icon';

const NAV_ITEMS = [
  { to: '/', label: 'חדשות', icon: 'newspaper', end: true },
  { to: '/prayers', label: 'תפילות', icon: 'access_time' },
  { to: '/lessons', label: 'שיעורים', icon: 'menu_book' },
  { to: '/business', label: 'עסקים', icon: 'storefront' },
];

export function BottomNav() {
  return (
    <nav className={styles.nav} aria-label="ניווט ראשי">
      {NAV_ITEMS.map(item => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            `${styles.tab} ${isActive ? styles.active : ''}`
          }
        >
          <div className={styles.iconWrapper}>
            <Icon name={item.icon} size={22} />
          </div>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export default BottomNav;
