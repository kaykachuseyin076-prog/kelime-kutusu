// Seti düzenle: ad, açıklama, klasör, günlük çalışmaya dahil, CSV dışa aktarma, silme.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, EmptyState, Screen, Toggle } from '../../ui/components';
import { useUI } from '../../ui/toast';
import { db } from '../../db/schema';
import { createFolder, deleteDeck, updateDeck } from '../../db/repo';
import { exportCsv } from '../../platform/backup';
import { PromptSheet } from './LibParts';
import { canGoBack, historyDepth, num } from './libUtils';

const NEW_FOLDER = '__new__';

export default function DeckEditScreen() {
  const { deckId = '' } = useParams();
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const deck = useLiveQuery(async () => (await db.decks.get(deckId)) ?? null, [deckId]);
  const folders = useLiveQuery(() => db.folders.toArray(), []);
  const wordCount = useLiveQuery(() => db.entries.where('deckId').equals(deckId).count(), [deckId]);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [inDaily, setInDaily] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (deck && !loaded) {
      setName(deck.name);
      setDescription(deck.description ?? '');
      setFolderId(deck.folderId ?? '');
      setInDaily(deck.inDaily);
      setLoaded(true);
    }
  }, [deck, loaded]);

  const goBack = () => (canGoBack() ? nav(-1) : nav(`/deck/${deckId}`, { replace: true }));

  if (deck === null) {
    return (
      <Screen title="Seti düzenle" back={canGoBack() ? true : '/decks'}>
        <EmptyState icon="decks" title="Set bulunamadı" />
      </Screen>
    );
  }

  const dirty =
    loaded &&
    !!deck &&
    (name.trim() !== deck.name || description.trim() !== (deck.description ?? '') || folderId !== (deck.folderId ?? '') || inDaily !== deck.inDaily);

  const save = async () => {
    if (!name.trim()) {
      toast('Set adı boş olamaz');
      return;
    }
    await updateDeck(deckId, {
      name: name.trim(),
      description: description.trim() || undefined,
      folderId: folderId || null,
      inDaily,
    });
    toast('Kaydedildi');
    goBack();
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Set silinsin mi?',
      message: `“${deck?.name}” seti, içindeki ${num(wordCount ?? 0)} kelime ve tüm ilerlemesi kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
      okText: 'Seti sil',
      danger: true,
    });
    if (!ok) return;
    await deleteDeck(deckId);
    toast('Set silindi');
    // Düzenle ekranı + set sayfası geçmişten atlanır.
    if (historyDepth() >= 2) nav(-2);
    else nav('/decks', { replace: true });
  };

  const csv = async () => {
    setBusy(true);
    try {
      const r = await exportCsv(deckId);
      if (r.result !== 'cancelled') toast(`${num(r.rows)} kelime CSV olarak ${r.result === 'shared' ? 'paylaşıldı' : 'indirildi'}`);
    } catch {
      toast('CSV oluşturulamadı');
    } finally {
      setBusy(false);
    }
  };

  const sortedFolders = [...(folders ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));

  return (
    <Screen
      title="Seti düzenle"
      back={canGoBack() ? true : `/deck/${deckId}`}
      footer={
        <Button block onClick={save} disabled={!dirty || !name.trim()} data-testid="save-deck">
          Kaydet
        </Button>
      }
    >
      {loaded && (
        <>
          <div className="field">
            <label className="label" htmlFor="deck-name">Set adı</label>
            <input id="deck-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div className="field">
            <label className="label" htmlFor="deck-desc">Açıklama <span className="faint">(isteğe bağlı)</span></label>
            <textarea
              id="deck-desc"
              className="textarea lib-textarea-sm"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="ör. Ünite 3 kelimeleri"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="deck-folder">Klasör</label>
            <select
              id="deck-folder"
              className="select"
              value={folderId}
              onChange={(e) => {
                if (e.target.value === NEW_FOLDER) setNewFolderOpen(true);
                else setFolderId(e.target.value);
              }}
            >
              <option value="">Klasör yok</option>
              {sortedFolders.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
              <option value={NEW_FOLDER}>+ Yeni klasör oluştur…</option>
            </select>
          </div>
          <div className="card lib-daily standalone">
            <div className="grow">
              <div className="lib-daily-title">Bugünkü çalışmaya dahil</div>
              <div className="tiny muted">Açıkken bu setin yeni kartları ve tekrarları Bugün ekranına gelir.</div>
            </div>
            <Toggle checked={inDaily} onChange={setInDaily} label="Bugünkü çalışmaya dahil" />
          </div>

          <div className="section-title">Diğer</div>
          <div className="stack">
            <Button variant="secondary" block icon="export" onClick={csv} disabled={busy || !wordCount}>
              Bu seti CSV olarak dışa aktar
            </Button>
            <Button variant="danger" block icon="trash" onClick={remove} data-testid="delete-deck">
              Seti sil
            </Button>
          </div>
        </>
      )}

      <PromptSheet
        open={newFolderOpen}
        title="Yeni klasör"
        label="Klasör adı"
        okText="Oluştur"
        onClose={() => setNewFolderOpen(false)}
        onSubmit={async (n) => {
          const f = await createFolder(n);
          setFolderId(f.id);
          setNewFolderOpen(false);
        }}
      />
    </Screen>
  );
}
