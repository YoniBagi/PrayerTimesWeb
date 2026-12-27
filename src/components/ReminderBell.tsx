import styles from './ReminderBell.module.css';
import { Icon } from './Icon';
import { PRAYER_KIND_DISPLAY, type PrayerKind } from '../data/models';
import { strings } from '../strings/he';
import { toTimeString } from '../logic/prayerSchedule';

interface ReminderBellProps {
  kind: PrayerKind;
  timeMinutes: number;
  active: boolean;
  variant?: 'row' | 'hero';
  onToggle: () => void;
}

export function ReminderBell({
  kind,
  timeMinutes,
  active,
  variant = 'row',
  onToggle,
}: ReminderBellProps) {
  const time = toTimeString(timeMinutes);
  const label = active
    ? strings.cd_reminder_off(PRAYER_KIND_DISPLAY[kind], time)
    : strings.cd_reminder_on(PRAYER_KIND_DISPLAY[kind], time);

  return (
    <button
      type="button"
      className={`${styles.bell} ${variant === 'hero' ? styles.hero : ''} ${active ? styles.active : ''}`}
      aria-label={label}
      aria-pressed={active}
      onClick={event => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <Icon name="notifications" size={22} fill={active} />
    </button>
  );
}

export default ReminderBell;
