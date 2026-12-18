# Kelime Kutusu

Kişisel, tamamen çevrimdışı çalışan Android kelime kartı (flashcard) uygulaması: Quizlet tarzı modlar + Leitner kutu sistemi + akıllı liste içe aktarma.
Kullanıcı Türkçe konuşur; arayüz metinleri ve yanıtlar Türkçe olmalı.

## Teknoloji
- React 19 + TypeScript + Vite, veritabanı Dexie (IndexedDB), yönlendirme HashRouter.
- Capacitor 9 ile Android APK (`android/`). APK'yı GitHub Actions derler (`.github/workflows/android.yml`), main'e her push'ta Release oluşur.
- **Node 24 gerekir:** her komuttan önce `export PATH=/opt/node24/bin:$PATH` (bu ortamda).

## Komutlar
- `npm test` — Vitest birim testleri (fake-indexeddb ile)
- `npx tsc -b` — tip kontrolü
- `npm run build` — web derlemesi (`dist/`)
- `npm run e2e` — Playwright ile telefon ekranında uçtan uca test (e2e/)
- Android SDK bu ortamda yok; APK yalnızca CI'da derlenir.

## Kurallar
- İnternet yok: CDN, uzak font, ağ isteği kullanma. Her şey uygulamanın içinde.
- Veri erişimi `src/db/repo.ts` üzerinden; tipler `src/db/types.ts`. Şema değişikliği gerekirse yeni Dexie sürümü ekle, eskisini değiştirme.
- Ortak bileşenler `src/ui/` (Screen, Button, FlipCard, Sheet, useUI().toast/confirm). Stiller `src/styles/theme.css` değişkenleriyle; koyu temayı bozma.
- Yeni npm paketi eklemeden önce gerçekten gerekli mi düşün; Capacitor eklentisi eklenirse `npx cap sync android` çalıştır.
- Ayrıntılı ürün tanımı: `docs/SPEC.md`.
