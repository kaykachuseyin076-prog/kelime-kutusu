// Setler sekmesi: klasörler, klasörsüz setler, arama, "+" ile yeni set/klasör/içe aktarma.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, Screen, Sheet } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { useUI } from '../../ui/toast';
import { db } from '../../db/schema';
import { createDeck, createFolder } from '../../db/repo';
import { useSettings } from '../../db/hooks';
import { addSampleDeck } from '../../data/sample';
import type { Deck } from '../../db/types';
import { ActionList, DeckCard, DeckMenu, FolderTile, MoveDeckSheet, PromptSheet } from './LibParts';
import { fold, useDeckSummaries } from './libUtils';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'tr', { numeric: true });

export default function DecksScreen() {
  const nav = useNavigate();
  const { toast } = useUI();
  const settings = useSettings();
  const decks = useLiveQuery(() => db.decks.toArray(), []);
  const folders = useLiveQuery(() => db.folders.toArray(), []);
  const summaries = useDeckSummaries(settings.dayStartHour);

  const [q, setQ] = useState('');
  const [fabOpen, setFabOpen] = useState(false);
  const [prompt, setPrompt] = useState<null | 'deck' | 'folder'>(null);
  const [menuDeck, setMenuDeck] = useState<Deck | null>(null);
  const [moveDeck, setMoveDeck] = useState<Deck | null>(null);

  const folderById = useMemo(() => new Map((folders ?? []).map((f) => [f.id, f])), [folders]);
  const loading = decks === undefined || folders === undefined;

  const view = useMemo(() => {
    const ds = [...(decks ?? [])].sort(byName);
    const fs = [...(folders ?? [])].sort(byName);
    const query = fold(q);
    const deckCount = new Map<string, number>();
    for (const d of ds) if (d.folderId && folderById.has(d.folderId)) deckCount.set(d.folderId, (deckCount.get(d.folderId) ?? 0) + 1);
    if (!query) {
      return { folders: fs, decks: ds.filter((d) => !d.folderId || !folderById.has(d.folderId)), deckCount, searching: false };
    }
    return {
      folders: fs.filter((f) => fold(f.name).includes(query)),
      decks: ds.filter((d) => fold(d.name).includes(query) || fold(d.description ?? '').includes(query)),
      deckCount,
      searching: true,
    };
  }, [decks, folders, folderById, q]);

  const isEmpty = !loading && decks!.length === 0 && folders!.length === 0;

  const newDeck = () => {
    setFabOpen(false);
    setPrompt('deck');
  };
  const newFolder = () => {
    setFabOpen(false);
    setPrompt('folder');
  };
  const importList = () => {
    setFabOpen(false);
    nav('/import');
  };
  const sample = async () => {
    await addSampleDeck();
    toast('Örnek set eklendi');
  };

  return (
    <Screen title="Setler" withNav bodyClassName="lib-body">
      {loading ? null : isEmpty ? (
        <div className="lib-empty">
          <EmptyState icon="decks" title="Henüz set yok">
            <p className="muted small">
              İngilizce–Türkçe listeni yapıştır; uygulama İngilizceleri ve Türkçeleri doğru tarafa kendisi yerleştirir.
            </p>
          </EmptyState>
          <div className="stack">
            <Button size="lg" block icon="import" onClick={importList}>Liste yapıştır (içe aktar)</Button>
            <Button variant="secondary" block icon="plus" onClick={newDeck}>Boş set oluştur</Button>
            <Button variant="secondary" block icon="folder" onClick={newFolder}>Klasör oluştur</Button>
            <Button variant="ghost" block icon="cards" onClick={sample}>Örnek set ekle</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="lib-search">
            <Icon name="search" />
            <input
              className="input"
              type="search"
              placeholder="Set veya klasör ara"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Set veya klasör ara"
            />
          </div>

          {view.folders.length > 0 && (
            <>
              <div className="section-title">Klasörler</div>
              <div className="lib-folder-grid">
                {view.folders.map((f) => (
                  <FolderTile key={f.id} folder={f} count={view.deckCount.get(f.id) ?? 0} onOpen={() => nav(`/folder/${f.id}`)} />
                ))}
              </div>
            </>
          )}

          {(view.decks.length > 0 || !view.searching) && (
            <div className="section-title">{view.searching ? 'Setler' : view.folders.length ? 'Klasörsüz setler' : 'Setler'}</div>
          )}
          <div className="list">
            {view.decks.map((d) => (
              <DeckCard
                key={d.id}
                deck={d}
                summary={summaries?.get(d.id)}
                folderName={view.searching && d.folderId ? folderById.get(d.folderId)?.name : undefined}
                onMore={setMenuDeck}
              />
            ))}
          </div>
          {!view.searching && view.decks.length === 0 && (
            <p className="muted small lib-hint">Tüm setlerin klasörlerde. Yeni set için “+” düğmesine dokun.</p>
          )}
          {view.searching && view.decks.length === 0 && view.folders.length === 0 && (
            <p className="muted center lib-hint">“{q}” için sonuç yok.</p>
          )}
        </>
      )}

      {!isEmpty && !loading && (
        <button type="button" className="lib-fab" aria-label="Yeni set, klasör veya liste ekle" onClick={() => setFabOpen(true)} data-testid="fab">
          <Icon name="plus" />
        </button>
      )}

      <Sheet open={fabOpen} onClose={() => setFabOpen(false)} title="Ekle">
        <ActionList
          items={[
            { icon: 'import', label: 'Liste yapıştır (içe aktar)', desc: 'İngilizce–Türkçe listeni yapıştır, taraflar otomatik ayrılır', primary: true, onClick: importList },
            { icon: 'plus', label: 'Boş set oluştur', desc: 'Kelimeleri tek tek ekle', onClick: newDeck, testId: 'new-deck' },
            { icon: 'folder', label: 'Klasör oluştur', desc: 'Setlerini gruplamak için', onClick: newFolder, testId: 'new-folder' },
          ]}
        />
      </Sheet>

      <PromptSheet
        open={prompt === 'deck'}
        title="Yeni set"
        label="Set adı"
        placeholder="ör. Phrasal Verbs 1"
        okText="Oluştur"
        onClose={() => setPrompt(null)}
        onSubmit={async (name) => {
          const d = await createDeck(name);
          setPrompt(null);
          nav(`/deck/${d.id}`);
        }}
      />
      <PromptSheet
        open={prompt === 'folder'}
        title="Yeni klasör"
        label="Klasör adı"
        placeholder="ör. Okul, YDS, Phrasal verbs"
        okText="Oluştur"
        onClose={() => setPrompt(null)}
        onSubmit={async (name) => {
          const f = await createFolder(name);
          setPrompt(null);
          nav(`/folder/${f.id}`);
        }}
      />

      <DeckMenu
        deck={menuDeck}
        onClose={() => setMenuDeck(null)}
        onMove={(d) => {
          setMenuDeck(null);
          setMoveDeck(d);
        }}
      />
      <MoveDeckSheet deck={moveDeck} folders={folders ?? []} onClose={() => setMoveDeck(null)} />
    </Screen>
  );
}
