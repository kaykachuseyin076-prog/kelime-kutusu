// Önizleme listesindeki tek satır: İngilizce | ⇄ | Türkçe | düzenle; satır içi düzenleyici.
import { memo, useState } from 'react';
import { Button } from '../ui/components';
import { Icon } from '../ui/Icon';
import type { ParsedRow } from './parse';

export interface RowActions {
  onSwap: (row: ParsedRow) => void;
  onEdit: (row: ParsedRow) => void;
  onRemove: (row: ParsedRow) => void;
  onSave: (row: ParsedRow, patch: { en: string; tr: string; example: string }) => void;
  onCancel: () => void;
}

function RowEditor({ row, actions }: { row: ParsedRow; actions: RowActions }) {
  const [en, setEn] = useState(row.en);
  const [tr, setTr] = useState(row.tr);
  const [ex, setEx] = useState(row.example ?? '');
  return (
    <div className="imp-editor">
      <label className="label" htmlFor={`en-${row.id}`}>İngilizce</label>
      <input id={`en-${row.id}`} className="input" value={en} autoFocus lang="en" autoCapitalize="off" onChange={(e) => setEn(e.target.value)} />
      <div className="imp-editor-swap">
        <button
          type="button"
          className="chip"
          onClick={() => {
            setEn(tr);
            setTr(en);
          }}
        >
          <Icon name="swap" /> Yer değiştir
        </button>
      </div>
      <label className="label" htmlFor={`tr-${row.id}`}>Türkçe</label>
      <input id={`tr-${row.id}`} className="input" value={tr} lang="tr" autoCapitalize="off" onChange={(e) => setTr(e.target.value)} />
      <label className="label imp-editor-ex" htmlFor={`ex-${row.id}`}>Örnek cümle (isteğe bağlı)</label>
      <input id={`ex-${row.id}`} className="input" value={ex} lang="en" onChange={(e) => setEx(e.target.value)} />
      <div className="imp-editor-actions">
        <Button variant="danger" size="sm" icon="trash" onClick={() => actions.onRemove(row)}>Çıkar</Button>
        <span className="grow" />
        <Button variant="secondary" size="sm" onClick={actions.onCancel}>Vazgeç</Button>
        <Button size="sm" icon="check" onClick={() => actions.onSave(row, { en, tr, example: ex })}>Kaydet</Button>
      </div>
    </div>
  );
}

function ImportRowView({ row, editing, actions }: { row: ParsedRow; editing: boolean; actions: RowActions }) {
  const cls = `imp-row is-${row.status}${editing ? ' is-editing' : ''}`;
  if (editing) {
    return (
      <div className={cls} data-row={row.lineNo}>
        <RowEditor row={row} actions={actions} />
      </div>
    );
  }
  const showMeta = row.issues.length > 0 || row.swapped;
  return (
    <div className={cls} data-row={row.lineNo}>
      <div className="imp-cells">
        <button type="button" className="imp-text imp-en" lang="en" onClick={() => actions.onEdit(row)}>
          {row.en || <span className="imp-missing">İngilizce yok</span>}
        </button>
        <button type="button" className="imp-swap" aria-label="Tarafları değiştir" title="Tarafları değiştir" onClick={() => actions.onSwap(row)}>
          <Icon name="swap" />
        </button>
        <button type="button" className="imp-text imp-tr" lang="tr" onClick={() => actions.onEdit(row)}>
          {row.tr || <span className="imp-missing">Türkçe yok</span>}
        </button>
        <button type="button" className="imp-act" aria-label="Düzenle" title="Düzenle" onClick={() => actions.onEdit(row)}>
          <Icon name="edit" />
        </button>
      </div>
      {row.example && <div className="imp-example">“{row.example}”</div>}
      {showMeta && (
        <div className="imp-meta">
          {row.swapped && row.status !== 'error' && <span className="imp-badge">⇄ çevrildi</span>}
          {row.duplicate && <span className="imp-badge is-dup">{row.duplicate === 'deck' ? 'Sette var' : 'Tekrar'}</span>}
          {row.issues.length > 0 && (
            <span className="imp-issue">
              Satır {row.lineNo}: {row.issues[0]}
            </span>
          )}
          {row.status === 'error' && (
            <button type="button" className="imp-remove" onClick={() => actions.onRemove(row)}>
              Çıkar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export const ImportRow = memo(ImportRowView);
