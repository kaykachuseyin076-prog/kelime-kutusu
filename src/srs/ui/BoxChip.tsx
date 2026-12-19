// Kutu etiketi (dokun = değiştir, basılı tut = tüm kutular) ve kutu seçme sayfası.
import { Sheet } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { BOX_LABELS, type Box } from '../../db/types';
import { intervalLabel, STUDY_BOXES, type IntervalSettings, type StudyBox } from '../scheduler';
import { useLongPress } from './hooks';
import './srs.css';

export function BoxChip({
  box, onTap, onLongPress, title, static: isStatic,
}: {
  box: Box;
  onTap?: () => void;
  onLongPress?: () => void;
  title?: string;
  /** Yalnızca gösterim (dokunulamaz) */
  static?: boolean;
}) {
  const handlers = useLongPress(() => onLongPress?.(), () => onTap?.());
  if (isStatic || (!onTap && !onLongPress)) {
    return (
      <span className={`srs-boxchip srs-boxchip-${box} is-static`}>
        <span className={`box-dot box-${box}`} />
        {BOX_LABELS[box]}
      </span>
    );
  }
  return (
    <button type="button" className={`srs-boxchip srs-boxchip-${box}`} title={title ?? 'Değiştirmek için dokun, diğer kutular için basılı tut'} {...handlers}>
      <span className={`box-dot box-${box}`} />
      {BOX_LABELS[box]}
    </button>
  );
}

/** Kutu seçme alt sayfası (1 Gün / 1 Hafta / 1 Ay / Öğrenildi). */
export function BoxPickerSheet({
  open, onClose, value, onPick, settings, title = 'Kutuyu seç', subtitle,
}: {
  open: boolean;
  onClose: () => void;
  value?: StudyBox;
  onPick: (box: StudyBox) => void;
  settings: IntervalSettings;
  title?: string;
  subtitle?: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {subtitle && <div className="muted small srs-picker-sub">{subtitle}</div>}
      <div className="srs-picker">
        {STUDY_BOXES.map((b) => (
          <button
            key={b}
            type="button"
            className={`srs-picker-opt ${value === b ? 'active' : ''}`}
            onClick={() => {
              onPick(b);
              onClose();
            }}
          >
            <span className={`srs-picker-dot box-${b}`} />
            <span className="grow">
              <span className="srs-picker-label">{BOX_LABELS[b]}</span>
              <span className="srs-picker-desc">{intervalLabel(b, settings)}</span>
            </span>
            {value === b && <Icon name="check" className="srs-picker-check" />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
