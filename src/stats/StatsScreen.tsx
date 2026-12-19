// İstatistik (/stats): seri, bugün, kutu dağılımı, 12 haftalık ısı haritası, son 7 gün, gelecek 7 gün,
// en çok zorlanılan kelimeler. Grafikler düz CSS/SVG; kütüphane yok, internet yok.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, Screen } from '../ui/components';
import { Icon } from '../ui/Icon';
import { db } from '../db/schema';
import { useSettings } from '../db/hooks';
import { BOX_LABELS, type Entry } from '../db/types';
import { today as todayOf } from '../srs/day';
import {
  aggregateReviews, boxDistribution, buildHeatmap, computeStreaks, dayLabel, forecast, hardestEntries, lastDays, niceMax,
  WEEKDAYS_SHORT, weekdayMonFirst, type DayBar, type ForecastDay, type Heatmap,
} from './aggregate';
import './stats.css';

const fmt = (n: number) => n.toLocaleString('tr-TR');

async function loadStats(today: number) {
  const [reviews, cards, decks] = await Promise.all([db.reviews.toArray(), db.cards.toArray(), db.decks.toArray()]);
  const agg = aggregateReviews(reviews);
  const lapses = new Map<string, number>();
  for (const c of cards) if (c.lapses > 0) lapses.set(c.entryId, (lapses.get(c.entryId) ?? 0) + c.lapses);
  const hard = hardestEntries(agg.wrongByEntry, agg.totalByEntry, lapses, 14);
  const entries = await db.entries.bulkGet(hard.map((h) => h.entryId));
  const deckName = new Map(decks.map((d) => [d.id, d.name]));
  const daily = new Set(decks.filter((d) => d.inDaily !== false).map((d) => d.id));
  const hardest = hard
    .map((h, i) => ({ ...h, entry: entries[i] }))
    .filter((h): h is typeof h & { entry: Entry } => !!h.entry)
    .slice(0, 10)
    .map((h) => ({ ...h, deckName: decks.length > 1 ? (deckName.get(h.entry.deckId) ?? '') : '' }));
  const t = agg.byDay.get(today);
  return {
    agg,
    streaks: computeStreaks(agg.byDay.keys(), today),
    todayStat: t ?? { total: 0, correct: 0, wrong: 0, learn: 0 },
    boxes: boxDistribution(cards),
    heat: buildHeatmap((d) => agg.byDay.get(d)?.total ?? 0, today, 12),
    week: lastDays(agg.byDay, today, 7),
    next: forecast(cards, today, 7, (id) => daily.has(id)),
    hardest,
  };
}

