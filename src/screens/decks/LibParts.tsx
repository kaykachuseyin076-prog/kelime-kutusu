// Set yönetimi ekranlarının ortak parçaları (Agent C): set kartı, kutu çubuğu, ad sorma sayfası,
// klasöre taşıma sayfası, eylem listesi.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, IconButton, Sheet } from '../../ui/components';
import { Icon, type IconName } from '../../ui/Icon';
import { useUI } from '../../ui/toast';
import { createFolder, updateDeck } from '../../db/repo';
import { BOX_LABELS, BOX_ORDER, type Deck, type Folder } from '../../db/types';
import { emptySummary, num, type BoxCounts, type DeckSummary } from './libUtils';
import '../screens.css';

/** Kutulara dağılımı gösteren ince, 5 renkli çubuk. */
export function BoxBar({ boxes, total, tall }: { boxes: BoxCounts; total: number; tall?: boolean }) {
  return (
    <div className={`lib-boxbar ${tall ? 'tall' : ''}`} aria-label="Kutulara dağılım">
      {total === 0 ? (
        <span className="lib-boxbar-empty" />
      ) : (
        BOX_ORDER.map((b) =>
          boxes[b] > 0 ? <span key={b} className={`box-${b}`} style={{ flexGrow: boxes[b] }} title={`${BOX_LABELS[b]}: ${boxes[b]}`} /> : null,
        )
      )}
    </div>
  );
}

/** Kutu açıklaması: renkli nokta + sayı + ad */
export function BoxLegend({ boxes }: { boxes: BoxCounts }) {
  return (
    <div className="lib-legend">
      {BOX_ORDER.map((b) => (
        <div key={b} className="lib-legend-item">
          <span className="lib-legend-num">
            <span className={`box-dot box-${b}`} />
            {num(boxes[b])}
          </span>
          <span className="lib-legend-label">{BOX_LABELS[b]}</span>
        </div>
      ))}
    </div>
  );
}

export function DueBadge({ due }: { due: number }) {
  if (due <= 0) return null;
  return <span className="lib-due">{num(due)} tekrar bekliyor</span>;
}

/** Setler/Klasör ekranındaki set kartı. */
export function DeckCard({
  deck, summary, folderName, onMore,
}: {
  deck: Deck;
  summary: DeckSummary | undefined;
  folderName?: string;
  onMore: (deck: Deck) => void;
}) {
  const nav = useNavigate();
  const s = summary ?? emptySummary();
  return (
    <div
      className="card lib-deck"
      role="button"
      tabIndex={0}
      data-testid="deck-card"
      onClick={() => nav(`/deck/${deck.id}`)}
      onKeyDown={(e) => e.key === 'Enter' && nav(`/deck/${deck.id}`)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMore(deck);
      }}
    >
      <div className="lib-deck-top">
        <div className="lib-deck-icon"><Icon name="cards" /></div>
        <div className="grow">
          <div className="lib-deck-name">{deck.name}</div>
          <div className="lib-deck-meta">
            <span>{num(s.words)} kelime</span>
            {folderName && (
              <span className="lib-deck-folder"><Icon name="folder" />{folderName}</span>
            )}
            {!deck.inDaily && <span className="faint">· günlüğe dahil değil</span>}
          </div>
        </div>
        <IconButton
          icon="more"
          label="Set seçenekleri"
          className="lib-more"
          onClick={(e) => {
            e.stopPropagation();
            onMore(deck);
          }}
        />
      </div>
      <BoxBar boxes={s.boxes} total={s.active} />
      {s.due > 0 && (
        <div className="lib-deck-bottom">
          <DueBadge due={s.due} />
        </div>
      )}
    </div>
  );
}

/** Alt sayfada simgeli eylem listesi. */
export interface ActionItem {
  icon: IconName;
  label: string;
  desc?: string;
  danger?: boolean;
  primary?: boolean;
  onClick: () => void;
  testId?: string;
}

