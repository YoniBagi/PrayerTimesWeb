import { useState, useEffect, useRef } from 'react';
import { ref, onValue, off, type DataSnapshot } from 'firebase/database';
import { db } from '../firebase';
import type {
  Minyan,
  PrayerKind,
  Lesson,
  LessonDayKey,
  Store,
  CategoryWithStores,
  NewsItem,
  LoadState,
} from './models';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function parseTimeMinutes(time: string): number | null {
  const parts = time.trim().split(':');
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function parseLesson(child: DataSnapshot): Lesson | null {
  const place = child.child('place').val() as string | null;
  if (!place) return null;
  return {
    place,
    time: (child.child('time').val() as string) || '',
    subject: (child.child('subject').val() as string) || '',
    lecturer: (child.child('lecturer').val() as string) || '',
  };
}

// ---------------------------------------------------------------------------
// Minyanim — live feed from sahrit + mincha + arvit
// ---------------------------------------------------------------------------

export function useMinyanim(): LoadState<Minyan[]> {
  const [state, setState] = useState<LoadState<Minyan[]>>({ status: 'loading' });

  useEffect(() => {
    const kinds: PrayerKind[] = ['sahrit', 'mincha', 'arvit'];
    const results: Record<PrayerKind, Minyan[]> = { sahrit: [], mincha: [], arvit: [] };
    const loaded: Record<PrayerKind, boolean> = { sahrit: false, mincha: false, arvit: false };
    let cancelled = false;

    const dbRefs = kinds.map(kind => {
      const r = ref(db, kind);
      onValue(
        r,
        snapshot => {
          if (cancelled) return;
          const minyanim: Minyan[] = [];
          snapshot.forEach(child => {
            const place = child.child('place').val() as string | null;
            const timeStr = child.child('time').val() as string | null;
            if (!place || !timeStr) return;
            const timeMinutes = parseTimeMinutes(timeStr);
            if (timeMinutes === null) return;
            const navUri = child.child('nav').val() as string | null;
            minyanim.push({ place, timeMinutes, kind, ...(navUri ? { navUri } : {}) });
          });
          results[kind] = minyanim;
          loaded[kind] = true;
          if (Object.values(loaded).every(Boolean)) {
            const all = [...results.sahrit, ...results.mincha, ...results.arvit];
            setState(all.length === 0 ? { status: 'empty' } : { status: 'success', data: all });
          }
        },
        error => {
          if (!cancelled) setState({ status: 'error', message: error.message });
        }
      );
      return r;
    });

    return () => {
      cancelled = true;
      dbRefs.forEach(r => off(r));
    };
  }, []);

  return state;
}

// ---------------------------------------------------------------------------
// Lessons — day-specific + allDays (skipped on Friday)
// ---------------------------------------------------------------------------

export function useLessons(day: LessonDayKey): LoadState<Lesson[]> {
  const [state, setState] = useState<LoadState<Lesson[]>>({ status: 'loading' });

  useEffect(() => {
    setState({ status: 'loading' });
    let cancelled = false;
    const isFriday = day === 'friday';

    const dayRef = ref(db, `lessons/${day}`);
    const allDaysRef = ref(db, 'lessons/allDays');

    const dayLessons: Lesson[] = [];
    const allDayLessons: Lesson[] = [];
    let dayLoaded = false;
    let allDaysLoaded = isFriday; // skip allDays on Friday

    function emit() {
      if (!dayLoaded || !allDaysLoaded || cancelled) return;
      const all = [...allDayLessons, ...dayLessons];
      setState(all.length === 0 ? { status: 'empty' } : { status: 'success', data: all });
    }

    onValue(
      dayRef,
      snap => {
        if (cancelled) return;
        dayLessons.length = 0;
        snap.forEach(child => {
          if (child.key === 'nameDay') return;
          const lesson = parseLesson(child);
          if (lesson) dayLessons.push(lesson);
        });
        dayLoaded = true;
        emit();
      },
      err => {
        if (!cancelled) setState({ status: 'error', message: err.message });
      }
    );

    if (!isFriday) {
      onValue(
        allDaysRef,
        snap => {
          if (cancelled) return;
          allDayLessons.length = 0;
          snap.forEach(child => {
            if (child.key === '0') return; // Firebase array null placeholder
            const lesson = parseLesson(child);
            if (lesson) allDayLessons.push(lesson);
          });
          allDaysLoaded = true;
          emit();
        },
        err => {
          if (!cancelled) setState({ status: 'error', message: err.message });
        }
      );
    }

    return () => {
      cancelled = true;
      off(dayRef);
      if (!isFriday) off(allDaysRef);
    };
  }, [day]);

  return state;
}

// ---------------------------------------------------------------------------
// Business directory — categories with stores
// ---------------------------------------------------------------------------

export function useBusinessDirectory(): LoadState<CategoryWithStores[]> {
  const [state, setState] = useState<LoadState<CategoryWithStores[]>>({ status: 'loading' });

  useEffect(() => {
    const r = ref(db, 'business/categories');
    onValue(
      r,
      snap => {
        const sections: CategoryWithStores[] = [];
        snap.forEach(catSnap => {
          const id = catSnap.key;
          if (!id) return;
          const name = catSnap.child('name_category').val() as string | null;
          if (!name) return;
          const iconUrl = (catSnap.child('link_icon').val() as string) || '';
          const stores: Store[] = [];
          catSnap.forEach(child => {
            const key = child.key;
            if (!key || key === 'name_category' || key === 'link_icon') return;
            const storeName = child.child('name_store').val() as string | null;
            if (!storeName) return;
            const hours: Record<string, string> = {};
            child.child('opening_hours').forEach(hourChild => {
              if (hourChild.key) hours[hourChild.key] = (hourChild.val() as string) || '';
            });
            stores.push({
              id: key,
              name: storeName,
              phone: (child.child('number').val() as string) || '',
              address: (child.child('adress').val() as string) || '', // typo in DB field name
              note: (child.child('note').val() as string) || '',
              iconUrl: (child.child('link_icon_store').val() as string) || '',
              openingHours: hours,
            });
          });
          if (stores.length > 0) sections.push({ category: { id, name, iconUrl }, stores });
        });
        setState(sections.length === 0 ? { status: 'empty' } : { status: 'success', data: sections });
      },
      err => setState({ status: 'error', message: err.message })
    );
    return () => off(r);
  }, []);

  return state;
}

// ---------------------------------------------------------------------------
// News — sorted newest-first by numeric key
// ---------------------------------------------------------------------------

export function useNews(): LoadState<NewsItem[]> {
  const [state, setState] = useState<LoadState<NewsItem[]>>({ status: 'loading' });

  useEffect(() => {
    const r = ref(db, 'newsAndAds');
    onValue(
      r,
      snap => {
        const items: NewsItem[] = [];
        snap.forEach(child => {
          const id = child.key;
          if (!id) return;
          const img = child.child('img').val() as string | null;
          const title = child.child('title').val() as string | null;
          const content = child.child('content').val() as string | null;
          if (title && content) {
            items.push({
              type: 'article',
              id,
              title,
              contentHtml: content,
              date: (child.child('date').val() as string) || '',
              ...(img ? { imageUrl: img } : {}),
            });
          } else if (img) {
            items.push({ type: 'imageOnly', id, imageUrl: img });
          }
        });
        // Newest first — Firebase keys are sequential integers.
        items.sort((a, b) => (parseInt(b.id) || 0) - (parseInt(a.id) || 0));
        setState(items.length === 0 ? { status: 'empty' } : { status: 'success', data: items });
      },
      err => setState({ status: 'error', message: err.message })
    );
    return () => off(r);
  }, []);

  return state;
}

// ---------------------------------------------------------------------------
// Launch ad — single read with 1.5 s timeout
// ---------------------------------------------------------------------------

/** Returns `undefined` while loading, `null` when no ad, or a URL string. */
export function useLaunchAd(): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const timeout = setTimeout(() => setUrl(null), 1500);
    const r = ref(db, 'advertising');
    onValue(
      r,
      snap => {
        clearTimeout(timeout);
        const val = snap.val() as string | null;
        setUrl(val || null);
      },
      { onlyOnce: true }
    );
    return () => {
      clearTimeout(timeout);
      off(r);
    };
  }, []);

  return url;
}

// ---------------------------------------------------------------------------
// Connected — Firebase .info/connected with debounce
// ---------------------------------------------------------------------------

export function useConnected(): boolean {
  const [connected, setConnected] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const r = ref(db, '.info/connected');
    onValue(r, snap => {
      const isConnected = (snap.val() as boolean | null) ?? true;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (isConnected) {
        setConnected(true);
      } else {
        timerRef.current = setTimeout(() => setConnected(false), 2000);
      }
    });
    return () => {
      off(r);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return connected;
}
