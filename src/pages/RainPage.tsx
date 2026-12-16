import { useNavigate } from 'react-router-dom';
import styles from './RainPage.module.css';
import { Card } from '../components/Card';
import { Icon } from '../components/Icon';
import { InfoBanner } from '../components/InfoBanner';
import { SectionHeader } from '../components/PageHeader';
import { SkeletonBlock } from '../components/Skeleton';
import { CumulativeChart, HourlyChart, MonthlyChart } from '../components/rain/RainCharts';
import { strings } from '../strings/he';
import {
  clockInJerusalem,
  diffDays,
  formatKm,
  formatWeekdayChip,
  jerusalemDate,
  last24hNote,
  nextRainyForecastDay,
  seasonAxis,
  showsEstimateTag,
  weatherKind,
} from '../logic/rainFormat';
import { hasUsableSummary, type StationSummary } from '../data/rain';
import { useRainPage, type RainPageModel } from '../data/useRain';
import {
  countText,
  describeAge,
  describeSavedAt,
  mmText,
  percentText,
  weatherIcon,
  weatherText,
} from '../rain/phrases';

const SEASON_MONTHS = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7];

export function RainPage() {
  const rain = useRainPage();
  const navigate = useNavigate();
  const back = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  return (
    <div className={styles.page} aria-label={strings.rain_nav_label}>
      <div className={styles.top}>
        <button type="button" className={styles.iconBtn} onClick={back} aria-label={strings.rain_back}>
          <Icon name="arrow_forward" size={20} />
        </button>
        <h1 className={styles.title}>{strings.rain_page_title}</h1>
        <button type="button" className={styles.iconBtn} onClick={rain.reload} aria-label={strings.rain_refresh}>
          <Icon name="refresh" size={20} />
        </button>
      </div>

      {rain.status === 'loading' && <RainSkeleton />}
      {rain.status === 'unavailable' && <Unavailable onRetry={rain.reload} />}
      {rain.status === 'ready' && rain.primary && <RainBody rain={rain} primary={rain.primary} />}
    </div>
  );
}

