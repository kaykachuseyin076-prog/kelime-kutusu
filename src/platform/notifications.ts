// Günlük hatırlatma bildirimi (@capacitor/local-notifications).
// Sözleşme: scheduleDailyReminder("20:00") her gün o saatte bildirim kurar; cancelDailyReminder() kaldırır.
// refreshReminderFromSettings() uygulama açılışında çağrılır (main.tsx): ayar açıksa hatırlatmayı yeniden kurar.
import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './native';
import { getSettings, updateSettings } from '../db/repo';

const REMINDER_ID = 1001;
const CHANNEL_ID = 'daily-reminder';

function parseTime(time: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

async function ensureChannel(): Promise<void> {
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Günlük hatırlatma',
      description: 'Her gün seçtiğin saatte çalışma hatırlatması',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    /* kanal zaten var ya da desteklenmiyor */
  }
}

/** Tam zamanlı alarm izni varsa kullan; yoksa sistem ayar ekranını açtırmamak için yaklaşık alarm. */
async function canUseExactAlarm(): Promise<boolean> {
  try {
    const r = await LocalNotifications.checkExactNotificationSetting();
    return r.exact_alarm === 'granted';
  } catch {
    return false;
  }
}

async function scheduleAt(hour: number, minute: number): Promise<void> {
  await ensureChannel();
  await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {});
  await LocalNotifications.schedule({
    notifications: [
      {
        id: REMINDER_ID,
        title: 'Kelime Kutusu',
        body: 'Bugünkü kartların seni bekliyor 📚',
        largeBody: 'Bugünkü kartların seni bekliyor 📚 Birkaç dakikalık tekrar serini korur.',
        channelId: CHANNEL_ID,
        autoCancel: true,
        isExactNotification: await canUseExactAlarm(),
        schedule: { on: { hour, minute, second: 0 }, allowWhileIdle: true },
      },
    ],
  });
}

/** Her gün `time` ("HH:MM", yerel saat) için bildirim kurar. İzin yoksa veya web'de false döner. */
export async function scheduleDailyReminder(time: string): Promise<boolean> {
  if (!isNative()) return false;
  const t = parseTime(time);
  if (!t) return false;
  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted' && perm.display !== 'denied') perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return false;
    await scheduleAt(t.hour, t.minute);
    return true;
  } catch (e) {
    console.warn('Hatırlatma kurulamadı', e);
    return false;
  }
}

export async function cancelDailyReminder(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
  } catch {
    /* yok say */
  }
}

/**
 * Açılışta çağrılır: ayar açıksa hatırlatmayı yeniden kurar (izin istemez).
 * İzin kalıcı olarak kaldırılmışsa ayarı kapatır ki Ayarlar ekranı gerçeği göstersin.
 */
export async function refreshReminderFromSettings(): Promise<void> {
  if (!isNative()) return;
  try {
    const s = await getSettings();
    if (!s.reminderEnabled) return;
    const t = parseTime(s.reminderTime);
    if (!t) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'denied') {
      await cancelDailyReminder();
      await updateSettings({ reminderEnabled: false });
      return;
    }
    if (perm.display !== 'granted') return;
    await scheduleAt(t.hour, t.minute);
  } catch (e) {
    console.warn('Hatırlatma yenilenemedi', e);
  }
}
