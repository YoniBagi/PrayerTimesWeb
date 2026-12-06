import styles from './IconBadge.module.css';
import { Icon } from './Icon';

interface IconBadgeProps {
  icon: string;
  size?: number;
  iconSize?: number;
  bgColor?: string;
  fgColor?: string;
  shape?: 'square' | 'circle';
  className?: string;
}

export function IconBadge({
  icon,
  size = 40,
  iconSize = 20,
  bgColor,
  fgColor,
  shape = 'square',
  className,
}: IconBadgeProps) {
  const radius = shape === 'circle' ? '50%' : `${size * 0.32}px`;
  return (
    <div
      className={`${styles.badge} ${className || ''}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        ...(bgColor ? { background: bgColor } : {}),
        ...(fgColor ? { color: fgColor } : {}),
      }}
    >
      <Icon name={icon} size={iconSize} />
    </div>
  );
}

export default IconBadge;
