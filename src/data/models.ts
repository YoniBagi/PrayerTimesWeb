// ---------------------------------------------------------------------------
// Prayer
// ---------------------------------------------------------------------------

export type PrayerKind = 'sahrit' | 'mincha' | 'arvit';

export const PRAYER_KINDS: PrayerKind[] = ['sahrit', 'mincha', 'arvit'];

export const PRAYER_KIND_DISPLAY: Record<PrayerKind, string> = {
  sahrit: 'שחרית',
  mincha: 'מנחה',
  arvit: 'ערבית',
};

export interface Minyan {
  place: string;
  /** Minutes since midnight. */
  timeMinutes: number;
  kind: PrayerKind;
  navUri?: string;
}

export interface PrayerPlace {
  name: string;
  /** Ready-to-use Google Maps URL. */
  navUri: string;
}

export interface PrayerSlot {
  kind: PrayerKind;
  timeMinutes: number;
  places: PrayerPlace[];
}

export interface PrayersUiState {
  slots: PrayerSlot[];
  nextSlotIndex: number;
  defaultKind: PrayerKind;
  isShabbat: boolean;
  nowMinutes: number;
}

// ---------------------------------------------------------------------------
// Lessons
// ---------------------------------------------------------------------------

export type LessonDayKey = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday';

export const LESSON_DAYS: LessonDayKey[] = [
  'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
];

export const LESSON_DAY_DISPLAY: Record<LessonDayKey, string> = {
  sunday: "א'",
  monday: "ב'",
  tuesday: "ג'",
  wednesday: "ד'",
  thursday: "ה'",
  friday: "ו'",
};

export interface Lesson {
  subject: string;
  lecturer: string;
  place: string;
  time: string;
}

// ---------------------------------------------------------------------------
// Business
// ---------------------------------------------------------------------------

export interface BusinessCategory {
  id: string;
  name: string;
  iconUrl: string;
}

export interface Store {
  id: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  iconUrl: string;
  openingHours: Record<string, string>;
}

export interface CategoryWithStores {
  category: BusinessCategory;
  stores: Store[];
}

// ---------------------------------------------------------------------------
// News
// ---------------------------------------------------------------------------

export type NewsItem =
  | {
      type: 'article';
      id: string;
      title: string;
      contentHtml: string;
      date: string;
      imageUrl?: string;
    }
  | { type: 'imageOnly'; id: string; imageUrl: string };

// ---------------------------------------------------------------------------
// Load state
// ---------------------------------------------------------------------------

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string }
  | { status: 'empty' };
