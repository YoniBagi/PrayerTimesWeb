import styles from './InfoBanner.module.css';
import { Icon } from './Icon';

interface InfoBannerProps {
  icon: string;
  text: string;
  bgColor?: string;
  fgColor?: string;
  className?: string;
}

export function InfoBanner({ icon, text, bgColor, fgColor, className }: InfoBannerProps) {
  return (
    <div
      className={`${styles.banner} ${className || ''}`}
      style={{
        ...(bgColor ? { background: bgColor } : {}),
        ...(fgColor ? { color: fgColor } : {}),
      }}
    >
      <Icon name={icon} size={20} style={{ flexShrink: 0 }} />
      <span>{text}</span>
    </div>
  );
}

export default InfoBanner;
