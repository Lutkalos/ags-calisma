/**
 * AGS Çalışma: Google Sheets senkron servisi.
 * Bu kodu takip çizelgesinde Uzantılar > Apps Script'e yapıştırıp "Web uygulaması" olarak dağıtın.
 * Uygulama buradan soruları, günün planını ve konu kaynaklarını çeker; cevapları buraya yazar.
 */

var SAYFA = {
  HAVUZ: "Soru Havuzu",
  CEVAP: "Cevaplar",
  DIS: "Dış Kayıt",
  DENEME: "Denemeler",
  HATA: "Hata Bildirimleri",
  KONU: "Konu Durum Günlüğü",
  PLAN: "Günlük Plan",
  KAYNAK: "Konu Kaynakları",
  AYAR: "Ayarlar",
  TAKVIM: "Konu Takvimi",
};

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sayfa_(ad) {
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ad);
  if (!s) throw new Error("Sayfa bulunamadı: " + ad);
  return s;
}

function anahtarDogru_(t) {
  var beklenen = String(sayfa_(SAYFA.AYAR).getRange("B1").getValue()).trim();
  return beklenen && String(t || "").trim() === beklenen;
}

function iso_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "Europe/Istanbul", "yyyy-MM-dd'T'HH:mm:ss");
  return String(v || "");
}

function satirlar_(ad, istegeBagli) {
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ad);
  if (!s && istegeBagli) return [];
  if (!s) throw new Error("Sayfa bulunamadı: " + ad);
  var son = s.getLastRow();
  if (son < 2) return [];
  return s.getRange(2, 1, son - 1, s.getLastColumn()).getValues();
}

/** GET ?islem=cek&token=...&since=ISO → yeni/güncellenen sorular, son plan, konu kaynakları */
function doGet(e) {
  try {
    var p = e.parameter || {};
    if (!anahtarDogru_(p.token)) return json_({ ok: false, hata: "Anahtar hatalı" });
    var since = String(p.since || "");
    var sorular = [];
    satirlar_(SAYFA.HAVUZ).forEach(function (r) {
      // id | konuNo | test | anaKonu | altKonu | soru | A | B | C | D | E | dogru | aciklama | kaynak | eklenme | guncelleme | aktif
      if (!r[0]) return;
      var guncelleme = iso_(r[15]) || iso_(r[14]);
      if (since && guncelleme < since) return;
      var aktif = String(r[16]).toLowerCase() !== "hayır" && r[16] !== false;
      sorular.push({
        id: String(r[0]), konuNo: Number(r[1]), test: String(r[2]), anaKonu: String(r[3]), altKonu: String(r[4]),
        soru: String(r[5]), secenekler: [r[6], r[7], r[8], r[9], r[10]].map(String),
        dogru: String(r[11]).trim().toUpperCase(), aciklama: String(r[12]), kaynak: String(r[13]),
        aktif: aktif,
      });
    });
    var planlar = satirlar_(SAYFA.PLAN).filter(function (r) { return r[0] && r[1]; });
    var plan = planlar.length ? { tarih: iso_(planlar[planlar.length - 1][0]).slice(0, 10), metin: String(planlar[planlar.length - 1][1]) } : null;
    var sonPlanlar = planlar.slice(-14).map(function (r) { return { tarih: iso_(r[0]).slice(0, 10), metin: String(r[1]) }; });
    // Konu Takvimi: Hafta | Başlangıç | Bitiş | Evre | Konu No | Konular | Not
    var takvim = satirlar_(SAYFA.TAKVIM, true).filter(function (r) { return r[0] && r[1]; }).map(function (r) {
      return {
        hafta: Number(r[0]), baslangic: iso_(r[1]).slice(0, 10), bitis: iso_(r[2]).slice(0, 10), evre: String(r[3]),
        konuNolar: String(r[4]).split(",").map(function (x) { return Number(String(x).trim()); }).filter(function (n) { return n > 0; }),
        not: String(r[6] || ""),
      };
    });
    var kaynaklar = {};
    satirlar_(SAYFA.KAYNAK).forEach(function (r) {
      if (!r[0] || !r[2]) return;
      (kaynaklar[Number(r[0])] = kaynaklar[Number(r[0])] || []).push({ baslik: String(r[1]), url: String(r[2]) });
    });
    return json_({ ok: true, zaman: iso_(new Date()), sorular: sorular, plan: plan, planlar: sonPlanlar, takvim: takvim, kaynaklar: kaynaklar });
  } catch (err) {
    return json_({ ok: false, hata: String(err) });
  }
}

