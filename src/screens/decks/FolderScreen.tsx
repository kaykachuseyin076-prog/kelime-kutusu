// Klasör: içindeki setler, yeniden adlandırma, silme (setler silinmez), set taşıma.
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, IconButton, Screen, Sheet } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { useUI } from '../../ui/toast';
import { db } from '../../db/schema';
import { createDeck, deleteFolder, renameFolder, updateDeck } from '../../db/repo';
import { useSettings } from '../../db/hooks';
import type { Deck } from '../../db/types';
import { ActionList, DeckCard, DeckMenu, MoveDeckSheet, PromptSheet } from './LibParts';
import { canGoBack, num, useDeckSummaries } from './libUtils';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'tr', { numeric: true });

export default function FolderScreen() {
  const { folderId = '' } = useParams();
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const settings = useSettings();
  const folder = useLiveQuery(async () => (await db.folders.get(folderId)) ?? null, [folderId]);
  const folders = useLiveQuery(() => db.folders.toArray(), []);
  const allDecks = useLiveQuery(() => db.decks.toArray(), []);
  const summaries = useDeckSummaries(settings.dayStartHour);

  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [menuDeck, setMenuDeck] = useState<Deck | null>(null);
  const [moveDeck, setMoveDeck] = useState<Deck | null>(null);

  const decks = useMemo(() => (allDecks ?? []).filter((d) => d.folderId === folderId).sort(byName), [allDecks, folderId]);
  const others = useMemo(() => (allDecks ?? []).filter((d) => d.folderId !== folderId).sort(byName), [allDecks, folderId]);
  const folderNames = useMemo(() => new Map((folders ?? []).map((f) => [f.id, f.name])), [folders]);

  const back = canGoBack() ? true : '/decks';

  if (folder === null) {
    return (
      <Screen title="Klasör" back={back} withNav>
        <EmptyState icon="folder" title="Klasör bulunamadı">
          <p className="muted small">Bu klasör silinmiş olabilir.</p>
          <Button onClick={() => nav('/decks', { replace: true })}>Setlere dön</Button>
        </EmptyState>
      </Screen>
    );
  }

  const openPicker = () => {
    setMenuOpen(false);
    setPicked(new Set());
    setPickOpen(true);
  };

  const removeFolder = async () => {
    setMenuOpen(false);
    const ok = await confirm({
      title: 'Klasör silinsin mi?',
      message: decks.length
        ? `“${folder?.name}” klasörü silinecek. İçindeki ${num(decks.length)} set silinmez, Setler sayfasına taşınır.`
        : `“${folder?.name}” klasörü silinecek.`,
      okText: 'Klasörü sil',
      danger: true,
    });
    if (!ok) return;
    await deleteFolder(folderId);
    toast('Klasör silindi');
    nav('/decks', { replace: true });
  };

  const moveIn = async () => {
    const ids = [...picked];
    await db.transaction('rw', db.decks, async () => {
      for (const id of ids) await updateDeck(id, { folderId });
    });
    setPickOpen(false);
    toast(`${num(ids.length)} set taşındı`);
  };

  return (
    <Screen
      title={folder?.name ?? ''}
      back={back}
      withNav
      bodyClassName="lib-body"
      actions={<IconButton icon="more" label="Klasör seçenekleri" onClick={() => setMenuOpen(true)} data-testid="folder-menu" />}
    >
      {folder && (
        <>
          {decks.length > 0 && (
            <p className="muted small lib-folder-sub">
              <Icon name="folder" /> {num(decks.length)} set
            </p>
          )}
          {decks.length === 0 ? (
            <EmptyState icon="folder" title="Bu klasörde set yok">
              <p className="muted small">Var olan setlerini buraya taşıyabilir ya da yeni bir set oluşturabilirsin.</p>
            </EmptyState>
          ) : (
            <div className="list">
              {decks.map((d) => (
                <DeckCard key={d.id} deck={d} summary={summaries?.get(d.id)} onMore={setMenuDeck} />
              ))}
            </div>
          )}
          <div className="lib-folder-actions">
            <Button variant="secondary" block icon="folder" onClick={openPicker} disabled={others.length === 0} data-testid="move-in">
              Setleri bu klasöre taşı
            </Button>
            <Button variant="ghost" block icon="plus" onClick={() => setNewDeckOpen(true)}>Bu klasörde yeni set</Button>
          </div>
        </>
      )}

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={folder?.name}>
        <ActionList
          items={[
            { icon: 'edit', label: 'Yeniden adlandır', onClick: () => { setMenuOpen(false); setRenaming(true); }, testId: 'rename-folder' },
            { icon: 'folder', label: 'Setleri bu klasöre taşı', onClick: openPicker },
            { icon: 'trash', label: 'Klasörü sil', desc: 'İçindeki setler silinmez', danger: true, onClick: removeFolder, testId: 'delete-folder' },
          ]}
        />
      </Sheet>

      <PromptSheet
        open={renaming}
        title="Klasörü yeniden adlandır"
        label="Klasör adı"
        initial={folder?.name ?? ''}
        onClose={() => setRenaming(false)}
        onSubmit={async (name) => {
          await renameFolder(folderId, name);
          setRenaming(false);
          toast('Klasör adı değişti');
        }}
      />

      <PromptSheet
        open={newDeckOpen}
        title="Yeni set"
        label="Set adı"
        placeholder="ör. Phrasal Verbs 2"
        okText="Oluştur"
        onClose={() => setNewDeckOpen(false)}
        onSubmit={async (name) => {
          const d = await createDeck(name, { folderId });
          setNewDeckOpen(false);
          nav(`/deck/${d.id}`);
        }}
      />

      <Sheet open={pickOpen} onClose={() => setPickOpen(false)} title="Bu klasöre taşınacak setler">
        <div className="lib-pick">
          {others.map((d) => {
            const on = picked.has(d.id);
            return (
              <label key={d.id} className={`lib-pick-row ${on ? 'on' : ''}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const n = new Set(picked);
                    if (on) n.delete(d.id);
                    else n.add(d.id);
                    setPicked(n);
                  }}
                />
                <span className="grow">
                  <span className="lib-action-label">{d.name}</span>
                  <span className="lib-action-desc">
                    {num(summaries?.get(d.id)?.words ?? 0)} kelime
                    {d.folderId && folderNames.get(d.folderId) ? ` · şu an: ${folderNames.get(d.folderId)}` : ''}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={() => setPickOpen(false)}>Vazgeç</Button>
          <Button onClick={moveIn} disabled={picked.size === 0} data-testid="move-in-confirm">
            {picked.size ? `Taşı (${picked.size})` : 'Taşı'}
          </Button>
        </div>
      </Sheet>

      <DeckMenu
        deck={menuDeck}
        onClose={() => setMenuDeck(null)}
        onMove={(d) => {
          setMenuDeck(null);
          setMoveDeck(d);
        }}
        extra={
          menuDeck
            ? [
                {
                  icon: 'x',
                  label: 'Klasörden çıkar',
                  desc: 'Set, Setler sayfasında görünür',
                  onClick: async () => {
                    await updateDeck(menuDeck.id, { folderId: null });
                    toast(`“${menuDeck.name}” klasörden çıkarıldı`);
                    setMenuDeck(null);
                  },
                },
              ]
            : []
        }
      />
      <MoveDeckSheet deck={moveDeck} folders={folders ?? []} onClose={() => setMoveDeck(null)} />
    </Screen>
  );
}
