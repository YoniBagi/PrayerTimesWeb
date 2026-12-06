import styles from './LiveDot.module.css';

interface LiveDotProps {
  color?: string;
  size?: number;
}

export function LiveDot({ color, size = 8 }: LiveDotProps) {
  return (
    <span
      className={styles.dot}
      style={{
        width: size,
        height: size,
        ...(color ? { '--dot-color': color } as React.CSSProperties : {}),
      }}
    />
  );
}

export default LiveDot;
