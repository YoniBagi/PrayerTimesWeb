import React from 'react';
import styles from './TactileButton.module.css';

interface TactileButtonProps {
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  bgColor?: string;
  fgColor?: string;
  lipColor?: string;
  height?: number;
  paddingX?: number;
  disabled?: boolean;
  'aria-label'?: string;
}

export function TactileButton({
  onClick,
  children,
  className,
  bgColor,
  fgColor,
  lipColor,
  height = 48,
  paddingX = 20,
  disabled = false,
  'aria-label': ariaLabel,
}: TactileButtonProps) {
  const style: React.CSSProperties = {
    ...(bgColor ? { '--btn-bg': bgColor } as React.CSSProperties : {}),
    ...(fgColor ? { '--btn-fg': fgColor } as React.CSSProperties : {}),
    ...(lipColor ? { '--lip-color': lipColor } as React.CSSProperties : {}),
  };

  return (
    <div
      className={`${styles.wrapper} ${className || ''}`}
      style={style}
      onClick={!disabled ? onClick : undefined}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-disabled={disabled}
      onKeyDown={e => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) onClick();
      }}
    >
      <div className={styles.lip} />
      <div
        className={styles.face}
        style={{ height, paddingLeft: paddingX, paddingRight: paddingX, opacity: disabled ? 0.45 : 1 }}
      >
        {children}
      </div>
    </div>
  );
}

export default TactileButton;
