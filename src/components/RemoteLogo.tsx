import { useState } from 'react';
import styles from './RemoteLogo.module.css';

function initialsOf(name: string): string {
  return name
    .split(/[\s\-'"]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0])
    .join('') || '•';
}

interface RemoteLogoProps {
  url: string;
  name: string;
  size?: number;
  borderRadius?: string;
  className?: string;
}

export function RemoteLogo({ url, name, size = 40, borderRadius, className }: RemoteLogoProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const showImage = url && !failed;

  return (
    <div
      className={`${styles.wrapper} ${className || ''}`}
      style={{ width: size, height: size, ...(borderRadius ? { borderRadius } : {}) }}
    >
      {!loaded && <span className={styles.initials}>{initialsOf(name)}</span>}
      {showImage && (
        <img
          src={url}
          alt={`לוגו ${name}`}
          className={styles.img}
          style={{ display: loaded ? 'block' : 'none' }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

export default RemoteLogo;
