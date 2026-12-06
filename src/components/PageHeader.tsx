import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  className?: string;
}

export function PageHeader({ title, subtitle, className }: PageHeaderProps) {
  return (
    <div className={`${styles.header} ${className || ''}`}>
      <h1 className={styles.title}>{title}</h1>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
    </div>
  );
}

interface SectionHeaderProps {
  title: string;
  trailing?: string;
  className?: string;
}

export function SectionHeader({ title, trailing, className }: SectionHeaderProps) {
  return (
    <div className={`${styles.sectionHeader} ${className || ''}`}>
      <span className={styles.sectionTitle}>{title}</span>
      {trailing && <span className={styles.sectionTrailing}>{trailing}</span>}
    </div>
  );
}

export default PageHeader;