var GUNLUK_SORU = 15;

/**
 * Kaç çalışma günü geride: son 7 tamamlanmış günde beklenen soru ile çözülen sorunun farkı / günlük hedef.
 * Bugün, Pazar günleri ve takvim başlamadan önceki günler beklenene katılmaz. Önde olunca negatif döner.
 */
// Date veya ISO metin -> İstanbul günü; yalnız tarih olan metin olduğu gibi kalır
function gun_(v) {
  if (!(v instanceof Date) && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
  var d = v instanceof Date ? v : new Date(v);
  return isNaN(d) ? "" : Utilities.formatDate(d, "Europe/Istanbul", "yyyy-MM-dd");
}
// Verilen günlerde (gunler[g] = true) çözülen soru: uygulama cevapları + Dış Kayıt (D+Y+B)
function cozulenSoru_(gunler) {
  var n = 0;
  satirlar_(SAYFA.CEVAP).forEach(function (r) { if (gunler[gun_(r[0])]) n++; });
  satirlar_(SAYFA.DIS).forEach(function (r) {
    if (gunler[gun_(r[2])]) n += (Number(r[7]) || 0) + (Number(r[8]) || 0) + (Number(r[9]) || 0);
  });
  return n;
}

function gerideGun() {
  var GUN = 864e5, gun = gun_;
  var takvim = satirlar_(SAYFA.TAKVIM, true);
  var baslangic = takvim.length ? iso_(takvim[0][1]).slice(0, 10) : "";
  var bugun = new Date(gun(new Date()) + "T12:00:00Z").getTime();
  var gunler = {}, beklenen = 0;
  for (var i = 1; i <= 7; i++) {
    var d = new Date(bugun - i * GUN), g = d.toISOString().slice(0, 10);
    if (baslangic && g < baslangic) continue;
    gunler[g] = true;
    if (d.getUTCDay() !== 0) beklenen += GUNLUK_SORU;
  }
  var cozulen = cozulenSoru_(gunler);
  return Math.round((beklenen - cozulen) / GUNLUK_SORU * 10) / 10;
}

/** POST {token, olaylar:[...]} → olayları ilgili sayfalara ekler (aynı olay iki kez yazılmaz) */
function doPost(e) {
  var kilit = LockService.getScriptLock();
  try {
    kilit.waitLock(20000);
    var govde = JSON.parse(e.postData.contents);
    if (!anahtarDogru_(govde.token)) return json_({ ok: false, hata: "Anahtar hatalı" });
    var simdi = iso_(new Date());
    var gruplar = {};
    (govde.olaylar || []).forEach(function (o) {
      var ad, satir;
      if (o.tip === "cevap") { ad = SAYFA.CEVAP; satir = [o.zaman, o.id, o.soruId, o.konuNo, o.test, o.secilen, !o.secilen ? "boş" : o.dogruMu ? "doğru" : "yanlış", o.emin ? "evet" : "hayır", o.sureSn, o.mod]; }
      else if (o.tip === "dis") { ad = SAYFA.DIS; satir = [o.zaman, o.id, o.tarih, o.konuNo, o.konu, o.test, o.kaynak, o.d, o.y, o.b]; }
      else if (o.tip === "deneme") { ad = SAYFA.DENEME; satir = [o.zaman, o.id, o.tarih, o.tur, o.d, o.y, o.b, o.net, o.sureSn, o.testler]; }
      else if (o.tip === "hata") { ad = SAYFA.HATA; satir = [o.zaman, o.id, o.soruId, o.not, "yeni"]; }
      else if (o.tip === "konu") { ad = SAYFA.KONU; satir = [o.zaman, o.id, o.konuNo, o.durum]; }
      else return;
      (gruplar[ad] = gruplar[ad] || []).push(satir);
    });
    var eklenen = 0;
    Object.keys(gruplar).forEach(function (ad) {
      var s = sayfa_(ad);
      var mevcut = {};
      if (s.getLastRow() > 1) s.getRange(2, 2, s.getLastRow() - 1, 1).getValues().forEach(function (r) { mevcut[r[0]] = true; });
      var yeni = gruplar[ad].filter(function (r) { return !mevcut[r[1]]; });
      if (yeni.length) {
        s.getRange(s.getLastRow() + 1, 1, yeni.length, yeni[0].length).setValues(yeni);
        eklenen += yeni.length;
      }
    });
    return json_({ ok: true, eklenen: eklenen, zaman: simdi });
  } catch (err) {
    return json_({ ok: false, hata: String(err) });
  } finally {
    kilit.releaseLock();
  }
}

// ---------- Hatırlatma e-postası ----------
// hatirlatmaKur() bir kez elle çalıştırılır: 30 dakikada bir hatirlat() tetikleyicisi kurar.
// hatirlat() yalnız 10:00–22:00 (İstanbul) arasında ve bugünün GUNLUK_SORU sorusu bitmediyse e-posta atar.
// Sıklık geride kalmaya göre artar: plana uygunsa 2 saatte bir, 1–3 gün gerideyse saatte bir,
// 4 gün ve üzeri gerideyse yarım saatte bir. Bugünün soruları bitince o gün başka e-posta gelmez.
var UYGULAMA_ADRESI = "https://lutkalos.github.io/ags-calisma/";

function hatirlatmaKur() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "hatirlat") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("hatirlat").timeBased().everyMinutes(30).create();
}

