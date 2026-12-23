# Kurulum (bir kez, yaklaşık 10 dakika)

## 1. Senkron servisini kur (bilgisayardan daha kolay)
1. Takip çizelgeni aç: Google Sheets'teki KPSS çizelgesi.
2. Menüden **Uzantılar > Apps Script**'e tıkla.
3. Açılan editördeki kodun hepsini sil, `apps-script/Code.gs` dosyasının içeriğini yapıştır, **Kaydet**'e (disket simgesi) bas.
4. Sağ üstte **Dağıt > Yeni dağıtım**'a tıkla. Dişli simgesinden türü **Web uygulaması** seç.
   - Şu kullanıcı olarak yürüt: **Ben**
   - Erişimi olanlar: **Herkes**
5. **Dağıt**'a bas. Google izin isterse hesabını seç, "Google bu uygulamayı doğrulamadı" uyarısında **Gelişmiş > (güvenli olmayan) projeye git > İzin ver** de. Kod yalnızca bu çizelgeyi okuyup yazar.
6. Çıkan **Web uygulaması URL'sini** kopyala (`https://script.google.com/macros/s/.../exec`).

## 2. Uygulamayı telefona kur
1. Android telefonunda **Chrome** ile uygulama adresini aç.
2. **Ayarlar** sekmesine geç:
   - "Google Apps Script adresi" kutusuna 1. adımdaki URL'yi yapıştır.
   - "Anahtar" kutusuna çizelgedeki **Ayarlar** sayfasının **B1** hücresindeki değeri yaz.
   - **Kaydet ve senkronla**'ya bas. Üstte "Senkron tamam" ve gelen yeni soru sayısı yazmalı.
3. Chrome menüsünden (⋮) **Ana ekrana ekle** veya **Uygulamayı yükle**'yi seç. Artık ikonla açılır ve internetsiz çalışır.

## Günlük kullanım
- Uygulamayı aç, **Başla**'ya bas, bugünün 15 sorusunu çöz. Bu kadar. Tekrarlar ve haftanın konusu soruların içine kendiliğinden karışır.
- Bitirince "Bugün tamam" yazar. İstersen 15 soru daha çözebilirsin.
- Takvim, konular, kitaptan çözdüklerin, istatistik, denemeler, çıkmış sorular ve ayarlar **Daha fazla** menüsünde.
- **Çıkmış sorular**'da soru ÖSYM'nin PDF'inde açılır; uygulamaya dönüp cevabını işaretle. Bu bölüm internet ister, yanlışların tekrarı da aynı sayfadadır.
- Cevaplar internet yokken telefonda bekler, internet gelince otomatik gönderilir.

## Hatırlatma e-postası (bir kez)
Apps Script editöründe üstteki fonksiyon listesinden **hatirlatmaKur**'u seç ve **Çalıştır**'a bas, Gmail izni istenirse ver.
Sonrasında 10:00–22:00 arasında, o günün 15 sorusu bitmediyse e-posta gelir: plana uygunsan 2 saatte bir, 1–3 gün gerideysen saatte bir, 4 gün ve üzeri gerideysen yarım saatte bir. Sorular bitince o gün başka e-posta gelmez.
