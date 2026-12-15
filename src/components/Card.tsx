import React from 'react';
import styles from './Card.module.css';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
  'aria-label'?: string;
}

export function Card({ children, className, onClick, style, 'aria-label': ariaLabel }: CardProps) {
  const cls = [
    styles.card,
    onClick ? styles['card--clickable'] : '',
    className || '',
  ].join(' ');

  if (onClick) {
    return (
      <div
        className={cls}
        onClick={onClick}
        role="button"
        tabIndex={0}
        style={style}
        aria-label={ariaLabel}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onClick()}
      >
        {children}
      </div>
    );
  }

  return (
    <div className={cls} style={style}>
      {children}
    </div>
  );
}

export default Card;
