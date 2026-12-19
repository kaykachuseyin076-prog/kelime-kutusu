// Serbest çalışma modlarının ortak parçaları: veri yükleme (?dir, ?starred), boş durumlar, yardımcılar.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { getStudyItems } from '../db/repo';
import type { Deck, Direction, Entry } from '../db/types';
import { Button, EmptyState, Screen } from '../ui/components';
import './study.css';

export type DirParam = Direction | 'mixed';

export interface StudyData {
  deckId: string;
  /** undefined = yükleniyor, null = bulunamadı */
  deck: Deck | null | undefined;
  /** Setin tüm kayıtları (canlı) — çoktan seçmeli şık havuzu */
  all: Entry[] | undefined;
  /** Oturum başında alınan çalışma listesi (yıldız kaldırılınca listeden düşmez) */
  items: Entry[] | null;
  /** Kaydın canlı hali (yıldız/metin değişiklikleri) */
  live: (e: Entry) => Entry;
  dirParam: DirParam;
  starredOnly: boolean;
}

export function useStudyData(): StudyData {
  const { deckId = '' } = useParams();
  const [sp] = useSearchParams();
  const d = sp.get('dir');
  const dirParam: DirParam = d === 'tr-en' || d === 'mixed' ? d : 'en-tr';
  const starredOnly = sp.get('starred') === '1';
  const deck = useLiveQuery(async () => (await db.decks.get(deckId)) ?? null, [deckId]);
  const all = useLiveQuery(() => getStudyItems(deckId), [deckId]);
  const snapKey = `${deckId}|${starredOnly ? 1 : 0}`;
  const [snap, setSnap] = useState<{ key: string; items: Entry[] } | null>(null);
  useEffect(() => {
    if (all && snap?.key !== snapKey) setSnap({ key: snapKey, items: starredOnly ? all.filter((e) => e.starred) : all });
  }, [all, snap, snapKey, starredOnly]);
  const byId = useMemo(() => new Map((all ?? []).map((e) => [e.id, e])), [all]);
  const live = (e: Entry) => byId.get(e.id) ?? e;
  const items = snap?.key === snapKey ? snap.items : null;
  return { deckId, deck, all, items, live, dirParam, starredOnly };
}

/** Kayıt için yön: karışıkta her karta rastgele. */
export function pickDir(p: DirParam): Direction {
  if (p === 'mixed') return Math.random() < 0.5 ? 'en-tr' : 'tr-en';
  return p;
}

export function shuffled<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function historyIdx(): number {
  return (window.history.state as { idx?: number } | null)?.idx ?? 0;
}

/** Geçmişte geri gidilebiliyorsa geri, değilse set sayfasına. */
export function useLeave(deckId: string) {
  const nav = useNavigate();
  return () => (historyIdx() > 0 ? nav(-1) : nav(`/deck/${deckId}`, { replace: true }));
}

export function backTarget(deckId: string): true | string {
  return historyIdx() > 0 ? true : `/deck/${deckId}`;
}

/** Yükleniyor / set yok / kelime yok / yıldızlı yok durumlarını karşılar; hazırsa children(items). */
export function StudyGate({ title, data, children }: { title: string; data: StudyData; children: (items: Entry[]) => ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const { deck, items, all, deckId, starredOnly } = data;
  const back = backTarget(deckId);
  if (deck === null) {
    return (
      <Screen title={title} back={back === true ? true : '/decks'}>
        <EmptyState icon="decks" title="Set bulunamadı">
          <p className="muted small">Bu set silinmiş olabilir.</p>
          <Button onClick={() => nav('/decks', { replace: true })}>Setlere dön</Button>
        </EmptyState>
      </Screen>
    );
  }
  if (deck === undefined || items === null) {
    return (
      <Screen title={title} back={back}>
        <div className="st-loading" aria-busy="true" />
      </Screen>
    );
  }
  if (items.length === 0) {
    const noStars = starredOnly && (all?.length ?? 0) > 0;
    return (
      <Screen title={title} back={back}>
        {noStars ? (
          <EmptyState icon="star" title="Yıldızlı kelime yok">
            <p className="muted small">Kelime listesinde yıldıza dokunarak zorlandığın kelimeleri işaretleyebilirsin.</p>
            <Button
              onClick={() => {
                const qs = new URLSearchParams(loc.search);
                qs.delete('starred');
                nav(`${loc.pathname}?${qs}`, { replace: true });
              }}
            >
              Tüm kelimelerle çalış
            </Button>
          </EmptyState>
        ) : (
          <EmptyState icon="cards" title="Bu sette henüz kelime yok">
            <p className="muted small">Çalışmaya başlamak için önce kelime ekle.</p>
            <Button icon="plus" onClick={() => nav(`/deck/${deckId}/entry/new`)}>Kelime ekle</Button>
          </EmptyState>
        )}
      </Screen>
    );
  }
  return <>{children(items)}</>;
}

/** Tur sonu / bitiş ekranının üst kısmı: yüzde halkası + başlık. */
export function ResultHero({ title, subtitle, value, max }: { title: string; subtitle?: ReactNode; value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="st-hero">
      <div className="st-ring" style={{ ['--pct' as string]: pct }}>
        <span>%{pct}</span>
      </div>
      <h2>{title}</h2>
      {subtitle && <p className="muted">{subtitle}</p>}
    </div>
  );
}

/** Kelime satırı (özet listeleri). */
export function WordLine({ entry, tone, extra }: { entry: Entry; tone?: 'ok' | 'bad'; extra?: ReactNode }) {
  return (
    <div className={`st-word ${tone ?? ''}`}>
      <div className="st-word-en">{entry.en}</div>
      <div className="st-word-tr">{entry.tr}</div>
      {extra}
    </div>
  );
}
