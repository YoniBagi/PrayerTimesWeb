import React from 'react';
import styles from './LoadStateContent.module.css';
import type { LoadState } from '../data/models';
import { Icon } from './Icon';

interface LoadStateContentProps<T> {
  state: LoadState<T>;
  children: (data: T) => React.ReactNode;
  loading?: React.ReactNode;
  emptyText?: string;
  emptyMessage?: string;
  emptyIcon?: string;
  errorText?: string;
  isOffline?: boolean;
  onRetry?: () => void;
}

export function LoadStateContent<T>({
  state,
  children,
  loading,
  emptyText = 'אין נתונים להציג',
  emptyMessage,
  emptyIcon = 'info',
  errorText,
  isOffline = false,
  onRetry,
}: LoadStateContentProps<T>) {
  if (state.status === 'loading') {
    return <>{loading ?? <DefaultLoadingSkeleton />}</>;
  }

  if (state.status === 'error') {
    return (
      <div className={styles.center}>
        <Icon name="wifi_off" size={48} className={styles.emptyIcon} />
        <p className={styles.emptyTitle}>{errorText ?? 'שגיאה בטעינת הנתונים'}</p>
        <p className={styles.emptyMessage}>{state.message}</p>
        {onRetry && (
          <button className={styles.retryBtn} onClick={onRetry}>
            נסה שוב
          </button>
        )}
      </div>
    );
  }

  if (state.status === 'empty') {
    return (
      <div className={styles.center}>
        {isOffline ? (
          <>
            <Icon name="wifi_off" size={48} className={styles.emptyIcon} />
            <p className={styles.emptyTitle}>אין חיבור לאינטרנט</p>
            <p className={styles.emptyMessage}>בדקו את החיבור ורעננו את הדף</p>
          </>
        ) : (
          <>
            <Icon name={emptyIcon} size={48} className={styles.emptyIcon} />
            <p className={styles.emptyTitle}>{emptyText}</p>
            {emptyMessage && <p className={styles.emptyMessage}>{emptyMessage}</p>}
          </>
        )}
      </div>
    );
  }

  return <>{children(state.data)}</>;
}

function DefaultLoadingSkeleton() {
  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {[80, 60, 80, 60].map((h, i) => (
        <div
          key={i}
          style={{
            height: h,
            borderRadius: 16,
            background: 'var(--color-surface-container)',
            animation: 'shimmer 1.5s ease-in-out infinite',
          }}
        />
      ))}
    </div>
  );
}
