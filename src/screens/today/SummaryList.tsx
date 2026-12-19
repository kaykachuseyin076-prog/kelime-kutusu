// Oturum özetindeki kart listesi: her kart, sonucu ve (değiştirilebilir) hedef kutusu.
import { useState } from 'react';
import { IconButton } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { BOX_LABELS, type Box, type Entry, type ReviewResult } from '../../db/types';
import { facesFor } from '../../study/cardFaces';
import type { IntervalSettings, StudyBox } from '../../srs/scheduler';
import type { SessionCardRef } from '../../srs/sessionTypes';
import { BoxChip, BoxPickerSheet } from '../../srs/ui';

export interface SummaryItem {
  ref: SessionCardRef;
  result?: ReviewResult;
  box: StudyBox;
  /** Tekrar oturumunda kartın önceki kutusu */
  fromBox?: Box;
}

export function SummaryList({
  items, entries, settings, onTap, onPick,
}: {
  items: SummaryItem[];
  entries: Map<string, Entry>;
  settings: IntervalSettings;
  /** Etikete dokununca (hızlı değiştirme) */
  onTap: (item: SummaryItem) => void;
  onPick: (cardId: string, box: StudyBox) => void;
}) {
  const [menu, setMenu] = useState<SummaryItem | null>(null);
  const menuEntry = menu ? entries.get(menu.ref.entryId) : undefined;
  return (
    <>
      <div className="card sum-list" data-testid="summary-list">
        {items.map((it) => {
          const e = entries.get(it.ref.entryId);
          if (!e) return null;
          const f = facesFor(e, it.ref.dir);
          return (
            <div className="sum-row" key={it.ref.cardId} data-testid="summary-row">
              {it.result && (
                <span className={`sum-mark ${it.result === 'correct' ? 'ok' : 'bad'}`} aria-label={it.result === 'correct' ? 'Bildin' : 'Bilemedin'}>
                  <Icon name={it.result === 'correct' ? 'check' : 'x'} />
                </span>
              )}
              <div className="grow">
                <div className="sum-front">{f.front}</div>
                <div className="sum-back">{f.back}</div>
                {it.fromBox && (
                  <div className="sum-move">
                    <span className={`box-dot box-${it.fromBox}`} /> {BOX_LABELS[it.fromBox]} →
                  </div>
                )}
              </div>
              <BoxChip box={it.box} onTap={() => onTap(it)} onLongPress={() => setMenu(it)} />
              <IconButton icon="more" label="Diğer kutular" className="sum-more" onClick={() => setMenu(it)} />
            </div>
          );
        })}
      </div>
      <BoxPickerSheet
        open={!!menu}
        onClose={() => setMenu(null)}
        value={menu?.box}
        settings={settings}
        subtitle={menuEntry && menu ? `${facesFor(menuEntry, menu.ref.dir).front} → ${facesFor(menuEntry, menu.ref.dir).back}` : undefined}
        onPick={(b) => menu && onPick(menu.ref.cardId, b)}
      />
    </>
  );
}

/** Kutu başına sayı rozetleri. */
export function BoxCounts({ counts, always = [] }: { counts: Record<StudyBox, number>; always?: StudyBox[] }) {
  const boxes = (['day', 'week', 'month', 'learned'] as StudyBox[]).filter((b) => counts[b] > 0 || always.includes(b));
  return (
    <div className="sum-counts" data-testid="box-counts">
      {boxes.map((b) => (
        <span key={b} className="sum-count">
          <span className={`box-dot box-${b}`} />
          {BOX_LABELS[b]} <b>{counts[b]}</b>
        </span>
      ))}
    </div>
  );
}
