# Kelime Kutusu 📦

İngilizce kelime, kalıp ve phrasal verb çalışmak için kişisel kart (flashcard) uygulaması.
Quizlet tarzı çalışma modları + Leitner kutu sistemi + akıllı liste içe aktarma.
**İnternet gerekmez, hesap yoktur; tüm veriler yalnızca senin telefonunda saklanır.**

## Telefona kurulum (bir kez)

1. Bu sayfanın sağındaki **Releases** bölümünden en yeni sürümü aç ve `KelimeKutusu-….apk` dosyasını indir.
2. İndirilen dosyaya dokun.
3. Android ilk seferde "Bu kaynaktan yüklemeye izin ver" diye sorar → izin ver → **Yükle**.
4. Ana ekranda **Kelime Kutusu** simgesi belirir. Hepsi bu.

**Güncelleme:** Yeni bir APK geldiğinde aynı şekilde indirip kur. Eskisinin üstüne kurulur, kelimelerin ve ilerlemen silinmez.

## İlk kullanım

1. **Bugün** ekranında **Liste yapıştır**'a dokun.
2. Kelime listeni olduğu gibi yapıştır (Word, Excel, Google E-Tablolar, not defteri, WhatsApp… fark etmez):
   ```
   give up - vazgeçmek
   bakmak, ilgilenmek = look after
   put off	ertelemek
   ```
   Uygulama ayraçları kendisi bulur, hangi tarafın İngilizce hangisinin Türkçe olduğunu anlar ve ters yazılmış satırları düzeltir. Emin olamadığı satırları sarıyla işaretler; tek dokunuşla yer değiştirebilirsin.
3. Set adını yaz → **İçe aktar**.

## Günlük çalışma (kutu sistemi)

Her kelimeden iki kart çıkar: **EN → TR** ve **TR → EN**. İkisi ayrı takip edilir ve aynı gün gelmez.

**Yeni kartlar** (günde varsayılan 20 kart, Ayarlar'dan değişir):
- **1. tur – Tanışma:** kartı çevir, oku.
- **2. tur – Kontrol:** bildiklerin **1 Hafta**, bilemediklerin **1 Gün** kutusuna önerilir.
- **3. tur – Pekiştirme**, ardından bilemediklerin ezberlenene kadar tekrar gelir.
- **Kutulara ayır:** özet ekranında önerilen kutuyu dokunarak değiştirebilirsin → **Kaydet**.

**Tekrarlar:** vakti gelen kartlar.

| Kutu | Ne zaman gelir | Bildin | Bilemedin |
|---|---|---|---|
| 1 Gün | ertesi gün | → 1 Hafta | → 1 Gün |
| 1 Hafta | 7 gün sonra | → 1 Ay | → 1 Gün |
| 1 Ay | 30 gün sonra | → Öğrenildi | → 1 Gün |
| Öğrenildi | 90 günde bir kontrol | kalır | → 1 Gün |

Bir gün çalışamazsan kartlar kaybolmaz; birikmiş olarak sırayla gelir. Gece 04:00'e kadar yapılan çalışma önceki güne sayılır.

## Serbest çalışma (kutuları etkilemez)

Bir setin sayfasından: **Kartlar** (çevir, sağa/sola kaydır), **Öğren** (önce şıklı, sonra yazarak), **Yaz**, **Test** (yazılı, şıklı, doğru/yanlış, eşleştirme), **Eşleştir** (süreye karşı oyun).
Yön seçimi (EN→TR / TR→EN / Karışık) ve "Sadece yıldızlılar" seçeneği vardır. 🔊 düğmesi İngilizce telaffuzu okur (telefonun kendi sesiyle, internetsiz).

## Yedekleme

Veriler yalnızca telefonda durduğu için ara sıra **Ayarlar → Veriler → Yedeği dışa aktar** yap ve dosyayı Drive'a ya da kendine WhatsApp'tan gönder.
Telefon değiştirirsen yeni telefonda **Yedekten geri yükle** ile her şey geri gelir.

---

## Geliştirici notları

- React 19 + TypeScript + Vite, veritabanı Dexie (IndexedDB), Android paketi Capacitor 9.
- `npm test` birim testleri, `npm run build` web derlemesi, `npm run e2e` telefon ekranında uçtan uca test.
- APK'yı GitHub Actions derler (`.github/workflows/android.yml`): `main`'e her gönderimde yeni Release oluşur.
- APK sabit bir anahtarla imzalanır (`android/app/kelimekutusu.keystore`); böylece güncellemeler üstüne kurulur. Bu anahtar yalnızca bu kişisel uygulama içindir; repo herkese açılırsa yenilenmelidir.
- Ürün tanımı: `docs/SPEC.md`.
