# AGS Çalışma

MEB-AGS'ye hazırlık için kısa oturumlu (10–15 dk) soru çözme uygulaması. Android'de ana ekrana eklenir ve internetsiz çalışır.

- **Aralıklı tekrar:** yanlış ve "emin değildim" denen sorular ertesi gün, doğrular 3, 7, 14, 30 ve 60 gün sonra tekrar gelir.
- **Ağırlıklı soru seçimi:** yeni sorular P1 puan ağırlıklarına (EB %25, Sözel %20, Sayısal %20, Tarih %15, Coğrafya %10, Mevzuat %10) ve zayıf testlere göre seçilir.
- **Denemeler:** 20 soruluk mini deneme (28 dk) ve 80 soruluk tam deneme (110 dk), 4 yanlış 1 doğruyu götürür. Yarım kalan deneme saklanır; tam deneme, her testte yeterli soru olunca açılır.
- **Kanal sırası:** 1. turda haftada 3 farklı konu vardır ve her ders ana kanalının video sırasıyla ilerler. 3. turun sonunda en çok çıkan 18 konu 10 soruluk ek tekrarla bir kez daha gelir.
- **Uyarlanır takvim:** hızlı gidince sonraki konular öne gelir, geride kalınca kalan konular turun kalan haftalarına sıkışır. Her Pazartesi yenilenir.
- **Çıkmış sorular:** Daha fazla menüsünde AGS, KPSS, EKYS, TYT, ALES ve DGS'den 3.747 soruluk dizin (`cikmis.js`). Depoda yalnızca ÖSYM PDF adresi, sayfa, soru numarası ve resmî cevap harfi vardır; soru ÖSYM'nin kendi PDF'inde açılır, cevap uygulamada işaretlenir. Konuya, derse veya sınava göre açılır; konusu belirsiz sorular (konuNo 0) yalnız derse ve sınava göre çıkar. İnternet ister.
- **Soru kaynağı:** cevaptan sonra sorunun çıkmış mı (sınav, yıl, soru no) özgün mü olduğu yazar.
- **Senkron:** sorular, günün planı ve konu kaynakları Google Sheets'ten gelir; cevaplar oraya yazılır (`apps-script/Code.gs`).

Veriler telefonda (IndexedDB) tutulur. Bu depoda kişisel veri veya soru metni yoktur.

Kurulum: [KURULUM.md](KURULUM.md)
