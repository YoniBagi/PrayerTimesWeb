import styles from './Skeleton.module.css';

interface SkeletonBlockProps {
  width?: string;
  height?: number;
  borderRadius?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function SkeletonBlock({ width = '100%', height = 20, borderRadius, className, style }: SkeletonBlockProps) {
  return (
    <div
      className={`${styles.block} ${className || ''}`}
      style={{ width, height, ...(borderRadius ? { borderRadius } : {}), ...style }}
      aria-hidden="true"
    />
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className={styles.list} aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonBlock key={i} height={80} borderRadius="var(--radius-lg)" />
      ))}
    </div>
  );
}

export function HeroSkeleton() {
  return (
    <div className={styles.list}>
      <SkeletonBlock width="40%" height={28} />
      <SkeletonBlock width="60%" height={16} />
      <SkeletonBlock height={200} className={styles.hero} />
      <SkeletonBlock height={80} />
      <SkeletonBlock height={80} />
    </div>
  );
}
