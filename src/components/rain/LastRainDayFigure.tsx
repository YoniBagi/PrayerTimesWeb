import type { StationSummary } from '../../data/rain';
import { formatMm, lastRainDayDisplay } from '../../logic/rainFormat';
import { strings } from '../../strings/he';
import page from '../../pages/RainPage.module.css';

/** Last closed IMS rain day. Stale and last-saved copy stay outside this block. */
export function LastRainDayFigure({ station }: { station: StationSummary }) {
  const view = lastRainDayDisplay({
    lastRainDayMm: station.lastRainDayMm,
    lastRainDayDate: station.lastRainDayDate,
    dayCutoffLocal: station.dayCutoffLocal,
  });
  const amount = view.mm !== null ? formatMm(view.mm) : null;
  const shownAmount = amount && amount !== 'missing' ? amount : null;
  const note = view.subtitle === 'until' && view.dateLabel && view.cutoff
    ? strings.rain_last_rain_day_until(view.dateLabel, view.cutoff)
    : view.subtitle === 'date' && view.dateLabel
      ? strings.rain_last_rain_day_date(view.dateLabel)
      : null;

  return (
    <div className={page.info}>
      <div className={page.infoLabel}>{strings.rain_last_rain_day}</div>
      <div className={shownAmount ? page.infoValue : page.infoMissing}>
        {shownAmount ? (
          <>
            <bdi dir="ltr">{shownAmount}</bdi>
            <small> {strings.rain_unit_mm}</small>
          </>
        ) : strings.rain_no_data}
      </div>
      {note && <div className={page.infoSub}>{note}</div>}
    </div>
  );
}
