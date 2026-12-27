import { useState, useEffect } from 'react';
import styles from './PrayersPage.module.css';
import { useMinyanim } from '../data/hooks';
import type { PrayerKind, PrayerSlot } from '../data/models';
import { PRAYER_KIND_DISPLAY } from '../data/models';
import { buildSlotsForDay, countdownLabel, toTimeString } from '../logic/prayerSchedule';
import { civilDate, hebrewDate, timeGreeting } from '../logic/hebrewDates';
import { addDays, dayOfWeekForDate, jerusalemDate, jerusalemDayOfWeek, jerusalemNowMinutes } from '../logic/jerusalemClock';
import {
  canShowReminderBell,
  hasMinyanStarted,
  reminderTargetForSlot,
} from '../logic/minyanReminders';
import { LoadStateContent } from '../components/LoadStateContent';
import { HeroSkeleton } from '../components/Skeleton';
import { StatusPill } from '../components/StatusPill';
import { InfoBanner } from '../components/InfoBanner';
import { LiveDot } from '../components/LiveDot';
import { Icon } from '../components/Icon';
import { Card } from '../components/Card';
import { SectionHeader } from '../components/PageHeader';
import { ReminderBell } from '../components/ReminderBell';
import { useReminders } from '../reminders/ReminderProvider';
import { strings } from '../strings/he';

const PRAYER_ICONS: Record<PrayerKind, string> = {
  sahrit: 'wb_twilight',
  mincha: 'wb_sunny',
  arvit: 'nights_stay',
};

const PRAYER_GRADIENTS: Record<PrayerKind, string> = {
  sahrit: 'linear-gradient(135deg, #F0922E, #C9485A)',
  mincha: 'linear-gradient(135deg, #2E9AE6, #1D5FC0)',
  arvit: 'linear-gradient(135deg, #4A47A8, #1C1D4D)',
};

const PRAYER_SOFT: Record<PrayerKind, { bg: string; fg: string; accent: string }> = {
  sahrit: { bg: 'var(--dawn-soft)', fg: 'var(--dawn-on-soft)', accent: 'var(--dawn-accent)' },
  mincha: { bg: 'var(--day-soft)',  fg: 'var(--day-on-soft)',  accent: 'var(--day-accent)'  },
  arvit:  { bg: 'var(--night-soft)',fg: 'var(--night-on-soft)',accent: 'var(--night-accent)' },
};

type SlotStatus = 'past' | 'next' | 'upcoming';

export function PrayersPage() {
  const minyanState = useMinyanim();
  const [now, setNow] = useState(() => new Date());
  const [selectedKind, setSelectedKind] = useState<PrayerKind | null>(null);
  const reminders = useReminders();

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const nowMinutes = jerusalemNowMinutes(now);
  const dow = jerusalemDayOfWeek(now);
  const today = jerusalemDate(now);
  const { greeting, icon: greetingIcon } = timeGreeting(nowMinutes);
  const civil = civilDate(now);
  const hebrew = hebrewDate(now);

  return (
    <LoadStateContent
      state={minyanState}
      loading={<HeroSkeleton />}
      emptyText="אין מניינים להציג"
      emptyMessage="זמני התפילה יופיעו כאן ברגע שיתעדכנו"
      emptyIcon="schedule"
    >
      {minyanim => {
        const todaySlots = buildSlotsForDay(minyanim, dow);
        const nextToday = todaySlots.find(slot => !hasMinyanStarted(today, slot.timeMinutes, now)) ?? null;
        const isTomorrow = !nextToday && todaySlots.length > 0;
        const tomorrow = addDays(today, 1);
        const tomorrowSlots = buildSlotsForDay(minyanim, dayOfWeekForDate(tomorrow));
        const heroSlot = isTomorrow ? (tomorrowSlots[0] ?? null) : nextToday;
        const heroDate = isTomorrow ? tomorrow : today;
        const defaultKind = heroSlot?.kind ?? 'sahrit';
        const kind = selectedKind ?? defaultKind;
        const slotsForKind = todaySlots.filter(s => s.kind === kind);
        const countsByKind = Object.fromEntries(
          (['sahrit', 'mincha', 'arvit'] as PrayerKind[]).map(k => [k, todaySlots.filter(s => s.kind === k).length])
        );
        const isShabbat = dow === 6;

        const greetingBlock = (
          <div className={styles.greeting}>
            <div className={styles.greetingText}>
              <span className={styles.greetingTitle}>{greeting}</span>
              <span className={styles.civilDate}>{civil}</span>
              {hebrew && <span className={styles.hebrewDate}>{hebrew}</span>}
            </div>
            <div className={styles.greetingIcon}>
              <Icon name={greetingIcon} size={28} />
            </div>
          </div>
        );

        const banners = (
          <>
            {reminders.permissionDenied && (
              <InfoBanner
                icon="error"
                text={strings.reminder_permission_denied}
                bgColor="var(--color-error-container)"
                fgColor="var(--color-on-error-container)"
              />
            )}
            {isShabbat && (
              <InfoBanner icon="info" text="שבת שלום! הזמנים המוצגים הם לימות החול" />
            )}
          </>
        );

        const hero = heroSlot && heroDate ? (
          <NextMinyanHero
            slot={heroSlot}
            date={heroDate}
            now={now}
            nowMinutes={nowMinutes}
            isTomorrow={isTomorrow}
            todayDayOfWeek={dow}
          />
        ) : null;

        const selector = (
          <div>
            <SectionHeader
              title="כל המניינים היום"
              trailing={`${countsByKind[kind] ?? 0} מניינים`}
            />
            <div style={{ height: 8 }} />
            <KindSelector selected={kind} counts={countsByKind} onSelect={k => setSelectedKind(k)} />
          </div>
        );

        const timelinePanel = (
          <Timeline
            slots={slotsForKind}
            nextSlot={nextToday}
            now={now}
            today={today}
            todayDayOfWeek={dow}
          />
        );

        return (
          <div className={styles.scroll}>
            <div className="mobile-only">
              {greetingBlock}
              {banners}
              {hero}
              {selector}
              {timelinePanel}
            </div>

            <div className={`desktop-only ${styles.desktopLayout}`}>
              <div className={styles.stickyPanel}>
                {greetingBlock}
                {banners}
                {hero}
                {selector}
              </div>
              {timelinePanel}
            </div>
          </div>
        );
      }}
    </LoadStateContent>
  );
}

