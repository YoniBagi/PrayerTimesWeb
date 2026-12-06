import React from 'react';

interface IconProps {
  name: string;
  size?: number;
  fill?: boolean;
  weight?: number;
  className?: string;
  style?: React.CSSProperties;
  'aria-hidden'?: boolean;
  'aria-label'?: string;
}

/** Renders a Material Symbols Rounded icon using font ligatures. */
export const Icon: React.FC<IconProps> = ({
  name,
  size = 24,
  fill = false,
  weight = 400,
  className,
  style,
  'aria-hidden': ariaHidden = true,
  'aria-label': ariaLabel,
}) => (
  <span
    className={`material-symbols-rounded ${className || ''}`}
    aria-hidden={ariaHidden}
    aria-label={ariaLabel}
    style={{
      fontSize: size,
      fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' ${size}`,
      ...style,
    }}
  >
    {name}
  </span>
);

export default Icon;
