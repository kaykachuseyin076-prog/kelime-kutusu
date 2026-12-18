# Kelime Kutusu — Ürün ve Teknik Tanım

Kullanıcı: Türkçe konuşan bir üniversite öğrencisi; İngilizce kelime, kalıp ve phrasal verb çalışıyor (500–600 kayıt, iki yön = ~1200 kart).
Hedef: Quizlet'e para vermeden, telefonda internetsiz çalışan, indir-kur-kullan bir APK.

## 1. Veri modeli (src/db/types.ts)
- **Deck (set)**, isteğe bağlı **Folder** içinde. `inDaily`: günlük çalışmaya dahil mi.
- **Entry (kayıt)**: `en`, `tr`, isteğe bağlı `example`, `note`, `starred`, `order`.
- **Card**: her kayıt için iki kart: `en-tr` (önde İngilizce) ve `tr-en`. id = `${entryId}:${dir}`. Leitner durumu kartta.
- **ReviewLog**: her cevap kaydı (istatistik ve seri için).
- **Settings**: tek satır, key='app'. Varsayılanlar `DEFAULT_SETTINGS`.
- **SavedSession**: yarıda kalan günlük oturum (uygulama kapanırsa kaldığı yerden devam).

## 2. Gün hesabı
- "Gün numarası" (`dayNumber`) = yerel saate göre, `dayStartHour` (varsayılan 04:00) kaydırmalı, 1970'ten bu yana gün sayısı. Gece 02:00'de çalışılan kart önceki güne sayılır.
- Kartın `due` alanı gün numarasıdır. `due <= bugün` ise kart vadesi gelmiştir.

## 3. Leitner kutuları (kullanıcının onayladığı sistem)
Kutular: `new` → `day` (1 Gün) → `week` (1 Hafta) → `month` (1 Ay) → `learned` (Öğrenildi).
Aralıklar ayarlardan: day=1, week=7, month=30 gün; learned için `learnedRecheckDays` (90, null=hiç gelmez).

| Kutu | Ne zaman gelir | Bildi → | Bilemedi → |
|---|---|---|---|
| day | due günü | week (due = bugün+7) | day (due = bugün+1), lapses++ |
| week | due günü | month (due = bugün+30) | day (due = bugün+1), lapses++ |
| month | due günü | learned (due = bugün+90 veya null) | day, lapses++ |
| learned | due günü (recheck açıksa) | learned (due = bugün+90) | day, lapses++ |

### 3.1 Yeni kart oturumu ("Yeni kartlar")
- Günlük yeni kart sayısı = `dailyNewLimit` (kart bazında) − bugün zaten tanışılan yeni kart sayısı.
- Aday kartlar: `box='new'`, `suspended=false`, set `inDaily=true`. Sıra `sortKey` (inOrder) veya rastgele.
- **Kardeş kural**: Bir kaydın iki yönü aynı gün tanıştırılmaz; bir yön tanıştırıldıktan sonra diğeri en erken `siblingSpacingDays` gün sonra gelir. Sonuç: 1. gün kelime 1–20 EN→TR, 2. gün kelime 1–20 TR→EN, 3. gün kelime 21–40 EN→TR…
- Turlar (`learnRounds`, varsayılan 3, en az 2):
  1. **Tur 1 – Tanışma**: her kart gösterilir; kullanıcı çevirip okur ("Sonraki"). Sonuç kaydedilmez.
  2. **Tur 2 – Kontrol**: her kart sorulur (cevap biçimi `answerMode`). **Bu turdaki sonuç kutuyu belirler**: bildi → `week`, bilemedi → `day`.
  3. **Tur 3..N – Pekiştirme**: tüm kartlar yeniden sorulur.
  4. **Ezber turu**: son turda bilinemeyenler, hepsi bir kez doğru bilinene kadar tekrar gelir (atlanabilir).
- **Özet ekranı ("Kutulara ayır")**: her kart önerilen kutusuyla listelenir; kullanıcı dokunarak `1 Gün` / `1 Hafta` arasında değiştirebilir (isterse `1 Ay`/`Öğrenildi` da seçebilir). "Kaydet" ile kartlar yazılır: `introducedDay=bugün`, `due = bugün + aralık`, ReviewLog(kind='learn').

### 3.2 Tekrar oturumu ("Tekrarlar")
- Vadesi gelen (`due <= bugün`, `box != new`, suspended değil, deck.inDaily) kartlar; en eski vade önce. `maxReviewsPerDay` varsa onunla sınırla.
- Aynı kaydın iki yönü aynı gün vadeliyse ikincisi bir sonraki güne ertelenir (kardeş gömme).
- Her kart bir kez sorulur; **ilk cevap kutuyu belirler** (tablo). Bilemediği kartlar oturum sonunda doğru bilinene kadar tekrar gelir (kutuyu değiştirmez).
- Özet ekranı: bildiğin/bilemediğin sayısı, kutulara dağılım; istenirse tek tek kutu düzeltme.
- Kaçırılan günler: kartlar kaybolmaz, birikmiş olarak sırayla gelir.

### 3.3 Cevap biçimleri (`answerMode`)
- `flip`: kartı çevir → "Bildim" / "Bilemedim" (kendi değerlendirmesi). Varsayılan.
- `choice`: 4 şıklı çoktan seçmeli (`study/distractors.ts`).
- `type`: cevabı yaz (`study/answerCheck.ts`); "neredeyse" → kullanıcı "Doğru say" diyebilir.
- `mixed`: tur 2 çoktan seçmeli, sonraki turlar ve tekrarlar yazma.