function NextMinyanHero({
  slot,
  date,
  now,
  nowMinutes,
  isTomorrow,
  todayDayOfWeek,
}: {
  slot: PrayerSlot;
  date: string;
  now: Date;
  nowMinutes: number;
  isTomorrow: boolean;
  todayDayOfWeek: number;
}) {
  const reminders = useReminders();
  const minutesUntil = isTomorrow
    ? slot.timeMinutes - nowMinutes - 24 * 60
    : slot.timeMinutes - nowMinutes;
  const isNow = !isTomorrow && minutesUntil <= 0;
  const gradient = PRAYER_GRADIENTS[slot.kind];
  const soft = PRAYER_SOFT[slot.kind];
  const started = hasMinyanStarted(date, slot.timeMinutes, now);
  const showBell = canShowReminderBell({
    todayDayOfWeek,
    isTomorrowCard: isTomorrow,
    minyanStarted: started,
  });
  const active = reminders.isOn(date, slot.kind, slot.timeMinutes);

  return (
    <div className={styles.hero}>
      <div className={`${styles.heroGradient} ${showBell ? styles.heroGradientWithBell : ''}`} style={{ background: gradient }}>
        <span className={`material-symbols-rounded ${styles.heroDecorIcon}`} aria-hidden="true">
          {PRAYER_ICONS[slot.kind]}
        </span>

        <div className={styles.heroTop}>
          <StatusPill
            text={PRAYER_KIND_DISPLAY[slot.kind]}
            bgColor="rgba(255,255,255,.2)"
            fgColor="white"
            leading={<Icon name={PRAYER_ICONS[slot.kind]} size={16} style={{ color: 'white' }} />}
          />
          <StatusPill
            text={countdownLabel(minutesUntil)}
            bgColor={isNow ? 'var(--color-sun)' : 'white'}
            fgColor={isNow ? 'var(--color-on-sun)' : '#261900'}
            leading={minutesUntil > -60 ? <LiveDot color={isNow ? 'var(--color-on-sun)' : 'var(--color-error)'} size={7} /> : undefined}
          />
        </div>

        <div className={styles.heroLabel}>{isTomorrow ? 'המניין הראשון מחר' : 'המניין הבא'}</div>
        <div className={styles.heroTime}>{toTimeString(slot.timeMinutes)}</div>
        {showBell && (
          <div className={styles.heroBell}>
            <ReminderBell
              kind={slot.kind}
              timeMinutes={slot.timeMinutes}
              active={active}
              variant="hero"
              onToggle={() => {
                void reminders.toggle(reminderTargetForSlot(slot, date));
              }}
            />
          </div>
        )}
      </div>

      <div className={styles.heroPlaces} style={{ background: 'var(--color-surface)' }}>
        {slot.places.map((place, i) => (
          <div key={place.name}>
            {i > 0 && <div className={styles.divider} />}
            <div className={styles.placeRow}>
              <Icon name="place" size={18} style={{ color: soft.accent, flexShrink: 0 }} />
              <span className={styles.placeName}>{place.name}</span>
              <a href={place.navUri} target="_blank" rel="noopener noreferrer" className={styles.navBtn}>
                <Icon name="navigation" size={16} />
                נווט
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function KindSelector({
  selected,
  counts: _counts,
  onSelect,
}: {
  selected: PrayerKind;
  counts: Record<string, number>;
  onSelect: (k: PrayerKind) => void;
}) {
  const kinds: PrayerKind[] = ['sahrit', 'mincha', 'arvit'];
  return (
    <div className={styles.selector} role="tablist">
      {kinds.map(kind => {
        const isActive = kind === selected;
        const accent = PRAYER_SOFT[kind].accent;
        return (
          <button
            key={kind}
            role="tab"
            aria-selected={isActive}
            className={`${styles.selectorBtn} ${isActive ? styles.selectorActive : ''}`}
            onClick={() => onSelect(kind)}
            style={isActive ? { color: accent } : undefined}
          >
            <Icon name={PRAYER_ICONS[kind]} size={18} />
            {PRAYER_KIND_DISPLAY[kind]}
          </button>
        );
      })}
    </div>
  );
}

function Timeline({
  slots,
  nextSlot,
  now,
  today,
  todayDayOfWeek,
}: {
  slots: PrayerSlot[];
  nextSlot: PrayerSlot | null;
  now: Date;
  today: string;
  todayDayOfWeek: number;
}) {
  const reminders = useReminders();

  if (slots.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--color-on-surface-variant)', fontSize: '.875rem' }}>
        אין מניינים לסוג זה היום
      </div>
    );
  }

  return (
    <div className={styles.timeline}>
      {slots.map((slot, index) => {
        const started = hasMinyanStarted(today, slot.timeMinutes, now);
        let status: SlotStatus = 'upcoming';
        if (slot === nextSlot && !started) status = 'next';
        else if (started) status = 'past';

        const soft = PRAYER_SOFT[slot.kind];
        const isFirst = index === 0;
        const isLast = index === slots.length - 1;
        const showBell = canShowReminderBell({
          todayDayOfWeek,
          isTomorrowCard: false,
          minyanStarted: started,
        });
        const active = reminders.isOn(today, slot.kind, slot.timeMinutes);

        const cardBg = status === 'next'
          ? soft.bg
          : status === 'past'
          ? 'var(--color-surface-low)'
          : 'var(--color-surface)';

        return (
          <div key={`${slot.kind}-${slot.timeMinutes}`} className={styles.timelineRow}>
            <div className={styles.timeCol}>
              <div
                className={styles.timeText}
                style={{ color: status === 'next' ? soft.accent : status === 'past' ? 'var(--color-on-surface-variant)' : 'var(--color-on-surface)' }}
              >
                {toTimeString(slot.timeMinutes)}
              </div>
              {status === 'past' && <div className={styles.timeStatus}>התקיים</div>}
              {status === 'next' && (
                <div className={styles.timeStatus} style={{ color: soft.accent, fontWeight: 600 }}>הבא</div>
              )}
            </div>

            <div className={styles.rail}>
              <div
                className={styles.railLine}
                style={{
                  top: isFirst ? 26 : 0,
                  bottom: isLast ? 'calc(100% - 26px)' : 0,
                }}
              />
              <div className={styles.railDot}>
                {status === 'next' && <LiveDot color={soft.accent} size={14} />}
                {status === 'past' && (
                  <div className={styles.railDotPast}>
                    <Icon name="check" size={10} style={{ color: 'var(--color-on-surface-variant)' }} />
                  </div>
                )}
                {status === 'upcoming' && (
                  <div className={styles.railDotUpcoming} style={{ borderColor: soft.accent }} />
                )}
              </div>
            </div>

            <Card
              className={`${styles.slotCard} ${status === 'past' ? styles['slotCard--past'] : ''}`}
              style={{
                background: cardBg,
                borderColor: status === 'next' ? soft.accent + '72' : undefined,
                borderWidth: status === 'next' ? '1.5px' : undefined,
              }}
            >
              <div className={styles.slotCardInner}>
                <div className={styles.slotPlaces}>
                  {slot.places.map((place, pi) => (
                    <div key={place.name}>
                      {pi > 0 && <div className={styles.divider} />}
                      <div className={styles.placeRow}>
                        <span className={styles.placeName}>{place.name}</span>
                        <a
                          href={place.navUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.navBtn}
                          style={{ color: soft.accent }}
                          aria-label={`ניווט ל${place.name}`}
                        >
                          <Icon name="navigation" size={16} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
                {showBell && (
                  <ReminderBell
                    kind={slot.kind}
                    timeMinutes={slot.timeMinutes}
                    active={active}
                    onToggle={() => {
                      void reminders.toggle(reminderTargetForSlot(slot, today));
                    }}
                  />
                )}
              </div>
            </Card>
          </div>
        );
      })}
    </div>
  );
}

export default PrayersPage;
