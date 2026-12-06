import React from 'react';
import styles from './StatusPill.module.css';

interface StatusPillProps {
  text: string;
  bgColor?: string;
  fgColor?: string;
  leading?: React.ReactNode;
  className?: string;
}

export function StatusPill({ text, bgColor, fgColor, leading, className }: StatusPillProps) {
  const style: React.CSSProperties = {
    ...(bgColor ? { '--pill-bg': bgColor } as React.CSSProperties : {}),
    ...(fgColor ? { '--pill-fg': fgColor } as React.CSSProperties : {}),
  };

  return (
    <span className={`${styles.pill} ${className || ''}`} style={style}>
      {leading}
      {text}
    </span>
  );
}

export default StatusPill;
