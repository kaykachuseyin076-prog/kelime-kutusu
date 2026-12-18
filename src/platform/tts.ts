// Sesli okuma: APK'da cihazın kendi TTS motoru (internetsiz), tarayıcıda Web Speech API.
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isNative } from './native';

export type SpeakLang = 'en' | 'tr';
const LOCALE: Record<SpeakLang, string> = { en: 'en-US', tr: 'tr-TR' };

export async function speak(text: string, lang: SpeakLang = 'en', rate = 0.9): Promise<void> {
  const clean = text.replace(/\(.*?\)/g, '').trim();
  if (!clean) return;
  try {
    if (isNative()) {
      await TextToSpeech.stop().catch(() => {});
      await TextToSpeech.speak({ text: clean, lang: LOCALE[lang], rate, pitch: 1, volume: 1, category: 'ambient' });
      return;
    }
    const synth = globalThis.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = LOCALE[lang];
    u.rate = rate;
    synth.speak(u);
  } catch {
    // Ses motoru yoksa sessizce geç.
  }
}

export async function stopSpeaking(): Promise<void> {
  try {
    if (isNative()) await TextToSpeech.stop();
    else globalThis.speechSynthesis?.cancel();
  } catch {
    /* yok say */
  }
}
