import { useState, useMemo } from 'react';
import styles from './LessonsPage.module.css';
import { useLessons } from '../data/hooks';
import type { LessonDayKey, Lesson } from '../data/models';
import { LESSON_DAYS, LESSON_DAY_DISPLAY } from '../data/models';
import { sortLessons } from '../logic/prayerSchedule';
import { parseTimeMinutes } from '../logic/prayerSchedule';
import { todayLessonDay, lessonWeekDates, civilDate, jerusalemNowMinutes } from '../logic/hebrewDates';
import { LoadStateContent } from '../components/LoadStateContent';
import { PageHeader } from '../components/PageHeader';
import { StatusPill } from '../components/StatusPill';
import { LiveDot } from '../components/LiveDot';
import { Icon } from '../components/Icon';
import { Card } from '../components/Card';

export function LessonsPage() {
  const today = useMemo(() => todayLessonDay(), []);
  const [selectedDay, setSelectedDay] = useState<LessonDayKey>(today);
  const lessonsState = useLessons(selectedDay);
  const weekDates = useMemo(() => lessonWeekDates(), []);
  const nowMinutes = useMemo(() => jerusalemNowMinutes(), []);

  const selectedDate = weekDates[selectedDay];
  const isToday = selectedDay === today;
  const subtitle = isToday
    ? `היום · ${civilDate(selectedDate)}`
    : civilDate(selectedDate);

  return (
    <div className={styles.page}>
      <PageHeader title="שיעורי תורה" subtitle={subtitle} />

      {/* Week strip */}
      <div className={styles.strip} role="tablist" aria-label="בחר יום">
        {LESSON_DAYS.map(day => {
          const date = weekDates[day];
          const dayOfMonth = date.getDate();
          const isActive = day === selectedDay;
          const isCurrentDay = day === today;

          return (
            <button
              key={day}
              role="tab"
              aria-selected={isActive}
              className={`${styles.dayBtn} ${isActive ? styles.dayActive : ''}`}
              onClick={() => setSelectedDay(day)}
              aria-label={`יום ${LESSON_DAY_DISPLAY[day]}, ${dayOfMonth}`}
            >
              <span className={styles.dayLabel}>{LESSON_DAY_DISPLAY[day]}</span>
              <span className={styles.dayNum}>{dayOfMonth}</span>
              <div
                className={styles.todayDot}
                style={{
                  background: !isCurrentDay ? 'transparent' : isActive ? 'var(--color-on-primary)' : 'var(--color-primary)',
                }}
              />
            </button>
          );
        })}
      </div>

      <LoadStateContent
        state={lessonsState}
        emptyText={`אין שיעורים ביום ${LESSON_DAY_DISPLAY[selectedDay]}`}
        emptyMessage="בחרו יום אחר בשבוע כדי לראות את השיעורים"
        emptyIcon="menu_book"
      >
        {lessons => (
          <div className={styles.grid}>
            {sortLessons(lessons).map((lesson, i) => (
              <LessonCard
                key={`${lesson.time}-${lesson.subject}-${i}`}
                lesson={lesson}
                isToday={isToday}
                nowMinutes={nowMinutes}
              />
            ))}
          </div>
        )}
      </LoadStateContent>
    </div>
  );
}

function parseLessonTime(time: string): { start: number | null; end: number | null } {
  const parts = time.split('-').map(s => s.trim());
  const start = parseTimeMinutes(parts[0] ?? '');
  const end = parseTimeMinutes(parts[1] ?? '');
  return { start: start ?? null, end: end ?? null };
}

function isLiveAt(lesson: Lesson, nowMinutes: number): boolean {
  const { start, end } = parseLessonTime(lesson.time);
  if (start === null) return false;
  const endTime = end ?? start + 60;
  return nowMinutes >= start && nowMinutes < endTime;
}

function LessonCard({
  lesson,
  isToday,
  nowMinutes,
}: {
  lesson: Lesson;
  isToday: boolean;
  nowMinutes: number;
}) {
  const { start, end } = parseLessonTime(lesson.time);
  const live = isToday && isLiveAt(lesson, nowMinutes);
  const timeRaw = lesson.time.trim();

  return (
    <Card>
      <div className={styles.lessonCard}>
        {/* Time column */}
        <div className={styles.timeCol}>
          {start !== null ? (
            <>
              <span className={styles.timeStart}>{String(Math.floor(start / 60))}:{String(start % 60).padStart(2, '0')}</span>
              {end !== null && (
                <span className={styles.timeEnd}>עד {String(Math.floor(end / 60))}:{String(end % 60).padStart(2, '0')}</span>
              )}
            </>
          ) : timeRaw ? (
            <span className={styles.timeRaw}>{timeRaw}</span>
          ) : null}
        </div>

        {/* Bar */}
        <div className={`${styles.bar} ${live ? styles.barLive : ''}`} />

        {/* Info */}
        <div className={styles.lessonInfo}>
          {live && (
            <StatusPill
              text="מתקיים עכשיו"
              bgColor="var(--color-success-container)"
              fgColor="var(--color-on-success-container)"
              leading={<LiveDot color="var(--color-success)" size={7} />}
            />
          )}
          <span className={styles.lessonSubject}>{lesson.subject || 'שיעור תורה'}</span>
          {lesson.lecturer && (
            <div className={styles.metaRow}>
              <Icon name="person" size={16} />
              <span>{lesson.lecturer}</span>
            </div>
          )}
          {lesson.place && (
            <div className={styles.metaRow}>
              <Icon name="place" size={16} />
              <span>{lesson.place}</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export default LessonsPage;
