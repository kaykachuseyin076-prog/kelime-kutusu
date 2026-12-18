// Ayarlar: günlük çalışma, kutular, ses, görünüm, hatırlatma, veriler, hakkında.
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Screen, Segmented, Toggle } from '../ui/components';
import { Icon } from '../ui/Icon';
import { useUI } from '../ui/toast';
import { updateSettings } from '../db/repo';
import { useSettings } from '../db/hooks';
import { BOX_LABELS, type AnswerMode, type Settings, type Theme } from '../db/types';
import { speak } from '../platform/tts';
import { isNative } from '../platform/native';
import { cancelDailyReminder, scheduleDailyReminder } from '../platform/notifications';
import { getLastBackupAt } from '../platform/backup';
import { APP_VERSION, SettingRow, SettingsGroup, Stepper, useLocalSetting } from './settings/controls';
import './screens.css';

type Patch = Partial<Omit<Settings, 'key'>>;
// updateSettings okuma ve yazmayı ayrı işlemlerde yapar; art arda hızlı dokunuşlarda biri diğerini
// ezmesin diye yazmalar sıraya alınır.
let queue: Promise<unknown> = Promise.resolve();
const save = (p: Patch) => {
  queue = queue.then(() => updateSettings(p)).catch((e) => console.error('Ayar kaydedilemedi', e));
};

const ANSWER_HELP: Record<AnswerMode, string> = {
  flip: 'Kartı çevirip “Bildim / Bilemedim” dersin.',
  choice: '4 şıktan doğrusunu seçersin.',
  type: 'Cevabı klavyeyle yazarsın; küçük yazım hataları için “Doğru say” seçeneği çıkar.',
  mixed: 'Kontrol turunda şıklı, sonraki turlarda ve tekrarlarda yazarak.',
};

const DIR_HELP: Record<Settings['directions'], string> = {
  both: 'Her kelime iki karttır: İngilizce→Türkçe ve Türkçe→İngilizce. İkisi ayrı ayrı çalışılır.',
  'en-tr': 'Yalnızca İngilizce görüp Türkçesini hatırlarsın. Türkçe→İngilizce kartları askıya alınır (ilerlemeleri silinmez).',
  'tr-en': 'Yalnızca Türkçe görüp İngilizcesini hatırlarsın. İngilizce→Türkçe kartları askıya alınır (ilerlemeleri silinmez).',
};

const RECHECK_OPTIONS: { value: string; label: string }[] = [
  { value: 'null', label: 'Hiç (bir daha sorma)' },
  { value: '30', label: '30 günde bir' },
  { value: '60', label: '60 günde bir' },
  { value: '90', label: '90 günde bir' },
  { value: '180', label: '180 günde bir' },
  { value: '365', label: 'Yılda bir' },
];

