import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useMinyanim } from '../data/hooks';
import type { Minyan } from '../data/models';
import {
  markSiteOpen,
  readLeadMinutes,
  readReminders,
  siteStayedOpen,
  writeLeadMinutes,
  writeReminders,
} from '../data/reminderStore';
import {
  applyLeadMinutesToReminders,
  buildReminder,
  clampLeadMinutes,
  dropMissedAfterClose,
  minutesUntilMinyan,
  notificationBody,
  notificationTitle,
  reminderKey,
  reminderKeyOf,
  reconcileReminders,
  type MinyanReminder,
  type ReminderTarget,
} from '../logic/minyanReminders';
import { toTimeString } from '../logic/prayerSchedule';

interface ReminderContextValue {
  reminders: MinyanReminder[];
  leadMinutes: number;
  permissionDenied: boolean;
  toast: string | null;
  isOn: (date: string, kind: ReminderTarget['kind'], timeMinutes: number) => boolean;
  toggle: (target: ReminderTarget) => Promise<void>;
  setLeadMinutes: (minutes: number) => void;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

const CHECK_MS = 1000;
const TOAST_MS = 4000;

export function ReminderProvider({ children }: { children: ReactNode }) {
  const minyanState = useMinyanim();
  const navigate = useNavigate();
  const [reminders, setReminders] = useState<MinyanReminder[]>(() => readReminders());
  const [leadMinutes, setLeadMinutesState] = useState(() => readLeadMinutes());
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const allowLateRef = useRef(false);
  const minyanimRef = useRef<Minyan[] | null>(null);
  const remindersRef = useRef(reminders);
  const leadRef = useRef(leadMinutes);

  remindersRef.current = reminders;
  leadRef.current = leadMinutes;

  const minyanim = minyanState.status === 'success' ? minyanState.data : null;
  minyanimRef.current = minyanim;

  const persist = useCallback((next: MinyanReminder[]) => {
    remindersRef.current = next;
    setReminders(next);
    writeReminders(next);
  }, []);

  const showNotification = useCallback((reminder: MinyanReminder) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const now = new Date();
    const title = notificationTitle(reminder.kind, reminder.time);
    const body = notificationBody(minutesUntilMinyan(reminder.date, reminder.time, now), reminder.places);
    const notification = new Notification(title, { body });
    notification.onclick = () => {
      window.focus();
      navigate('/prayers');
      notification.close();
    };
  }, [navigate]);

  const checkReminders = useCallback(() => {
    const currentMinyanim = minyanimRef.current;
    if (!currentMinyanim) return;
    const now = new Date();
    const result = reconcileReminders(
      remindersRef.current,
      currentMinyanim,
      now,
      allowLateRef.current,
    );
    for (const due of result.due) showNotification(due);
    const same =
      result.reminders.length === remindersRef.current.length &&
      result.reminders.every((reminder, index) => {
        const prev = remindersRef.current[index];
        return prev && reminderKeyOf(prev) === reminderKeyOf(reminder) && prev.notifyAt === reminder.notifyAt
          && prev.places.join('|') === reminder.places.join('|');
      });
    if (!same || result.due.length > 0) persist(result.reminders);
  }, [persist, showNotification]);

  useEffect(() => {
    const stayedOpen = siteStayedOpen();
    allowLateRef.current = stayedOpen;
    if (!stayedOpen) {
      persist(dropMissedAfterClose(readReminders(), new Date()));
    }
    markSiteOpen();
  }, [persist]);

  useEffect(() => {
    if (!minyanim) return;
    checkReminders();
  }, [minyanim, checkReminders]);

  useEffect(() => {
    const timer = window.setInterval(() => checkReminders(), CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkReminders();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', checkReminders);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkReminders);
    };
  }, [checkReminders]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const isOn = useCallback((date: string, kind: ReminderTarget['kind'], timeMinutes: number) => {
    const key = reminderKey(date, kind, toTimeString(timeMinutes));
    return reminders.some(reminder => reminderKeyOf(reminder) === key);
  }, [reminders]);

  const toggle = useCallback(async (target: ReminderTarget) => {
    const key = reminderKey(target.date, target.kind, toTimeString(target.timeMinutes));
    const existing = remindersRef.current.find(reminder => reminderKeyOf(reminder) === key);
    if (existing) {
      persist(remindersRef.current.filter(reminder => reminderKeyOf(reminder) !== key));
      return;
    }

    if (typeof Notification === 'undefined') {
      setPermissionDenied(true);
      return;
    }
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      setPermissionDenied(true);
      return;
    }
    setPermissionDenied(false);

    const reminder = buildReminder(target, new Date(), leadRef.current, 'activate');
    if (!reminder) return;
    persist([...remindersRef.current.filter(item => reminderKeyOf(item) !== key), reminder]);
    allowLateRef.current = true;
    setToast('web-open-only');
    if (new Date(reminder.notifyAt).getTime() <= Date.now()) {
      checkReminders();
    }
  }, [checkReminders, persist]);

  const setLeadMinutes = useCallback((minutes: number) => {
    const next = clampLeadMinutes(minutes);
    leadRef.current = next;
    setLeadMinutesState(next);
    writeLeadMinutes(next);
    persist(applyLeadMinutesToReminders(remindersRef.current, next, new Date()));
    checkReminders();
  }, [checkReminders, persist]);

  const value = useMemo<ReminderContextValue>(() => ({
    reminders,
    leadMinutes,
    permissionDenied,
    toast,
    isOn,
    toggle,
    setLeadMinutes,
  }), [reminders, leadMinutes, permissionDenied, toast, isOn, toggle, setLeadMinutes]);

  return <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>;
}

export function useReminders(): ReminderContextValue {
  const value = useContext(ReminderContext);
  if (!value) throw new Error('useReminders must be used within ReminderProvider');
  return value;
}
