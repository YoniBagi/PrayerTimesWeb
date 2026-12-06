import { useState, useMemo } from 'react';
import styles from './BusinessPage.module.css';
import { useBusinessDirectory } from '../data/hooks';
import type { Store, CategoryWithStores } from '../data/models';
import { hoursStatus, daysForKey, sortKey } from '../logic/openingHours';
import { toTimeString } from '../logic/prayerSchedule';
import { jerusalemNowMinutes, jerusalemDayOfWeek } from '../logic/hebrewDates';
import { LoadStateContent } from '../components/LoadStateContent';
import { PageHeader } from '../components/PageHeader';
import { StatusPill } from '../components/StatusPill';
import { TactileButton } from '../components/TactileButton';
import { RemoteLogo } from '../components/RemoteLogo';
import { Icon } from '../components/Icon';
import { Card } from '../components/Card';

export function BusinessPage() {
  const dirState = useBusinessDirectory();
  const [query, setQuery] = useState('');
  const nowMinutes = useMemo(() => jerusalemNowMinutes(), []);
  const dow = useMemo(() => jerusalemDayOfWeek(), []);

  return (
    <div className={styles.page}>
      <PageHeader
        title="מדריך העסקים"
        subtitle="עסקים ונותני שירות ביישוב"
      />

      {/* Search */}
      <div className={styles.searchWrap}>
        <Icon name="search" size={20} className={styles.searchIcon} />
        <input
          type="search"
          className={styles.searchInput}
          placeholder="חיפוש עסק, כתובת או טלפון"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="חיפוש עסק"
        />
        {query && (
          <button className={styles.clearBtn} onClick={() => setQuery('')} aria-label="נקה חיפוש">
            <Icon name="close" size={16} />
          </button>
        )}
      </div>

      <LoadStateContent
        state={dirState}
        emptyText="אין עסקים להציג"
        emptyMessage="מדריך העסקים יתעדכן בקרוב"
        emptyIcon="storefront"
      >
        {sections => {
          const filtered = filterSections(sections, query);

          if (filtered.length === 0 && query) {
            return (
              <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--color-on-surface-variant)' }}>
                <Icon name="search_off" size={48} style={{ opacity: .4, marginBottom: 12 }} />
                <p style={{ fontWeight: 600 }}>לא נמצאו עסקים</p>
                <p style={{ fontSize: '.875rem', marginTop: 4 }}>נסו מילת חיפוש אחרת</p>
              </div>
            );
          }

          return (
            <>
              {filtered.map(section => (
                <div key={section.category.id}>
                  <div className={styles.catHeader}>
                    <RemoteLogo
                      url={section.category.iconUrl}
                      name={section.category.name}
                      size={32}
                      borderRadius="var(--radius-sm)"
                    />
                    <span className={styles.catName}>{section.category.name}</span>
                    <span className={styles.catCount}>
                      {section.stores.length === 1 ? 'עסק אחד' : section.stores.length}
                    </span>
                  </div>
                  <div className={styles.storeGrid}>
                    {section.stores.map(store => (
                      <StoreCard
                        key={store.id}
                        store={store}
                        dayOfWeek={dow}
                        nowMinutes={nowMinutes}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </>
          );
        }}
      </LoadStateContent>
    </div>
  );
}

function filterSections(sections: CategoryWithStores[], query: string): CategoryWithStores[] {
  if (!query.trim()) return sections;
  const q = query.trim().toLowerCase();
  return sections
    .map(section => ({
      ...section,
      stores: section.stores.filter(
        store =>
          store.name.toLowerCase().includes(q) ||
          store.address.toLowerCase().includes(q) ||
          store.phone.includes(q)
      ),
    }))
    .filter(section => section.stores.length > 0);
}

function StoreCard({
  store,
  dayOfWeek,
  nowMinutes,
}: {
  store: Store;
  dayOfWeek: number;
  nowMinutes: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const status = useMemo(
    () => hoursStatus(store.openingHours, dayOfWeek, nowMinutes),
    [store.openingHours, dayOfWeek, nowMinutes]
  );
  const hasDetails = Object.keys(store.openingHours).length > 0 || store.note;

  return (
    <Card>
      <div className={styles.storeInner}>
        <div className={styles.storeTop}>
          <RemoteLogo
            url={store.iconUrl}
            name={store.name}
            size={56}
            borderRadius="var(--radius-md)"
          />
          <div className={styles.storeInfo}>
            <span className={styles.storeName}>{store.name}</span>

            {/* Open/closed status */}
            {status.type === 'open' && (
              <StatusPill
                text={`פתוח עכשיו · עד ${toTimeString(status.closesAt)}`}
                bgColor="var(--color-success-container)"
                fgColor="var(--color-on-success-container)"
              />
            )}
            {status.type === 'closed' && (
              <StatusPill
                text={
                  status.opensLaterTodayAt
                    ? `סגור · ייפתח ב-${toTimeString(status.opensLaterTodayAt)}`
                    : 'סגור כעת'
                }
                bgColor="var(--color-error-container)"
                fgColor="var(--color-on-error-container)"
              />
            )}

            {store.address && (
              <div className={styles.metaRow}>
                <Icon name="place" size={15} />
                <span>{store.address}</span>
              </div>
            )}
            {store.phone && (
              <div className={styles.metaRow}>
                <Icon name="call" size={15} />
                <span>{store.phone}</span>
              </div>
            )}
          </div>
        </div>

        {/* Action buttons */}
        {(store.phone || store.address) && (
          <div className={styles.actions}>
            {store.phone && (
              <TactileButton
                onClick={() => { window.open(`tel:${store.phone}`, '_self'); }}
                height={44}
                aria-label={`חייג ל${store.name}`}
              >
                <Icon name="call" size={18} />
                חייג
              </TactileButton>
            )}
            {store.address && (
              <TactileButton
                onClick={() => {
                  const q = encodeURIComponent(`${store.address}, יד בנימין`);
                  window.open(`https://www.google.com/maps/search/?api=1&query=${q}`, '_blank');
                }}
                height={44}
                bgColor="var(--color-secondary-container)"
                fgColor="var(--color-on-secondary-container)"
                aria-label={`ניווט אל ${store.name}`}
              >
                <Icon name="navigation" size={18} />
                ניווט
              </TactileButton>
            )}
          </div>
        )}

        {/* Expand toggle */}
        {hasDetails && (
          <button
            className={styles.expandRow}
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            {expanded ? 'הסתר פרטים' : 'שעות פתיחה ופרטים'}
            <Icon
              name="expand_more"
              size={20}
              className={`${styles.expandIcon} ${expanded ? styles.rotated : ''}`}
            />
          </button>
        )}

        {/* Details */}
        {expanded && (
          <div className={styles.details}>
            {Object.keys(store.openingHours).length > 0 && (
              <div className={styles.hoursBox}>
                <div className={styles.hoursTitle}>
                  <Icon name="schedule" size={18} />
                  שעות פתיחה
                </div>
                {Object.entries(store.openingHours)
                  .sort(([a], [b]) => sortKey(a) - sortKey(b))
                  .map(([day, hours]) => {
                    const isToday = daysForKey(day).includes(dayOfWeek);
                    return (
                      <div
                        key={day}
                        className={`${styles.hoursRow} ${isToday ? styles.today : ''}`}
                      >
                        <span className={styles.hoursDay}>{day}</span>
                        <span className={styles.hoursTime}>{hours}</span>
                        {isToday && <span className={styles.todayLabel}>היום</span>}
                      </div>
                    );
                  })}
              </div>
            )}
            {store.note && (
              <div className={styles.noteRow}>
                <Icon name="info" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{store.note}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default BusinessPage;