## 4. Serbest çalışma modları (setin sayfasından; kutuları DEĞİŞTİRMEZ)
- **Kartlar**: çevir, sağa kaydır = biliyorum, sola = bilmiyorum; karıştır; yön seçimi (EN→TR, TR→EN, karışık); yalnızca yıldızlılar; tur sonunda bilinmeyenlerle devam.
- **Öğren**: Quizlet Learn gibi — önce çoktan seçmeli, doğru bilinince yazma; her kelime yazarak doğru bilinene kadar; 7'li gruplar halinde ilerleme.
- **Yaz**: yalnızca yazarak cevap; sonunda doğru/yanlış listesi, yanlışları tekrar.
- **Test**: soru sayısı ve tipleri seçilir (yazılı, çoktan seçmeli, doğru/yanlış, eşleştirme); sonunda puan ve yanlışların listesi.
- **Eşleştir**: 6 çift (12 kutucuk), süre tutulur, set başına en iyi süre kaydı; yanlış eşleşmede ceza saniyesi.

## 5. Cevap kontrolü (answerCheck)
- Büyük/küçük harf yok sayılır (Türkçe için 'tr' locale: İ/ı doğru). Noktalama ve fazla boşluk yok sayılır.
- Beklenen cevap virgül, `;`, `/` ile ayrılmış birden çok anlam içerebilir; herhangi biri doğru.
- Parantez içi isteğe bağlı: "(bir şeyi) ertelemek" ↔ "ertelemek" doğru.
- İngilizcede baştaki "to " isteğe bağlı ("to give up" = "give up"); a/an/the başta isteğe bağlı.
- Türkçe karakter eksikliği (vazgecmek ↔ vazgeçmek) doğru sayılır (not ile).
- Küçük yazım hatası (Levenshtein: ≤4 harf: 0, 5–8: 1, 9+: 2) → `almost`.

## 6. Akıllı içe aktarma (src/import)
- Yapıştırma veya .txt/.csv/.tsv dosyası. Excel/Sheets kopyası = sekmeyle ayrılmış.
- Ayraç otomatik: sekme, ` - `, ` – `, ` — `, ` = `, `:`, `;`, `|`, `,`, `-` (en tutarlı olanı seçer). Elle de seçilebilir.
- Dönüşümlü satır biçimi (bir satır İngilizce, bir satır Türkçe) tanınır.
- Numara/madde işaretleri temizlenir ("1.", "1)", "a)", "-", "•", "*").
- Başlık satırı ("English / Turkish", "İngilizce - Türkçe", "term, definition") atlanır.
- **Dil tespiti** her parça için: Türkçe ipuçları (ç ğ ı ş ö ü İ; -mak/-mek, -lık/-lik, -sız, -ması; bir, ve, için, etmek, olmak…), İngilizce ipuçları (q w x; başta "to"; the/a/of/with; phrasal verb parçacıkları up/off/out/on/in/over/away/down/back; -ing/-tion…). Ters girilen satır otomatik yer değiştirir.
- Virgülle ayrılmış listede birden çok Türkçe anlam ("get over, atlatmak, üstesinden gelmek") dil sınırından bölünür: en=get over, tr="atlatmak, üstesinden gelmek".
- Üçüncü parça (uzun İngilizce cümle) → `example`.
- Önizleme tablosu: emin olunmayan satır sarı, hatalı satır kırmızı, mükerrer (setteki veya listedeki) uyarı; satır başına "yer değiştir", "düzenle", "çıkar"; tümünü yer değiştir.
- Yeni set olarak veya mevcut sete ekleme.

## 7. Diğer
- **Sesli okuma**: `platform/tts.ts` `speak(text, 'en')` — cihazın TTS motoru, internetsiz.
- **İstatistik**: günlük seri (streak), bugün çalışılan, kutu dağılımı (çubuk), son 12 hafta ısı haritası, en çok yanılınan kelimeler.
- **Yedekleme**: tüm veriyi JSON'a aktar (Android paylaş menüsü / Dosyalar), JSON'dan geri yükle (birleştir veya değiştir), CSV dışa aktarma.
- **Hatırlatma**: her gün seçilen saatte yerel bildirim ("Bugün 35 kartın seni bekliyor").
- **Tema**: sistem/açık/koyu. Arayüz tamamen Türkçe.
- **İlk açılış**: boş durumda büyük "Liste yapıştır" ve "Örnek seti ekle" düğmeleri.

## 8. Rotalar (src/App.tsx)
| Rota | Ekran | Sahibi |
|---|---|---|
| `/` | Bugün paneli | A |
| `/learn`, `/review` | Günlük oturumlar | A |
| `/decks`, `/folder/:id`, `/deck/:id`, `/deck/:id/edit`, `/deck/:id/entry/new`, `/deck/:id/entry/:entryId` | Set yönetimi | C |
| `/import`, `/deck/:id/import` | İçe aktarma | B |
| `/settings`, `/settings/backup` | Ayarlar, yedek | C |
| `/deck/:id/study/flashcards`, `/learn`, `/write` | Serbest modlar | D |
| `/deck/:id/study/test`, `/match`, `/stats` | Test, Eşleştir, İstatistik | E |
Serbest modlar şu sorgu parametrelerini kabul eder: `?dir=en-tr|tr-en|mixed&starred=1`.
