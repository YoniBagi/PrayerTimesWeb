import styles from './ReminderToast.module.css';
import { strings } from '../strings/he';
import { useReminders } from '../reminders/ReminderProvider';

export function ReminderToast() {
  const { toast } = useReminders();
  if (!toast) return null;
  return (
    <div className={styles.toast} role="status">
      {strings.reminder_web_open_only}
    </div>
  );
}

export default ReminderToast;
