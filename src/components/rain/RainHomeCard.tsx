import { useNavigate } from 'react-router-dom';
import styles from './RainHomeCard.module.css';
import { Card } from '../Card';
import { Icon } from '../Icon';
import { IconBadge } from '../IconBadge';
import { SkeletonBlock } from '../Skeleton';
import { strings } from '../../strings/he';
import { showsEstimateTag, showsTomorrowLine } from '../../logic/rainFormat';
import { LastRainDayFigure } from './LastRainDayFigure';
import { useRainHome } from '../../data/useRain';
import { describeAge, describeSavedAt, mmText, percentText } from '../../rain/phrases';

export function RainHomeCard() {
  const rain = useRainHome();
  const navigate = useNavigate();

  if (rain.status === 'loading') {
    return (
      <div className={styles.skeleton} aria-busy="true">
        <SkeletonBlock height={92} borderRadius="var(--radius-lg)" />
      </div>
    );
  }

  const unavailable = rain.status !== 'ready' || !rain.primary;
  const open = () => navigate('/rain');
  const season = rain.primary ? mmText(rain.primary.seasonToDateMm) : null;
  const percent = rain.primary ? percentText(rain.primary.percentOfNormal) : null;
  const staleWhen = rain.stale ? describeAge(rain.measuredAt, rain.now) : null;
  const title = staleWhen ? strings.rain_stale(staleWhen) : strings.rain_home_card_title;
  const tomorrowMm = !unavailable && rain.primary && showsTomorrowLine(rain.primary.tomorrow)
    ? mmText(rain.primary.tomorrow?.mm ?? null)
    : null;
  const estimate = !unavailable && showsEstimateTag(rain.primary?.source);
  const savedWhen = !unavailable && rain.savedNotice && !rain.stale
    ? describeSavedAt(rain.computedAt ?? rain.savedAt ?? rain.measuredAt, rain.now)
    : null;

  return (
    <Card
      onClick={open}
      className={unavailable ? styles.unavailable : styles.home}
      style={
        unavailable
          ? undefined
          : {
              background: 'linear-gradient(135deg, var(--day-start), var(--day-end))',
              borderColor: 'transparent',
              color: '#fff',
            }
      }
    >
      <div className={styles.inner}>
        <IconBadge
          icon="rainy"
          size={46}
          iconSize={26}
          bgColor={unavailable ? 'var(--color-surface-container)' : 'rgba(255,255,255,0.18)'}
          fgColor={unavailable ? 'var(--day-end)' : '#fff'}
        />
        <div className={styles.mid}>
          <div className={styles.kicker}>
            {title}
            {estimate && <span className={styles.estimate}>{strings.rain_estimate_tag}</span>}
          </div>
          {unavailable ? (
            <div className={styles.missing}>{strings.rain_unavailable}</div>
          ) : (
            <>
              {season === null ? (
                <div className={styles.missing}>{strings.rain_no_data}</div>
              ) : (
                <div className={styles.value}>
                  <bdi dir="ltr">{season}</bdi>
                  <small> {strings.rain_unit_mm}</small>
                </div>
              )}
              {percent && <span className={styles.chip}>{strings.rain_percent_of_normal(percent)}</span>}
              {tomorrowMm && <div className={styles.teaser}>{strings.rain_forecast_tomorrow(tomorrowMm)}</div>}
              {rain.primary && <LastRainDayFigure station={rain.primary} tone="home" />}
              {savedWhen && <div className={styles.teaser}>{strings.rain_showing_last_saved(savedWhen)}</div>}
            </>
          )}
        </div>
        <Icon name="chevron_left" size={22} />
      </div>
    </Card>
  );
}