export default function StatsScreen() {
  const settings = useSettings();
  const nav = useNavigate();
  const today = todayOf(settings);
  const data = useLiveQuery(() => loadStats(today), [today]);

  if (!data) return <Screen title="İstatistik" withNav><div /></Screen>;
  const { agg, streaks, todayStat, boxes, heat, week, next, hardest } = data;
  const noHistory = agg.totalAnswers === 0;
  const acc = todayStat.total ? Math.round((todayStat.correct / todayStat.total) * 100) : null;

  return (
    <Screen title="İstatistik" withNav bodyClassName="st-body">
      <div className="st-wrap">
        {noHistory ? (
          <div className="card st-empty">
            <EmptyState icon="stats" title="Henüz istatistik yok">
              <p className="muted small">İlk çalışmanı yaptığında serin, ısı haritan ve en çok zorlandığın kelimeler burada görünecek.</p>
              <Button icon="play" onClick={() => nav('/')}>Çalışmaya başla</Button>
            </EmptyState>
          </div>
        ) : (
          <>
            <div className="card st-streak" data-testid="st-streak">
              <div className={`st-flame ${streaks.current > 0 ? 'on' : ''}`}><Icon name="flame" filled={streaks.current > 0} /></div>
              <div className="grow">
                <div className="st-streak-num">
                  {streaks.current} <span>günlük seri</span>
                </div>
                <div className="muted small">
                  {streaks.current === 0
                    ? 'Bugün çalışarak yeni bir seri başlat.'
                    : streaks.today
                      ? 'Bugün de çalıştın, harika!'
                      : 'Seriyi korumak için bugün çalış.'}
                </div>
              </div>
              <div className="st-streak-side">
                <b>{streaks.longest}</b>
                <span>en uzun</span>
                <b>{streaks.totalDays}</b>
                <span>toplam gün</span>
              </div>
            </div>

            <div className="section-title">Bugün</div>
            <div className="st-tiles">
              <div className="card st-tile">
                <b>{fmt(todayStat.total)}</b>
                <span>çalışılan kart</span>
              </div>
              <div className="card st-tile">
                <b>{fmt(todayStat.learn)}</b>
                <span>yeni öğrenilen</span>
              </div>
              <div className="card st-tile">
                <b>{acc == null ? '—' : `%${acc}`}</b>
                <span>doğruluk</span>
              </div>
            </div>
          </>
        )}

        {boxes.total > 0 && (
          <>
            <div className="section-title">Kutular</div>
            <div className="card st-boxes" data-testid="st-boxes">
              <div className="st-card-sub">{fmt(boxes.total)} kart</div>
              {boxes.boxes.map((b) => (
                <div key={b.box} className="st-boxrow">
                  <span className="st-boxlabel">
                    <span className={`box-dot box-${b.box}`} />
                    {BOX_LABELS[b.box]}
                  </span>
                  <span className="st-boxtrack">
                    <span className={`st-boxbar box-${b.box}`} style={{ width: `${b.count ? Math.max(1.5, (b.count / boxes.total) * 100) : 0}%` }} />
                  </span>
                  <span className="st-boxval">
                    <b>{fmt(b.count)}</b> <span>%{b.pct}</span>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {!noHistory && (
          <>
            <div className="section-title">Son 12 hafta</div>
            <HeatmapCard heat={heat} />

            <div className="section-title">Son 7 gün</div>
            <WeekChart days={week} today={today} />
          </>
        )}

        {next.some((d) => d.count > 0) && (
          <>
            <div className="section-title">Gelecek 7 gün</div>
            <ForecastChart days={next} />
          </>
        )}

        {hardest.length > 0 && (
          <>
            <div className="section-title">En çok zorlandığın kelimeler</div>
            <div className="card st-hard" data-testid="st-hard">
              {hardest.map((h, i) => (
                <Link key={h.entryId} to={`/deck/${h.entry.deckId}/entry/${h.entryId}`} className="st-hard-row">
                  <span className="st-hard-rank">{i + 1}</span>
                  <span className="grow">
                    <span className="st-hard-en">{h.entry.en}</span>
                    <span className="st-hard-tr">{h.entry.tr}</span>
                    {h.deckName && <span className="st-hard-deck">{h.deckName}</span>}
                  </span>
                  <span className="st-hard-count">
                    <b>{h.wrong}</b> yanlış
                    <span>{h.total} cevap</span>
                  </span>
                  <Icon name="back" className="st-chev" />
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </Screen>
  );
}

// ---------------------------------------------------------------- ısı haritası

function HeatmapCard({ heat }: { heat: Heatmap }) {
  const lastDay = heat.weeks[heat.weeks.length - 1].filter((c) => !c.future).pop()!;
  const [sel, setSel] = useState<number>(lastDay.day);
  const selCell = useMemo(() => heat.weeks.flat().find((c) => c.day === sel), [heat, sel]);
  return (
    <div className="card st-heat" data-testid="st-heat">
      <div className="st-card-sub">
        {fmt(heat.total)} cevap · {heat.activeDays} gün çalıştın
      </div>
      <div className="st-heat-grid" style={{ ['--weeks' as string]: heat.weeks.length }}>
        <div className="st-heat-months">
          {heat.months.map((m) => (
            <span key={`${m.col}-${m.label}`} style={{ gridColumn: m.col + 1 }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="st-heat-days">
          {WEEKDAYS_SHORT.map((d, i) => (
            <span key={d}>{i % 2 === 0 ? d : ''}</span>
          ))}
        </div>
        <div className="st-heat-cells" role="grid" aria-label="Son 12 haftada günlük cevap sayısı">
          {heat.weeks.map((col, w) =>
            col.map((c, i) => (
              <button
                key={c.day}
                type="button"
                className={`st-cell l${c.level} ${c.future ? 'future' : ''} ${c.day === sel ? 'sel' : ''}`}
                style={{ gridColumn: w + 1, gridRow: i + 1 }}
                disabled={c.future}
                onClick={() => setSel(c.day)}
                aria-label={`${dayLabel(c.day)}: ${c.count} cevap`}
                title={`${dayLabel(c.day)}: ${c.count} cevap`}
              />
            )),
          )}
        </div>
      </div>
      <div className="st-heat-foot">
        <span className="st-heat-detail" data-testid="st-heat-detail">
          {selCell && (
            <>
              <b>{dayLabel(selCell.day)}</b> · {selCell.count ? `${fmt(selCell.count)} cevap` : 'çalışılmadı'}
            </>
          )}
        </span>
        <span className="st-heat-legend" aria-hidden>
          Az
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`st-cell l${l}`} />
          ))}
          Çok
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- son 7 gün

function shortDay(day: number, today: number) {
  if (day === today) return 'Bugün';
  return WEEKDAYS_SHORT[weekdayMonFirst(day)];
}

function WeekChart({ days, today }: { days: DayBar[]; today: number }) {
  const max = niceMax(Math.max(...days.map((d) => d.total)));
  const [sel, setSel] = useState(days.length - 1);
  const s = days[sel];
  const tot = days.reduce((a, d) => ({ c: a.c + d.correct, w: a.w + d.wrong }), { c: 0, w: 0 });
  return (
    <div className="card st-chart" data-testid="st-week">
      <div className="st-chart-head">
        <span className="st-legend">
          <i className="st-key ok" /> Doğru <b>{fmt(tot.c)}</b>
        </span>
        <span className="st-legend">
          <i className="st-key bad" /> Yanlış <b>{fmt(tot.w)}</b>
        </span>
      </div>
      <div className="st-bars">
        <div className="st-grid" aria-hidden>
          <span><i>{max}</i></span>
          <span><i>{max / 2}</i></span>
          <span><i>0</i></span>
        </div>
        {days.map((d, i) => (
          <button key={d.day} type="button" className={`st-col ${i === sel ? 'sel' : ''}`} onClick={() => setSel(i)} aria-label={`${dayLabel(d.day)}: ${d.correct} doğru, ${d.wrong} yanlış`}>
            <span className="st-plot">
              <span className="st-stack" style={{ height: `${(d.total / max) * 100}%` }}>
                {d.total > 0 && <span className="st-col-val">{d.total}</span>}
                {d.wrong > 0 && <span className="st-seg bad" style={{ flexGrow: d.wrong }} />}
                {d.correct > 0 && <span className="st-seg ok" style={{ flexGrow: d.correct }} />}
              </span>
            </span>
            <span className="st-col-label">{shortDay(d.day, today)}</span>
          </button>
        ))}
      </div>
      <div className="st-chart-detail">
        <b>{dayLabel(s.day)}</b> ·{' '}
        {s.total ? (
          <>
            {s.correct} doğru, {s.wrong} yanlış (%{Math.round((s.correct / s.total) * 100)})
          </>
        ) : (
          'çalışılmadı'
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- gelecek 7 gün

function ForecastChart({ days }: { days: ForecastDay[] }) {
  const max = niceMax(Math.max(...days.map((d) => d.count)));
  const total = days.reduce((a, d) => a + d.count, 0);
  const label = (i: number, day: number) => (i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : WEEKDAYS_SHORT[weekdayMonFirst(day)]);
  return (
    <div className="card st-chart" data-testid="st-forecast">
      <div className="st-card-sub">
        7 günde {fmt(total)} tekrar
        {days[0].overdue > 0 && <span className="st-overdue"> · {fmt(days[0].overdue)} birikmiş</span>}
      </div>
      <div className="st-bars">
        <div className="st-grid" aria-hidden>
          <span><i>{max}</i></span>
          <span><i>{max / 2}</i></span>
          <span><i>0</i></span>
        </div>
        {days.map((d, i) => (
          <div key={d.day} className="st-col" aria-label={`${dayLabel(d.day)}: ${d.count} tekrar`}>
            <span className="st-plot">
              <span className="st-stack" style={{ height: `${(d.count / max) * 100}%` }}>
                {d.count > 0 && <span className="st-col-val">{d.count}</span>}
                {d.count > 0 && <span className="st-seg due" style={{ flexGrow: 1 }} />}
              </span>
            </span>
            <span className="st-col-label">{label(i, d.day)}</span>
          </div>
        ))}
      </div>
      <div className="st-chart-detail faint">Kardeş kart ertelemesi ve günlük sınır nedeniyle sayılar biraz değişebilir.</div>
    </div>
  );
}