export default function SettingsScreen() {
  const nav = useNavigate();
  const { toast } = useUI();
  const s = useSettings();
  const lastBackup = useLiveQuery(() => getLastBackupAt(), []);

  const [dailyNew, setDailyNew] = useLocalSetting(s.dailyNewLimit, (v) => save({ dailyNewLimit: v }));
  const [rounds, setRounds] = useLocalSetting(s.learnRounds, (v) => save({ learnRounds: v }));
  const [spacing, setSpacing] = useLocalSetting(s.siblingSpacingDays, (v) => save({ siblingSpacingDays: v }));
  const [maxRev, setMaxRev] = useLocalSetting(s.maxReviewsPerDay, (v) => save({ maxReviewsPerDay: v }));
  const [intervals, setIntervals] = useLocalSetting(s.intervals, (v) => save({ intervals: v }));
  const [rate, setRate] = useLocalSetting(s.speechRate, (v) => save({ speechRate: v }), 250);

  const recheckValue = s.learnedRecheckDays == null ? 'null' : String(s.learnedRecheckDays);
  const recheckOptions = RECHECK_OPTIONS.some((o) => o.value === recheckValue)
    ? RECHECK_OPTIONS
    : [...RECHECK_OPTIONS, { value: recheckValue, label: `${recheckValue} günde bir` }];

  const setReminder = async (on: boolean) => {
    save({ reminderEnabled: on });
    if (!on) {
      await cancelDailyReminder();
      return;
    }
    const ok = await scheduleDailyReminder(s.reminderTime);
    if (ok) toast(`Her gün ${s.reminderTime}'de hatırlatacağım`);
    else if (isNative()) {
      save({ reminderEnabled: false });
      toast('Bildirim izni verilmedi. Telefon ayarlarından Kelime Kutusu’na bildirim izni verebilirsin.');
    } else toast('Hatırlatma, telefona kurulan uygulamada çalışır.');
  };

  const setReminderTime = async (time: string) => {
    if (!/^\d{2}:\d{2}$/.test(time)) return;
    save({ reminderTime: time });
    if (s.reminderEnabled) {
      const ok = await scheduleDailyReminder(time);
      if (!ok && !isNative()) toast('Hatırlatma, telefona kurulan uygulamada çalışır.');
    }
  };

  const daysSinceBackup = lastBackup ? Math.floor((Date.now() - lastBackup) / 86_400_000) : null;

  return (
    <Screen title="Ayarlar" withNav bodyClassName="cfg-body">
      {/* ---------------- Günlük çalışma */}
      <SettingsGroup title="Günlük çalışma" icon="calendar">
        <SettingRow
          label="Günlük yeni kart"
          help={
            s.directions === 'both'
              ? 'Her gün tanışacağın yeni kart sayısı. Her kelime iki karttır (EN→TR ve TR→EN); iki yönü farklı günlerde gelir.'
              : 'Her gün tanışacağın yeni kelime sayısı.'
          }
          testId="set-daily-new"
        >
          <Stepper value={dailyNew} min={5} max={100} step={5} onChange={setDailyNew} />
        </SettingRow>
        <SettingRow
          label="Tur sayısı"
          help="1. tur tanışma, 2. tur kontrol (kartın kutusunu bu belirler), sonrakiler pekiştirme."
          testId="set-rounds"
        >
          <Stepper value={rounds} min={2} max={5} onChange={setRounds} />
        </SettingRow>
        <SettingRow label="Cevap biçimi" help={ANSWER_HELP[s.answerMode]} stacked testId="set-answer">
          <Segmented<AnswerMode>
            value={s.answerMode}
            onChange={(v) => save({ answerMode: v })}
            options={[
              { value: 'flip', label: 'Çevir' },
              { value: 'choice', label: 'Şıklı' },
              { value: 'type', label: 'Yazarak' },
              { value: 'mixed', label: 'Karışık' },
            ]}
          />
        </SettingRow>
        <SettingRow label="Çalışılacak yönler" help={DIR_HELP[s.directions]} stacked testId="set-directions">
          <Segmented<Settings['directions']>
            value={s.directions}
            onChange={(v) => save({ directions: v })}
            options={[
              { value: 'both', label: 'İki yön' },
              { value: 'en-tr', label: 'Sadece EN→TR' },
              { value: 'tr-en', label: 'Sadece TR→EN' },
            ]}
          />
        </SettingRow>
        {s.directions === 'both' && (
          <SettingRow
            label="İki yön arasındaki gün"
            help={`Bir kelimenin iki yönü aynı gün gelmez. ${spacing === 1 ? 'Bugün EN→TR, yarın TR→EN.' : `EN→TR'den ${spacing} gün sonra TR→EN gelir.`}`}
            testId="set-spacing"
          >
            <Stepper value={spacing} min={1} max={7} onChange={setSpacing} format={(v) => `${v} gün`} />
          </SettingRow>
        )}
        <SettingRow label="Yeni kart sırası" help={s.newCardOrder === 'inOrder' ? 'Setteki sırayla gelir.' : 'Rastgele seçilir.'}>
          <Segmented<Settings['newCardOrder']>
            value={s.newCardOrder}
            onChange={(v) => save({ newCardOrder: v })}
            options={[
              { value: 'inOrder', label: 'Sırayla' },
              { value: 'random', label: 'Karışık' },
            ]}
          />
        </SettingRow>
        <SettingRow
          label="Günlük tekrar sınırı"
          help={maxRev == null ? 'Sınırsız: vadesi gelen tüm tekrarlar gelir.' : 'Fazlası ertesi güne kalır (kartlar kaybolmaz).'}
          testId="set-maxrev"
        >
          <Toggle checked={maxRev != null} onChange={(on) => setMaxRev(on ? 100 : null)} label="Günlük tekrar sınırı" />
        </SettingRow>
        {maxRev != null && (
          <SettingRow label="En çok" help="Bir günde gelecek tekrar kartı sayısı.">
            <Stepper value={maxRev} min={10} max={500} step={10} onChange={setMaxRev} />
          </SettingRow>
        )}
      </SettingsGroup>

      {/* ---------------- Kutular */}
      <SettingsGroup title="Kutular" icon="box">
        <div className="cfg-boxes" aria-label="Kutu sistemi">
          {(['new', 'day', 'week', 'month', 'learned'] as const).map((b, i) => (
            <span key={b} className="cfg-box-step">
              {i > 0 && <span className="cfg-box-arrow">›</span>}
              <span className="cfg-box-chip"><span className={`box-dot box-${b}`} />{BOX_LABELS[b]}</span>
            </span>
          ))}
        </div>
        <p className="cfg-explain">
          <b className="ok">Bildin</b> → kart bir sonraki kutuya geçer. <b className="bad">Bilemedin</b> → kart “1 Gün” kutusuna döner.
          Kutunun süresi dolunca kart tekrar karşına gelir.
        </p>
        <SettingRow label="“1 Gün” kutusu" help="Bilemediğin kartlar kaç gün sonra tekrar gelsin.">
          <Stepper value={intervals.day} min={1} max={7} onChange={(v) => setIntervals({ ...intervals, day: v })} format={(v) => `${v} gün`} testId="iv-day" />
        </SettingRow>
        <SettingRow label="“1 Hafta” kutusu" help="İlk kez bildiğin kartlar kaç gün sonra gelsin.">
          <Stepper value={intervals.week} min={2} max={30} onChange={(v) => setIntervals({ ...intervals, week: v })} format={(v) => `${v} gün`} testId="iv-week" />
        </SettingRow>
        <SettingRow label="“1 Ay” kutusu" help="Haftalık tekrarı bildiğin kartlar kaç gün sonra gelsin.">
          <Stepper value={intervals.month} min={10} max={180} step={5} onChange={(v) => setIntervals({ ...intervals, month: v })} format={(v) => `${v} gün`} testId="iv-month" />
        </SettingRow>
        <SettingRow label="“Öğrenildi” kontrolü" help="Öğrenilen kartlar unutulmasın diye ara sıra sorulsun mu?" stacked htmlFor="cfg-recheck">
          <select
            id="cfg-recheck"
            className="select"
            value={recheckValue}
            onChange={(e) => save({ learnedRecheckDays: e.target.value === 'null' ? null : Number(e.target.value) })}
          >
            {recheckOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </SettingRow>
      </SettingsGroup>

      {/* ---------------- Ses */}
      <SettingsGroup title="Ses" icon="speaker">
        <SettingRow label="Otomatik seslendir" help="Kart açılınca İngilizce kelimeyi telefonun sesiyle oku (internetsiz).">
          <Toggle checked={s.autoSpeak} onChange={(v) => save({ autoSpeak: v })} label="Otomatik seslendir" />
        </SettingRow>
        <SettingRow label="Konuşma hızı" help={rate < 0.8 ? 'Yavaş' : rate > 1.1 ? 'Hızlı' : 'Normal'} stacked>
          <div className="cfg-slider-row">
            <input
              type="range"
              className="cfg-slider"
              min={0.5}
              max={1.5}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              aria-label="Konuşma hızı"
            />
            <span className="cfg-slider-val">{rate.toFixed(2).replace('.', ',')}×</span>
            <Button size="sm" variant="secondary" icon="play" onClick={() => speak('Hello, how are you?', 'en', rate)}>Dene</Button>
          </div>
        </SettingRow>
      </SettingsGroup>

      {/* ---------------- Görünüm */}
      <SettingsGroup title="Görünüm" icon="info">
        <SettingRow label="Tema" help="Sistem: telefonun açık/koyu ayarını izler." stacked testId="set-theme">
          <Segmented<Theme>
            value={s.theme}
            onChange={(v) => save({ theme: v })}
            options={[
              { value: 'system', label: 'Sistem' },
              { value: 'light', label: 'Açık' },
              { value: 'dark', label: 'Koyu' },
            ]}
          />
        </SettingRow>
      </SettingsGroup>

      {/* ---------------- Hatırlatma */}
      <SettingsGroup title="Hatırlatma" icon="bell">
        <SettingRow label="Günlük hatırlatma" help="Her gün seçtiğin saatte “Bugün çalışacak kartların var” bildirimi.">
          <Toggle checked={s.reminderEnabled} onChange={setReminder} label="Günlük hatırlatma" />
        </SettingRow>
        {s.reminderEnabled && (
          <SettingRow label="Saat" htmlFor="cfg-time">
            <input
              id="cfg-time"
              type="time"
              className="input cfg-time"
              value={s.reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
            />
          </SettingRow>
        )}
      </SettingsGroup>

      {/* ---------------- Veriler */}
      <SettingsGroup title="Veriler" icon="export">
        <button type="button" className="cfg-link" onClick={() => nav('/settings/backup')} data-testid="open-backup">
          <span className="grow">
            <span className="cfg-label">Yedekle ve geri yükle</span>
            <span className="cfg-help">
              {lastBackup
                ? `Son yedek: ${daysSinceBackup === 0 ? 'bugün' : `${daysSinceBackup} gün önce`}`
                : 'Henüz yedek alınmadı. Telefon değişirse verilerin kaybolmasın.'}
            </span>
          </span>
          <Icon name="back" className="cfg-chevron" />
        </button>
      </SettingsGroup>

      {/* ---------------- Hakkında */}
      <SettingsGroup title="Hakkında" icon="info">
        <div className="cfg-about">
          <div className="cfg-about-logo"><Icon name="box" /></div>
          <div className="grow">
            <div className="cfg-label">Kelime Kutusu</div>
            <div className="cfg-help">Sürüm {APP_VERSION}</div>
          </div>
        </div>
        <p className="cfg-explain">Tüm veriler yalnızca bu telefonda saklanır; internet gerekmez.</p>
      </SettingsGroup>
    </Screen>
  );
}
