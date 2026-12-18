// Yedekleme: JSON dışa aktar (paylaş/indir), JSON'dan geri yükle (birleştir / tümünü değiştir), CSV.
import { useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Screen } from '../ui/components';
import { Icon } from '../ui/Icon';
import { useUI } from '../ui/toast';
import { db } from '../db/schema';
import { getSettings } from '../db/repo';
import { isNative } from '../platform/native';
import { cancelDailyReminder, scheduleDailyReminder } from '../platform/notifications';
import {
  BackupError,
  describeBackup,
  exportBackup,
  exportCsv,
  getLastBackupAt,
  parseBackup,
  restoreBackup,
  type ParsedBackup,
  type RestoreMode,
  type RestoreSummary,
} from '../platform/backup';
import { canGoBack } from './decks/libUtils';
import './screens.css';

const REMIND_AFTER_DAYS = 14;

function fmtDate(d: Date): string {
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}
function fmtDateTime(d: Date): string {
  return `${fmtDate(d)} ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}
const n = (x: number) => x.toLocaleString('tr-TR');

export default function BackupScreen() {
  const { toast, confirm } = useUI();
  const native = isNative();
  const lastBackup = useLiveQuery(() => getLastBackupAt(), []);
  const counts = useLiveQuery(async () => ({ decks: await db.decks.count(), entries: await db.entries.count() }), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState<null | 'export' | 'csv' | 'read' | 'restore'>(null);
  const [pending, setPending] = useState<{ parsed: ParsedBackup; fileName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RestoreSummary | null>(null);

  const days = lastBackup ? Math.floor((Date.now() - lastBackup) / 86_400_000) : null;
  const hasData = (counts?.entries ?? 0) > 0;
  const remind = hasData && (days === null || days > REMIND_AFTER_DAYS);

  const doExport = async () => {
    setBusy('export');
    try {
      const r = await exportBackup();
      if (r.result === 'cancelled') toast('Paylaşım iptal edildi; yedek kaydedilmedi');
      else toast(r.result === 'shared' ? 'Yedek paylaşıldı' : 'Yedek dosyası indirildi');
    } catch (e) {
      console.error(e);
      toast('Yedek oluşturulamadı');
    } finally {
      setBusy(null);
    }
  };

  const doCsv = async () => {
    setBusy('csv');
    try {
      const r = await exportCsv();
      if (r.result !== 'cancelled') toast(`${n(r.rows)} kelime CSV olarak ${r.result === 'shared' ? 'paylaşıldı' : 'indirildi'}`);
    } catch (e) {
      console.error(e);
      toast('CSV oluşturulamadı');
    } finally {
      setBusy(null);
    }
  };

  const onFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setError(null);
    setResult(null);
    setPending(null);
    setBusy('read');
    try {
      const text = await file.text();
      setPending({ parsed: parseBackup(text), fileName: file.name });
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'Dosya okunamadı.');
    } finally {
      setBusy(null);
    }
  };

  const doRestore = async (mode: RestoreMode) => {
    if (!pending) return;
    if (mode === 'replace') {
      const ok = await confirm({
        title: 'Tüm veriler değiştirilsin mi?',
        message: 'Bu telefondaki tüm setler, kelimeler, ilerleme ve ayarlar silinip yedektekilerle değiştirilecek. Bu işlem geri alınamaz.',
        okText: 'Evet, değiştir',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy('restore');
    try {
      const sum = await restoreBackup(pending.parsed, mode);
      if (sum.settingsRestored) {
        const s = await getSettings();
        if (s.reminderEnabled) await scheduleDailyReminder(s.reminderTime);
        else await cancelDailyReminder();
      }
      setResult(sum);
      setPending(null);
      toast('Geri yükleme tamamlandı');
    } catch (e) {
      console.error(e);
      setError('Geri yükleme başarısız oldu; hiçbir veri değiştirilmedi.');
    } finally {
      setBusy(null);
    }
  };

  const info = pending ? describeBackup(pending.parsed.file) : null;

  return (
    <Screen title="Yedekleme" back={canGoBack() ? true : '/settings'} bodyClassName="cfg-body">
      {/* Durum */}
      <div className={`card cfg-status ${remind ? 'warn' : ''}`} data-testid="backup-status">
        <span className="cfg-status-icon"><Icon name={remind ? 'info' : 'check'} /></span>
        <div className="grow">
          <div className="cfg-label">
            {lastBackup ? `Son yedek: ${fmtDate(new Date(lastBackup))}` : 'Henüz yedek alınmadı'}
          </div>
          <div className="cfg-help">
            {remind
              ? lastBackup
                ? `Son yedeğin üzerinden ${days} gün geçti. Telefon kaybolur ya da uygulama silinirse veriler gider; şimdi yeni bir yedek al.`
                : 'Veriler yalnızca bu telefonda. Telefon kaybolur ya da uygulama silinirse gider; arada bir yedek al.'
              : days === 0
                ? 'Bugün yedek aldın.'
                : `${days} gün önce yedek aldın.`}
          </div>
        </div>
      </div>

      {/* Yedek al */}
      <section className="cfg-group">
        <h2 className="cfg-group-title"><Icon name="export" />Yedek al</h2>
        <div className="card cfg-card cfg-pad">
          <p className="cfg-explain first">
            Tüm setler, kelimeler, kutu ilerlemesi, geçmiş ve ayarlar tek bir dosyaya kaydedilir.
            {native
              ? ' Paylaş menüsü açılır: Google Drive’a, Dosyalar’a ya da kendine WhatsApp ile gönderebilirsin.'
              : ' Dosya, tarayıcının İndirilenler klasörüne iner.'}
          </p>
          <Button block icon="export" onClick={doExport} disabled={busy !== null || !counts} data-testid="export-json">
            {busy === 'export' ? 'Hazırlanıyor…' : 'Yedeği dışa aktar (JSON)'}
          </Button>
          {counts && (
            <p className="tiny faint center cfg-counts">{n(counts.decks)} set · {n(counts.entries)} kelime</p>
          )}
        </div>
      </section>

      {/* Geri yükle */}
      <section className="cfg-group">
        <h2 className="cfg-group-title"><Icon name="import" />Yedekten geri yükle</h2>
        <div className="card cfg-card cfg-pad">
          <p className="cfg-explain first">Daha önce aldığın yedek dosyasını (.json) seç.</p>
          <input
            ref={fileRef}
            type="file"
            accept={native ? undefined : '.json,application/json'}
            onChange={onFile}
            className="cfg-file"
            data-testid="import-file"
          />
          <Button variant="secondary" block icon="import" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
            {busy === 'read' ? 'Okunuyor…' : 'Yedek dosyası seç'}
          </Button>

          {error && <div className="cfg-alert bad" role="alert">{error}</div>}

          {pending && info && (
            <div className="cfg-pending" data-testid="restore-options">
              <div className="cfg-file-info">
                <Icon name="box" />
                <div className="grow">
                  <div className="small bold">{pending.fileName}</div>
                  <div className="tiny muted">
                    {info.exportedAt ? `${fmtDateTime(info.exportedAt)} tarihli · ` : ''}
                    {n(info.decks)} set, {n(info.entries)} kelime{info.reviews ? `, ${n(info.reviews)} cevap kaydı` : ''}
                    {pending.parsed.skipped ? ` · ${n(pending.parsed.skipped)} bozuk kayıt atlanacak` : ''}
                  </div>
                </div>
              </div>
              <button type="button" className="cfg-choice" onClick={() => doRestore('merge')} disabled={busy !== null} data-testid="restore-merge">
                <span className="cfg-choice-title">Birleştir</span>
                <span className="cfg-help">Mevcut verilerin korunur. Yedekte olup telefonda olmayan setler eklenir, aynı kelimeler güncellenir; daha ileri olan kutu ilerlemesi kalır.</span>
              </button>
              <button type="button" className="cfg-choice danger" onClick={() => doRestore('replace')} disabled={busy !== null} data-testid="restore-replace">
                <span className="cfg-choice-title">Tümünü değiştir</span>
                <span className="cfg-help">Telefondaki her şey silinir, yedek olduğu gibi yüklenir (ayarlar dahil). Yeni telefona geçerken kullan.</span>
              </button>
              <Button variant="ghost" block onClick={() => setPending(null)}>Vazgeç</Button>
            </div>
          )}

          {result && <RestoreResult r={result} />}
        </div>
      </section>

      {/* CSV */}
      <section className="cfg-group">
        <h2 className="cfg-group-title"><Icon name="decks" />CSV</h2>
        <div className="card cfg-card cfg-pad">
          <p className="cfg-explain first">
            Kelime listelerini Excel veya Google E-Tablolar’da açılabilen bir dosyaya aktar. Kutu ilerlemesi içermez; tam yedek için JSON kullan.
          </p>
          <Button variant="secondary" block icon="export" onClick={doCsv} disabled={busy !== null || !hasData} data-testid="export-csv">
            {busy === 'csv' ? 'Hazırlanıyor…' : 'Tüm setleri CSV olarak dışa aktar'}
          </Button>
        </div>
      </section>
    </Screen>
  );
}

function RestoreResult({ r }: { r: RestoreSummary }) {
  const lines: string[] = [];
  if (r.mode === 'replace') {
    lines.push(`${n(r.decksAdded)} set ve ${n(r.entriesAdded)} kelime yüklendi.`);
    if (r.reviewsAdded) lines.push(`${n(r.reviewsAdded)} cevap kaydı geri geldi.`);
    if (r.settingsRestored) lines.push('Ayarlar yedekteki gibi ayarlandı.');
  } else {
    lines.push(r.decksAdded ? `${n(r.decksAdded)} yeni set eklendi.` : 'Yeni set yok; tüm setler zaten telefonda.');
    if (r.entriesAdded) lines.push(`${n(r.entriesAdded)} kelime eklendi.`);
    if (r.entriesUpdated) lines.push(`${n(r.entriesUpdated)} kelime güncellendi.`);
    if (r.entriesUnchanged) lines.push(`${n(r.entriesUnchanged)} kelime zaten günceldi.`);
    if (r.reviewsAdded) lines.push(`${n(r.reviewsAdded)} cevap kaydı eklendi.`);
    lines.push('Ayarların değişmedi.');
  }
  if (r.skipped) lines.push(`${n(r.skipped)} bozuk kayıt atlandı.`);
  return (
    <div className="cfg-alert ok" role="status" data-testid="restore-result">
      <div className="bold"><Icon name="check" /> Geri yükleme tamamlandı</div>
      <ul>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}
