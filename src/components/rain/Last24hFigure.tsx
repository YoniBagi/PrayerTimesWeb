import type { StationSummary } from '../../data/rain';
import { formatMm, last24hDisplay } from '../../logic/rainFormat';
import { strings } from '../../strings/he';
import home from './RainHomeCard.module.css';
import page from '../../pages/RainPage.module.css';

/** The 24-hour figure. Stale and last-saved copy stay outside this block. */
export function Last24hFigure({
  station,
  tone,
}: {
  station: StationSummary;
  tone: 'home' | 'card';
}) {
  const view = last24hDisplay({
    last24hMm: station.last24hMm,
    last24hCoverage: station.last24hCoverage,
    last24hFrom: station.last24hFrom,
    lastMeasurementAt: station.lastMeasurementAt,
    computedAt: station.computedAt,
  });
  const amount = view.showMm && view.mm !== null ? formatMm(view.mm) : null;
  const shownAmount = amount && amount !== 'missing' ? amount : null;
  const note = view.noteKey === 'rain_partial_since'
    ? strings.rain_partial_since(view.time)
    : view.noteKey === 'rain_partial_gap'
      ? strings.rain_partial_gap
      : null;

  if (tone === 'home') {
    return (
      <div className={home.day}>
        <div className={home.dayLabel}>{strings.rain_last_24h}</div>
        <div className={home.dayValue}>
          {view.showMm ? (
            shownAmount ? (
              <>
                <bdi dir="ltr">{shownAmount}</bdi>
                <small> {strings.rain_unit_mm}</small>
              </>
            ) : strings.rain_no_data
          ) : strings.rain_partial_value}
        </div>
        {note && <div className={home.dayNote}>{note}</div>}
      </div>
    );
  }

  return (
    <div className={page.info}>
      <div className={page.infoLabel}>{strings.rain_last_24h}</div>
      <div className={view.showMm && !shownAmount ? page.infoMissing : page.infoValue}>
        {view.showMm ? (
          shownAmount ? (
            <>
              <bdi dir="ltr">{shownAmount}</bdi>
              <small> {strings.rain_unit_mm}</small>
            </>
          ) : strings.rain_no_data
        ) : strings.rain_partial_value}
      </div>
      {note && <div className={page.infoSub}>{note}</div>}
    </div>
  );
}