export function ActionList({ items }: { items: ActionItem[] }) {
  return (
    <div className="lib-actions">
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          className={`lib-action ${it.danger ? 'danger' : ''} ${it.primary ? 'primary' : ''}`}
          onClick={it.onClick}
          data-testid={it.testId}
        >
          <span className="lib-action-icon"><Icon name={it.icon} /></span>
          <span className="grow">
            <span className="lib-action-label">{it.label}</span>
            {it.desc && <span className="lib-action-desc">{it.desc}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Ad sorma (set/klasör oluştur, yeniden adlandır). */
export function PromptSheet({
  open, title, label, initial = '', placeholder, okText = 'Kaydet', onSubmit, onClose, children,
}: {
  open: boolean;
  title: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  okText?: string;
  onSubmit: (value: string) => void | Promise<void>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setValue(initial);
      setBusy(false);
      // Klavye açılsın diye odakla (sayfa animasyonundan sonra).
      const t = window.setTimeout(() => ref.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [open, initial]);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!value.trim() || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onSubmit(value.trim());
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <form onSubmit={submit}>
        {label && <label className="label" htmlFor="lib-prompt">{label}</label>}
        <input
          id="lib-prompt"
          ref={ref}
          className="input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
        />
        {children}
        <div className="dialog-actions">
          <Button variant="secondary" onClick={onClose}>Vazgeç</Button>
          <Button type="submit" disabled={!value.trim() || busy}>{okText}</Button>
        </div>
      </form>
    </Sheet>
  );
}

/** Seti bir klasöre taşı (veya klasörden çıkar, ya da yeni klasör oluşturup taşı). */
export function MoveDeckSheet({ deck, folders, onClose }: { deck: Deck | null; folders: Folder[]; onClose: () => void }) {
  const { toast } = useUI();
  const [creating, setCreating] = useState(false);
  const move = async (folderId: string | null, folderName?: string) => {
    if (!deck) return;
    await updateDeck(deck.id, { folderId });
    toast(folderId ? `“${deck.name}” → ${folderName}` : `“${deck.name}” klasörden çıkarıldı`);
    onClose();
  };
  const sorted = [...folders].sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
  return (
    <>
      <Sheet open={!!deck && !creating} onClose={onClose} title="Klasöre taşı">
        <div className="lib-actions">
          <button type="button" className={`lib-action ${!deck?.folderId ? 'selected' : ''}`} onClick={() => move(null)}>
            <span className="lib-action-icon"><Icon name="decks" /></span>
            <span className="grow"><span className="lib-action-label">Klasörsüz</span><span className="lib-action-desc">Setler sayfasında doğrudan görünür</span></span>
            {!deck?.folderId && <Icon name="check" className="lib-check" />}
          </button>
          {sorted.map((f) => (
            <button key={f.id} type="button" className={`lib-action ${deck?.folderId === f.id ? 'selected' : ''}`} onClick={() => move(f.id, f.name)}>
              <span className="lib-action-icon"><Icon name="folder" /></span>
              <span className="grow"><span className="lib-action-label">{f.name}</span></span>
              {deck?.folderId === f.id && <Icon name="check" className="lib-check" />}
            </button>
          ))}
          <button type="button" className="lib-action primary" onClick={() => setCreating(true)}>
            <span className="lib-action-icon"><Icon name="plus" /></span>
            <span className="grow"><span className="lib-action-label">Yeni klasör oluştur…</span></span>
          </button>
        </div>
      </Sheet>
      <PromptSheet
        open={!!deck && creating}
        title="Yeni klasör"
        label="Klasör adı"
        placeholder="ör. Okul, YDS, Phrasal verbs"
        okText="Oluştur ve taşı"
        onClose={() => setCreating(false)}
        onSubmit={async (name) => {
          const f = await createFolder(name);
          setCreating(false);
          await move(f.id, f.name);
        }}
      />
    </>
  );
}

/** Setler ekranındaki klasör kutucuğu. */
export function FolderTile({ folder, count, onOpen }: { folder: Folder; count: number; onOpen: () => void }) {
  return (
    <button type="button" className="card lib-folder" onClick={onOpen} data-testid="folder-tile">
      <span className="lib-folder-icon"><Icon name="folder" /></span>
      <span className="lib-folder-name">{folder.name}</span>
      <span className="lib-folder-count">{count === 0 ? 'Boş' : `${num(count)} set`}</span>
    </button>
  );
}

/** Set kartının "…" menüsü (Setler ve Klasör ekranlarında ortak). */
export function DeckMenu({
  deck, onClose, onMove, extra = [],
}: {
  deck: Deck | null;
  onClose: () => void;
  onMove: (d: Deck) => void;
  /** Ek seçenekler (ör. Klasör ekranında "Klasörden çıkar") */
  extra?: ActionItem[];
}) {
  const nav = useNavigate();
  const { toast } = useUI();
  if (!deck) return null;
  return (
    <Sheet open onClose={onClose} title={deck.name}>
      <ActionList
        items={[
          { icon: 'cards', label: 'Seti aç', onClick: () => { onClose(); nav(`/deck/${deck.id}`); } },
          { icon: 'folder', label: 'Klasöre taşı…', onClick: () => onMove(deck), testId: 'move-deck' },
          ...extra,
          {
            icon: deck.inDaily ? 'x' : 'calendar',
            label: deck.inDaily ? 'Günlük çalışmadan çıkar' : 'Günlük çalışmaya dahil et',
            desc: deck.inDaily ? 'Bu setin kartları Bugün ekranında gelmez' : 'Bu setin kartları Bugün ekranında gelir',
            onClick: async () => {
              await updateDeck(deck.id, { inDaily: !deck.inDaily });
              toast(deck.inDaily ? 'Günlük çalışmadan çıkarıldı' : 'Günlük çalışmaya dahil edildi');
              onClose();
            },
          },
          { icon: 'edit', label: 'Düzenle', onClick: () => { onClose(); nav(`/deck/${deck.id}/edit`); } },
        ]}
      />
    </Sheet>
  );
}
