// Günlük hatırlatma bildirimi. (Agent E bu dosyayı tamamlar.)
// Sözleşme: scheduleDailyReminder("20:00") her gün o saatte bildirim kurar; cancelDailyReminder() kaldırır.

export async function scheduleDailyReminder(_time: string): Promise<boolean> {
  return false;
}

export async function cancelDailyReminder(): Promise<void> {}