function RainBody({ rain, primary }: { rain: RainPageModel; primary: StationSummary }) {
  const anchor = (rain.measuredAt && jerusalemDate(rain.measuredAt)) || jerusalemDate(rain.now);
  const axis = anchor ? seasonAxis(anchor) : null;
  const todayIndex = axis && anchor ? diffDays(axis.start, anchor) : -1;
  const today = jerusalemDate(rain.now);
  const percent = percentText(primary.percentOfNormal);
  const seasonText = mmText(primary.seasonToDateMm);
  const estimate = showsEstimateTag(primary.source);
  const rainy = rain.forecastDown ? null : nextRainyForecastDay(rain.forecast?.daily ?? null);
  const rainyMm = rainy ? mmText(rainy.mm) : null;
  const banner = bannerText(rain);
  const note = coverageNote(primary, rain.now);
  const months = monthBars(primary, anchor);
  const cumulative = primary.cumulative;
  const showCumulative = !!cumulative && (hasNumbers(cumulative.current) || hasNumbers(cumulative.normal) || hasNumbers(cumulative.last));
  const passed = primary.aboveNormalMm !== null && primary.aboveNormalMm > 0;
  const aboveText = passed ? mmText(primary.aboveNormalMm) : null;

  return (
    <div className={styles.stack}>
      {banner && (
        <div className={styles.bannerBlock}>
          <InfoBanner icon="warning" text={banner} />
          <button type="button" className={styles.outline} onClick={rain.reload}>
            {strings.rain_retry}
          </button>
        </div>
      )}

      <section className={styles.hero}>
        <div className={styles.heroBody}>
          <div className={styles.captionRow}>
            <span className={styles.caption}>{strings.rain_season_caption}</span>
            {estimate && <span className={styles.estimate}>{strings.rain_estimate_tag}</span>}
          </div>
          {seasonText ? (
            <div className={styles.big}>
              <bdi dir="ltr">{seasonText}</bdi>
              <small> {strings.rain_unit_mm}</small>
            </div>
          ) : (
            <div className={styles.missingHero}>{strings.rain_no_data}</div>
          )}
          {percent && (
            <div className={styles.pct}>
              <Icon name="water_drop" size={16} />
              {strings.rain_percent_of_normal(percent)}
            </div>
          )}
          <div className={styles.heroLines}>
            <div>{strings.rain_normal_to_date(mmText(primary.normalToDateMm) ?? strings.rain_no_data)}</div>
            <div>{strings.rain_season_normal(mmText(primary.seasonNormalMm) ?? strings.rain_no_data)}</div>
            <div>{strings.rain_last_season_line(mmText(primary.lastSeasonToDateMm) ?? strings.rain_no_data)}</div>
          </div>
          {rainy && rainyMm && (
            <div className={styles.forecastLine}>
              <Icon name="rainy" size={18} />
              <span>{strings.rain_forecast_on_day(formatWeekdayChip(rainy.date), rainyMm)}</span>
            </div>
          )}
          <div className={styles.meta}>{metaLine(primary)}</div>
        </div>
      </section>

      <CompareRow rain={rain} />

      <div className={styles.charts}>
        <Card>
          <div className={styles.chartCard}>
            <SectionHeader title={strings.rain_chart_cumulative} trailing={strings.rain_unit_mm} />
            {showCumulative && axis && cumulative ? (
              <CumulativeChart
                start={axis.start}
                seasonDays={axis.days}
                todayIndex={todayIndex}
                stepDays={cumulative.stepDays}
                currentLastDay={cumulative.currentLastDay}
                current={cumulative.current}
                last={cumulative.last}
                normal={cumulative.normal}
                season={strings.rain_legend_season}
                lastSeason={strings.rain_legend_last_season}
                average={strings.rain_legend_normal}
                ariaLabel={chartAria(seasonText, percent)}
              />
            ) : (
              <p className={styles.missingBlock}>{strings.rain_no_data}</p>
            )}
          </div>
        </Card>
        <Card>
          <div className={styles.chartCard}>
            <SectionHeader title={strings.rain_chart_monthly} trailing={strings.rain_chart_monthly_hint} />
            {months.length > 0 ? (
              <MonthlyChart
                months={months}
                actual={strings.rain_legend_actual}
                average={strings.rain_legend_normal}
                partial={strings.rain_legend_partial_month}
                ariaLabel={strings.rain_chart_monthly}
              />
            ) : (
              <p className={styles.missingBlock}>{strings.rain_no_data}</p>
            )}
          </div>
        </Card>
      </div>

      <div className={styles.grid}>
        <InfoCard label={strings.rain_last_24h} value={primary.last24hMm} note={note} />
        <InfoCard
          label={strings.rain_last_7_days}
          value={primary.last7dMm}
          note={primary.dayCutoffLocal ? strings.rain_full_days_until(primary.dayCutoffLocal) : strings.rain_full_days}
        />
        <InfoCard label={strings.rain_rain_days} count={primary.rainDays} note={strings.rain_rain_day_rule} />
        <InfoCard
          label={passed && aboveText ? strings.rain_above_normal(aboveText) : strings.rain_remaining_to_normal}
          value={passed ? primary.aboveNormalMm : primary.remainingToNormalMm}
          emphasize={passed}
        />
      </div>

      <section>
        <SectionHeader title={strings.rain_forecast_heading} />
        <div className={styles.sectionGap} />
        {rain.forecastPending ? (
          <SkeletonBlock height={132} borderRadius="var(--radius-lg)" />
        ) : rain.forecastDown || !rain.forecast?.daily ? (
          <ForecastUnavailable />
        ) : (
          <>
            <div className={styles.strip}>
              {rain.forecast.daily.slice(0, 7).map(day => {
                const wet = day.prob !== null && day.prob >= 50;
                const label = today && day.date === today ? strings.rain_today : formatWeekdayChip(day.date);
                const kind = weatherKind(day.code);
                const detail = wet ? strings.rain_wet_day : weatherText(kind);
                const amount = mmText(day.mm);
                const chance = percentText(day.prob);
                return (
                  <article key={day.date} className={wet ? styles.dayWet : styles.day}>
                    <div className={styles.dayName}>{label}</div>
                    <Icon name={weatherIcon(kind)} size={22} />
                    <div className={styles.dayDetail}>{detail}</div>
                    <div className={styles.dayMm}>
                      {amount ? <bdi dir="ltr">{amount}</bdi> : strings.rain_no_data}
                      {amount && <small> {strings.rain_unit_mm}</small>}
                    </div>
                    <div className={styles.probTrack} aria-hidden="true">
                      {day.prob !== null && (
                        <span style={{ width: `${Math.max(0, Math.min(100, day.prob))}%` }} />
                      )}
                    </div>
                    <div className={styles.dayProb}>{chance === null ? strings.rain_no_data : `${chance}%`}</div>
                  </article>
                );
              })}
            </div>
            <div className={styles.totalRow}>
              <span>{strings.rain_forecast_total}</span>
              <strong>
                {mmText(rain.forecast.total7dMm) ? (
                  <bdi dir="ltr">{mmText(rain.forecast.total7dMm)} {strings.rain_unit_mm}</bdi>
                ) : strings.rain_no_data}
              </strong>
            </div>
            <p className={styles.note}>{strings.rain_forecast_accuracy}</p>
          </>
        )}
      </section>

      <Card>
        <div className={styles.chartCard}>
          <SectionHeader title={strings.rain_hourly_heading} />
          {rain.forecastPending ? (
            <SkeletonBlock height={160} />
          ) : rain.forecastDown || !rain.forecast?.hourly ? (
            <ForecastUnavailable />
          ) : (
            <HourlyChart
              hours={rain.forecast.hourly}
              perHour={strings.rain_hourly_mm}
              chance={strings.rain_hourly_chance}
              now={strings.rain_now}
              tomorrow={strings.rain_tomorrow}
              unit={strings.rain_unit_mm}
              ariaLabel={strings.rain_hourly_heading}
            />
          )}
        </div>
      </Card>

      <footer className={styles.foot}>
        <p>{strings.rain_source_station}</p>
        <p>{strings.rain_normals_attribution} <bdi dir="ltr">1991–2020</bdi></p>
        {!rain.forecastDown && <p>{strings.rain_forecast_attribution}</p>}
        {describeAge(rain.computedAt ?? rain.measuredAt, rain.now) && (
          <p>{strings.rain_updated_at(describeAge(rain.computedAt ?? rain.measuredAt, rain.now) ?? '')}</p>
        )}
        <p>{strings.rain_ims_disclaimer}</p>
        <button type="button" className={styles.outline} onClick={rain.reload}>
          <Icon name="refresh" size={16} />
          {strings.rain_refresh}
        </button>
      </footer>
    </div>
  );
}

