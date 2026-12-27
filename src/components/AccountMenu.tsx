import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styles from './AccountMenu.module.css';
import { Icon } from './Icon';
import { useAuth } from '../auth/AuthContext';
import { strings } from '../strings/he';

export function AccountMenu() {
  const { session, requestLogin, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (session.kind !== 'signedIn' && session.kind !== 'guest') return null;

  const identity =
    session.kind === 'signedIn' ? session.email || session.displayName : null;

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        className={styles.iconBtn}
        aria-label={strings.cd_account}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(value => !value)}
      >
        <Icon name="account_circle" size={24} />
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          {session.kind === 'signedIn' ? (
            <>
              {identity && (
                <div className={styles.identity}>
                  <span className={styles.signedIn}>{strings.auth_signed_in_as}</span>
                  <span className={styles.label}>{identity}</span>
                </div>
              )}
              <button
                type="button"
                className={styles.item}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate('/settings');
                }}
              >
                {strings.settings_nav}
              </button>
              <button
                type="button"
                className={styles.item}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  void signOut();
                }}
              >
                {strings.auth_sign_out}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={styles.item}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate('/settings');
                }}
              >
                {strings.settings_nav}
              </button>
              <button
                type="button"
                className={styles.item}
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  requestLogin();
                }}
              >
                {strings.auth_sign_in_to_account}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default AccountMenu;
