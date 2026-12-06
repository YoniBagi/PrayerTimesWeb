import { useState, useEffect } from 'react';
import styles from './PrayersPage.module.css';
import { useMinyanim } from '../data/hooks';
import type { PrayerKind, PrayerSlot } from '../data/models';
import { PRAYER_KIND_DISPLAY } from '../data/models';
import { buildPrayersUiState, countdownLabel, toTimeString } from '../logic/prayerSchedule';
import { sortLessons as _sortLessons } from '../logic/prayerSchedule';
import { civilDate, hebrewDate, timeGreeting, jerusalemNowMinutes, jerusalemDayOfWeek } from '../logic/hebrewDates';
import { LoadStateContent } from '../components/LoadStateContent';
import { HeroSkeleton } from '../components/Skeleton';
import { StatusPill } from '../components/StatusPill';
import { InfoBanner } from '../components/InfoBanner';
import { LiveDot } from '../components/LiveDot';
import { Icon } from '../components/Icon';
import { Card } from '../components/Card';
import { SectionHeader } from '../components/PageHeader';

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
  const [nowMinutes, setNowMinutes] = useState(jerusalemNowMinutes);
  const [selectedKind, setSelectedKind] = useState<PrayerKind | null>(null);

  // Tick every minute
  useEffect(() => {
    const timer = setInterval(() => setNowMinutes(jerusalemNowMinutes()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const dow = jerusalemDayOfWeek();
  const { greeting, icon: greetingIcon } = timeGreeting(nowMinutes);
  const civil = civilDate();
  const hebrew = hebrewDate();

  return (
    <LoadStateContent
      state={minyanState}
      loading={<HeroSkeleton />}
      emptyText="אין מניינים להציג"
      emptyMessage="זמני התפילה יופיעו כאן ברגע שיתעדכנו"
      emptyIcon="schedule"
    >
      {minyanim => {
        const uiState = buildPrayersUiState(minyanim, nowMinutes, dow);
        const kind = selectedKind ?? uiState.defaultKind;
        const nextSlot = uiState.slots[uiState.nextSlotIndex] ?? null;
        const slotsForKind = uiState.slots.filter(s => s.kind === kind);
        const countsByKind = Object.fromEntries(
          (['sahrit', 'mincha', 'arvit'] as PrayerKind[]).map(k => [k, uiState.slots.filter(s => s.kind === k).length])
        );

        const heroPanel = (
          <div className={styles.stickyPanel}>
            {/* Greeting — desktop only inside sticky panel */}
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

            {uiState.isShabbat && (
              <InfoBanner icon="info" text="שבת שלום! הזמנים המוצגים הם לימות החול" />
            )}

            {nextSlot && (
              <NextMinyanHero slot={nextSlot} nowMinutes={nowMinutes} />
            )}

            <div>
              <SectionHeader
                title="כל המניינים היום"
                trailing={`${countsByKind[kind] ?? 0} מניינים`}
              />
              <div style={{ height: 8 }} />
              <KindSelector selected={kind} counts={countsByKind} onSelect={k => setSelectedKind(k)} />
            </div>
          </div>
        );

        const timelinePanel = (
          <Timeline slots={slotsForKind} nextSlot={nextSlot} nowMinutes={nowMinutes} />
        );

        return (
          <div className={styles.scroll}>
            {/* Mobile: flat single column */}
            <div className="mobile-only">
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

              {uiState.isShabbat && (
                <InfoBanner icon="info" text="שבת שלום! הזמנים המוצגים הם לימות החול" />
              )}

              {nextSlot && <NextMinyanHero slot={nextSlot} nowMinutes={nowMinutes} />}

              <div>
                <SectionHeader
                  title="כל המניינים היום"
                  trailing={`${countsByKind[kind] ?? 0} מניינים`}
                />
                <div style={{ height: 8 }} />
                <KindSelector selected={kind} counts={countsByKind} onSelect={k => setSelectedKind(k)} />
              </div>

              {timelinePanel}
            </div>

            {/* Desktop: two-column grid */}
            <div className={`desktop-only ${styles.desktopLayout}`}>
              {heroPanel}
              {timelinePanel}
            </div>
          </div>
        );
      }}
    </LoadStateContent>
  );
}

// ── Next Minyan Hero ──────────────────────────────────────────────────────

function NextMinyanHero({ slot, nowMinutes }: { slot: PrayerSlot; nowMinutes: number }) {
  const minutesUntil = slot.timeMinutes - nowMinutes;
  const isTomorrow = minutesUntil < -60;
  const isNow = !isTomorrow && minutesUntil <= 0;
  const gradient = PRAYER_GRADIENTS[slot.kind];
  const soft = PRAYER_SOFT[slot.kind];

  return (
    <div className={styles.hero}>
      <div className={styles.heroGradient} style={{ background: gradient }}>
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

// ── Kind Selector ─────────────────────────────────────────────────────────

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

// ── Timeline ──────────────────────────────────────────────────────────────

function Timeline({
  slots,
  nextSlot,
  nowMinutes,
}: {
  slots: PrayerSlot[];
  nextSlot: PrayerSlot | null;
  nowMinutes: number;
}) {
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
        let status: SlotStatus = 'upcoming';
        if (slot === nextSlot && slot.timeMinutes >= nowMinutes) status = 'next';
        else if (slot.timeMinutes < nowMinutes) status = 'past';

        const soft = PRAYER_SOFT[slot.kind];
        const isFirst = index === 0;
        const isLast = index === slots.length - 1;

        const cardBg = status === 'next'
          ? soft.bg
          : status === 'past'
          ? 'var(--color-surface-low)'
          : 'var(--color-surface)';

        return (
          <div key={`${slot.kind}-${slot.timeMinutes}`} className={styles.timelineRow}>
            {/* Time column */}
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

            {/* Rail */}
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

            {/* Card */}
            <Card
              className={`${styles.slotCard} ${status === 'past' ? styles['slotCard--past'] : ''}`}
              style={{
                background: cardBg,
                borderColor: status === 'next' ? soft.accent + '72' : undefined,
                borderWidth: status === 'next' ? '1.5px' : undefined,
              }}
            >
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
            </Card>
          </div>
        );
      })}
    </div>
  );
}

// Hide/show helpers
// (Using inline style rather than CSS to avoid creating extra modules)
declare module 'react' {
  interface HTMLAttributes<T> {
    // Allow extra CSS classes
  }
}

export default PrayersPage;