function CompareRow({ rain }: { rain: RainPageModel }) {
  const usable = hasUsableSummary(rain.compare);
  const amount = usable ? mmText(rain.compare?.seasonToDateMm ?? null) : null;
  const percent = usable ? percentText(rain.compare?.percentOfNormal ?? null) : null;
  return (
    <Card>
      <div className={styles.compare}>
        <Icon name="location_on" size={20} />
        <div>
          <div className={styles.compareName}>{strings.rain_compare_station}</div>
          <div className={styles.compareValue}>
            {amount ? (
              <>
                <bdi dir="ltr">{amount}</bdi> {strings.rain_unit_mm}
              </>
            ) : strings.rain_no_data}
          </div>
        </div>
        {percent && <span className={styles.tag}>{strings.rain_percent_of_normal(percent)}</span>}
      </div>
    </Card>
  );
}

function InfoCard({
  label,
  value,
  count,
  note,
  emphasize = false,
}: {
  label: string;
  value?: number | null;
  count?: number | null;
  note?: string | null;
  emphasize?: boolean;
}) {
  const text = count !== undefined ? countText(count) : mmText(value ?? null);
  return (
    <Card>
      <div className={styles.info}>
        <div className={styles.infoLabel}>{label}</div>
        <div className={emphasize ? styles.infoAbove : text ? styles.infoValue : styles.infoMissing}>
          {text === null ? strings.rain_no_data : (
            <>
              <bdi dir="ltr">{text}</bdi>
              {count === undefined && <small> {strings.rain_unit_mm}</small>}
            </>
          )}
        </div>
        {note && <div className={styles.infoSub}>{note}</div>}
      </div>
    </Card>
  );
}

