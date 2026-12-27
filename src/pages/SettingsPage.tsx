import { useNavigate } from 'react-router-dom';
import styles from './SettingsPage.module.css';
import { Card } from '../components/Card';
import { Icon } from '../components/Icon';
import { strings } from '../strings/he';
import { useReminders } from '../reminders/ReminderProvider';
import { MAX_LEAD_MINUTES, MIN_LEAD_MINUTES } from '../logic/minyanReminders';

export function SettingsPage() {
  const navigate = useNavigate();
  const { leadMinutes, setLeadMinutes } = useReminders();

  const back = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <button type="button" className={styles.iconBtn} onClick={back} aria-label={strings.cd_back}>
          <Icon name="arrow_forward" size={20} />
        </button>
        <h1 className={styles.title}>{strings.settings_title}</h1>
      </div>

      <Card className={styles.card}>
        <h2 className={styles.cardTitle}>{strings.reminder_card_title}</h2>
        <div className={styles.stepper}>
          <button
            type="button"
            className={styles.stepBtn}
            onClick={() => setLeadMinutes(leadMinutes - 1)}
            disabled={leadMinutes <= MIN_LEAD_MINUTES}
            aria-label={strings.reminder_decrease}
          >
            <Icon name="remove" size={20} />
          </button>
          <span className={styles.value} aria-live="polite">{leadMinutes}</span>
          <button
            type="button"
            className={styles.stepBtn}
            onClick={() => setLeadMinutes(leadMinutes + 1)}
            disabled={leadMinutes >= MAX_LEAD_MINUTES}
            aria-label={strings.reminder_increase}
          >
            <Icon name="add" size={20} />
          </button>
        </div>
        <p className={styles.hint}>{strings.reminder_lead_hint}</p>
        <p className={styles.hint}>{strings.reminder_web_lead_hint}</p>
      </Card>
    </div>
  );
}

export default SettingsPage;