function hatirlatmaSikligi_(geride) { // dakika
  return geride >= 4 ? 30 : geride >= 1 ? 60 : 120;
}

function hatirlat() {
  var simdi = new Date(), TZ = "Europe/Istanbul";
  var saat = Number(Utilities.formatDate(simdi, TZ, "H")), dakika = Number(Utilities.formatDate(simdi, TZ, "m"));
  if (saat < 10 || saat > 22 || (saat === 22 && dakika >= 30)) return;
  var bugunStr = Utilities.formatDate(simdi, TZ, "yyyy-MM-dd");
  var gunler = {}; gunler[bugunStr] = true;
  var cozulen = cozulenSoru_(gunler);
  if (cozulen >= GUNLUK_SORU) return;
  var geride = gerideGun();
  var siklik = hatirlatmaSikligi_(geride);
  var dakikaNo = (saat - 10) * 60 + (dakika < 30 ? 0 : 30); // tetikleyici yarım saatlik dilime düşer
  if (dakikaNo % siklik !== 0) return;
  var kalan = GUNLUK_SORU - cozulen;
  var konu = cozulen ? "AGS: bugün " + kalan + " soru kaldı" : "AGS: bugünün " + GUNLUK_SORU + " sorusu seni bekliyor";
  var govde = (cozulen ? "Bugün " + cozulen + " soru çözdün, " + kalan + " soru kaldı." : "Bugün henüz soru çözmedin.") +
    (geride >= 1 ? " Son günlerde planın yaklaşık " + Math.round(geride) + " gün gerisindesin, bu yüzden hatırlatmalar sıklaştı." : "") +
    "\n\nUygulamayı aç, Başla'ya bas: " + UYGULAMA_ADRESI +
    "\n\nBugünün soruları bitince bu e-postalar o gün için durur.";
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), konu, govde);
}