function ForecastUnavailable() {
  return (
    <InfoBanner
      icon="cloud_off"
      text={strings.rain_forecast_unavailable}
      bgColor="var(--color-surface-container)"
      fgColor="var(--color-on-surface-variant)"
    />
  );
}

function Unavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <Card>
      <div className={styles.empty}>
        <Icon name="rainy" size={36} />
        <p className={styles.emptyTitle}>{strings.rain_unavailable}</p>
        <button type="button" className={styles.filled} onClick={onRetry}>
          {strings.rain_retry}
        </button>
      </div>
    </Card>
  );
}

function RainSkeleton() {
  return (
    <div className={styles.stack} aria-busy="true">
      <SkeletonBlock height={180} borderRadius="var(--radius-xl)" />
      <SkeletonBlock height={56} borderRadius="var(--radius-lg)" />
      <SkeletonBlock height={200} borderRadius="var(--radius-lg)" />
      <SkeletonBlock height={120} borderRadius="var(--radius-lg)" />
    </div>
  );
}

function bannerText(rain: RainPageModel): string | null {
  if (rain.savedNotice) {
    const when = describeSavedAt(rain.computedAt ?? rain.savedAt ?? rain.measuredAt, rain.now);
    return strings.rain_showing_last_saved(when ?? strings.rain_no_data);
  }
  if (rain.stale) {
    const when = describeAge(rain.measuredAt, rain.now);
    return strings.rain_stale(when ?? strings.rain_no_data);
  }
  return null;
}

function coverageNote(station: StationSummary, now: Date): string | null {
  const note = last24hNote(
    {
      recentCollectionStartedAt: station.recentCollectionStartedAt,
      last24hCoverage: station.last24hCoverage,
    },
    now.toISOString(),
  );
  if (!note || note === 'missing') return null;
  if (note.key === 'rain_partial_gap') return strings.rain_partial_gap;
  return strings.rain_collected_since(note.time);
}

function monthBars(station: StationSummary, anchor: string | null) {
  const months = (station.monthly ?? [])
    .filter(month => SEASON_MONTHS.includes(month.month))
    .filter(month => month.actualMm !== null || month.normalMm !== null)
    .sort((a, b) => SEASON_MONTHS.indexOf(a.month) - SEASON_MONTHS.indexOf(b.month));
  const current = anchor ? Number(anchor.slice(5, 7)) : months[months.length - 1]?.month;
  return months.map(month => ({ ...month, partial: month.month === current }));
}

function metaLine(primary: StationSummary): string {
  const parts: string[] = [strings.rain_source_station];
  const distance = formatKm(primary.distanceKm);
  if (distance) parts.push(strings.rain_approx_distance(distance));
  const clock = primary.lastMeasurementAt ? clockInJerusalem(primary.lastMeasurementAt) : null;
  if (clock) parts.push(strings.rain_last_measurement(clock));
  return parts.join(' · ');
}

function chartAria(season: string | null, percent: string | null): string {
  if (!season) return strings.rain_chart_cumulative;
  const amount = `${strings.rain_legend_season} ${season} ${strings.rain_unit_mm}`;
  return percent ? `${amount}, ${strings.rain_percent_of_normal(percent)}` : amount;
}

function hasNumbers(values: readonly (number | null)[] | null | undefined): boolean {
  return !!values && values.some(value => value !== null && Number.isFinite(value));
}
