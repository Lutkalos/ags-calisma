"use strict";
/* AGS Çalışma: çevrimdışı çalışan, Google Sheets ile senkronlanan soru çözme uygulaması.
   Veri telefonda (IndexedDB) tutulur; internet olunca sonuçlar Sheets'e gönderilir,
   yeni sorular ve günün planı Sheets'ten çekilir. */

// ---------- Sabitler ----------
const TESTLER = [
  { ad: "Sözel Yetenek", kisa: "Sözel", agirlik: 0.20, tam: 15, mini: 4 },
  { ad: "Sayısal Yetenek", kisa: "Sayısal", agirlik: 0.20, tam: 15, mini: 4 },
  { ad: "Tarih", kisa: "Tarih", agirlik: 0.15, tam: 6, mini: 2 },
  { ad: "Türkiye Coğrafyası", kisa: "Coğrafya", agirlik: 0.10, tam: 6, mini: 2 },
  { ad: "Eğitim Bilimleri ve TMES", kisa: "Eğitim Bil.", agirlik: 0.25, tam: 30, mini: 6 },
  { ad: "Mevzuat", kisa: "Mevzuat", agirlik: 0.10, tam: 8, mini: 2 },
];
const ARALIK = [1, 3, 7, 14, 30, 60]; // kutu -> gün
const KONU_DURUM = ["Öğrenilmedi", "Video/okuma ile çalıştım", "Soruyla pekişti", "Ustalaştım"];
const DENEME_2027 = "2027-05-08";
const SURUM = "1.6.0";

// ---------- Depolama (IndexedDB) ----------
const db = {
  _db: null,
  ac() {
    return new Promise((ok, hata) => {
      const r = indexedDB.open("ags", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => { this._db = r.result; ok(); };
      r.onerror = () => hata(r.error);
    });
  },
  al(k) {
    return new Promise((ok, hata) => {
      const r = this._db.transaction("kv").objectStore("kv").get(k);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => hata(r.error);
    });
  },
  yaz(k, v) {
    return new Promise((ok, hata) => {
      const t = this._db.transaction("kv", "readwrite");
      t.objectStore("kv").put(v, k);
      t.oncomplete = () => ok();
      t.onerror = () => hata(t.error);
    });
  },
};

let SORULAR = {};
let D = null; // durum
const VARSAYILAN = () => ({
  kartlar: {}, kuyruk: [], gunluk: {}, konuDurum: {}, kaynaklar: {}, plan: null, planlar: [], takvim: [],
  denemeler: [], disKayitlar: [], cevapGecmisi: [], konuTarih: {}, yarimDeneme: null,
  ayarlar: { url: "", token: "", oturumSoru: 15, gunlukSoru: 15, hedef2028: "" },
  sonSenkron: null, sonCekilen: "",
});

async function kaydet() { await db.yaz("durum", D); }
async function sorulariKaydet() { await db.yaz("sorular", SORULAR); }

// ---------- Yardımcılar ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bugun = () => tarihStr(new Date());
function tarihStr(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function gunEkle(s, n) { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return tarihStr(d); }
function gunFarki(a, b) { return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5); }
function uuid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); }
function karistir(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function testBul(ad) { return TESTLER.find((t) => t.ad === ad); }
function gunKaydi(g = bugun()) { return (D.gunluk[g] ||= { oturum: 0, soru: 0, dogru: 0 }); }

// Son 60 cevaba göre test başarı oranı (yoksa 0,5)
function testBasari(testAd) {
  const c = D.cevapGecmisi.filter((x) => x.test === testAd).slice(-60);
  if (!c.length) return 0.5;
  return c.filter((x) => x.dogruMu).length / c.length;
}
function konuIstatistik(no) {
  // n: cevaplanan (boşlar hariç), b: boş bırakılan
  const c = D.cevapGecmisi.filter((x) => x.konuNo === no), b = c.filter((x) => x.bos).length;
  return { n: c.length - b, d: c.filter((x) => x.dogruMu).length, b };
}
function seri() {
  let n = 0, g = bugun();
  if (!(D.gunluk[g]?.soru > 0)) g = gunEkle(g, -1);
  while (D.gunluk[g]?.soru > 0) { n++; g = gunEkle(g, -1); }
  return n;
}
function tekrarBekleyen() {
  const b = bugun();
  return Object.entries(D.kartlar).filter(([id, k]) => SORULAR[id] && k.sonraki <= b).map(([id]) => id);
}

// ---------- Konu takvimi ----------
function takvim() { return D.takvim && D.takvim.length ? D.takvim : TAKVIM_VARSAYILAN; }
// Takvim uyarlanır: 'Konu Takvimi' temel plandır (konu sırası ve turların son tarihi).
// Her haftanın listesi, o hafta başlayana kadar biten konulara göre hesaplanır; hafta içinde değişmez.
//  - Önde: sonraki konular öne gelir, tur erken biter.
//  - Geride: kalan konular turun kalan haftalarına bölünür (önce tampon hafta da kullanılır), haftalık konu sayısı artar.
const TUR_OLCUT = { 1: { soru: 10, basari: 0.5 }, 2: { soru: 20, basari: 0.6 }, 3: { soru: 30, basari: 0.7 } };
// 3. turda iki kez geçen (en çok çıkan) konunun ikinci geçişi için bu kadar soru daha gerekir
const EK_TEKRAR_SORU = 10;
const ekSayisi = (h, no) => h.ekler?.[no] || 0;
const EK_KONU_SINIRI = 3; // sıkışınca haftaya en çok bu kadar konu eklenir
const turNo = (h) => +(/^(\d)\. tur/.exec(h.evre) || [])[1] || 0;

// Konu başına kanıt: uygulama cevapları + dış kayıtlar. `once` verilirse yalnız o tarihten öncekiler sayılır.
function konuKanitlari(once) {
  const k = {};
  const ekle = (no, tarih, d, n) => {
    if (!no || (once && tarih >= once)) return;
    (k[no] ||= []).push({ tarih, d, n });
  };
  D.cevapGecmisi.forEach((c) => ekle(c.konuNo, c.tarih, c.dogruMu ? 1 : 0, 1));
  D.disKayitlar.forEach((x) => ekle(x.konuNo, x.tarih, x.d, x.d + x.y + x.b));
  return k;
}
function konuBitti(no, tur, kanit, once, ek = 0) {
  const durum = D.konuDurum[no] || 0, isaretTarihi = D.konuTarih[no] || "";
  if (durum > tur && (!once || isaretTarihi < once)) return true; // "Soruyla pekişti" 1. turu, "Ustalaştım" 2. turu bitirir
  // 1. tur videoyla başlar: takvimden önce çözülen ısınma soruları konuyu bitirmez (yoksa kanal ortadan başlar)
  const baslangic = tur === 1 ? takvim()[0]?.baslangic || "" : "";
  const o = TUR_OLCUT[tur], c = (kanit[no] || []).filter((x) => x.tarih >= baslangic);
  if (c.reduce((a, x) => a + x.n, 0) < o.soru + ek * EK_TEKRAR_SORU) return false;
  // Başarı, en yeni kayıtlardan en az 10 soruya bakılarak ölçülür
  let n = 0, d = 0;
  for (const x of [...c].sort((x, y) => y.tarih.localeCompare(x.tarih))) { n += x.n; d += x.d; if (n >= 10) break; }
  return d / n >= o.basari;
}
// Aynı turda ikinci kez geçen konuları haftasında işaretler: { ekler: { konuNo: 1 } }
function ekleriIsaretle(plan) {
  const sayac = {};
  return plan.map((h) => {
    const ekler = {};
    h.konuNolar.forEach((no) => {
      const a = `${turNo(h)}-${no}`, n = sayac[a] || 0;
      if (n) ekler[no] = n;
      sayac[a] = n + 1;
    });
    return Object.keys(ekler).length ? { ...h, ekler } : h;
  });
}
function takvimHesapla(tarih = bugun()) {
  const plan = ekleriIsaretle(takvim());
  if (!plan.length) return null;
  const basladi = tarih >= plan[0].baslangic;
  const i0 = basladi ? plan.findIndex((h) => h.baslangic <= tarih && tarih <= h.bitis) : 0;
  if (i0 < 0) return { haftalar: plan, simdi: null, basladi, fark: 0 };
  const once = basladi ? plan[i0].baslangic : gunEkle(tarih, 1), kanit = konuKanitlari(once);
  const haftalar = plan.map((h, i) => (i < i0 ? h : { ...h, konuNolar: [], ekler: {} }));
  const gecilen = new Set(); // süresi dolan turlar: bitmeyen konuları sonraki turda sürer, gerilik hesabına girmez
  let p = i0, aktif = null, biten = 0;
  for (const tur of [1, 2, 3]) {
    const turHaftalari = plan.map((h, i) => i).filter((i) => turNo(plan[i]) === tur);
    if (!turHaftalari.length) continue;
    const konular = turHaftalari.flatMap((i) => plan[i].konuNolar.map((no) => ({ no, ek: ekSayisi(plan[i], no) })));
    const kalan = konular.filter((x) => !konuBitti(x.no, tur, kanit, once, x.ek));
    if (!kalan.length) { if (!aktif) biten += konular.length; continue; }
    const son = turHaftalari[turHaftalari.length - 1];
    const temel = Math.max(...turHaftalari.map((i) => plan[i].konuNolar.length));
    const araliktaki = (uygun) => plan.map((h, i) => i).filter((i) => i >= p && i <= son && uygun(plan[i]));
    let yer = araliktaki((h) => turNo(h) > 0);
    if (!yer.length || kalan.length > yer.length * temel) yer = araliktaki((h) => turNo(h) > 0 || h.evre === "Tampon");
    const sinir = temel + EK_KONU_SINIRI;
    if (tur === 3 && kalan.length > yer.length * sinir) { // son çare: sınavdan önceki son 4 hafta hariç deneme haftaları
      yer = plan.map((h, i) => i).filter((i) => i >= p && i < plan.length - 4 && (turNo(plan[i]) || !/AGS/.test(plan[i].evre)));
    }
    if (!yer.length) { gecilen.add(tur); continue; }
    if (!aktif) biten += konular.length - kalan.length;
    const kota = Math.min(sinir, Math.max(temel, Math.ceil(kalan.length / yer.length)));
    let bitis = null;
    // Sığmayan konu kaybolmaz: bir sonraki turun listesinde zaten vardır
    for (let k = 0, j = 0; k < kalan.length && j < yer.length; j++, k += kota) {
      const i = yer[j];
      // Aynı haftaya düşen iki geçiş tek satır olur, fazla soru şartı kalır
      const ekler = {}, dilim = kalan.slice(k, k + kota);
      dilim.forEach((x) => { ekler[x.no] = Math.max(ekler[x.no] || 0, x.ek); });
      haftalar[i] = { ...haftalar[i], evre: plan[turNo(plan[i]) === tur ? i : turHaftalari[0]].evre, konuNolar: [...new Set(dilim.map((x) => x.no))], ekler };
      p = i + 1; bitis = haftalar[i].bitis;
    }
    aktif ||= { tur, temel, kota, bitis };
  }
  for (let i = i0; i < haftalar.length; i++) {
    if (turNo(haftalar[i]) && !haftalar[i].konuNolar.length) haftalar[i] = { ...haftalar[i], evre: "Deneme + eksik kapatma" };
  }
  const beklenen = plan.slice(0, i0).filter((h) => !gecilen.has(turNo(h))).reduce((a, h) => a + h.konuNolar.length, 0);
  return { haftalar, simdi: haftalar[i0], basladi, fark: biten - beklenen, ...aktif };
}
function haftaBul(tarih = bugun()) { return takvimHesapla(tarih)?.simdi || null; }
// Bu haftanın bitmemiş konuları; hepsi bittiyse sıradaki haftanınkiler (öne geçmek için)
function calisilacakKonular(tk = takvimHesapla()) {
  if (!tk?.simdi) return { konular: [], onde: false };
  const kanit = konuKanitlari();
  const acik = (h) => h.konuNolar.filter((no) => !konuBitti(no, turNo(h) || 1, kanit, undefined, ekSayisi(h, no)));
  const bu = acik(tk.simdi);
  if (bu.length || !tk.simdi.konuNolar.length) return { konular: bu, onde: false };
  for (const h of tk.haftalar.slice(tk.haftalar.indexOf(tk.simdi) + 1)) { const k = acik(h); if (k.length) return { konular: k, onde: true }; }
  return { konular: [], onde: true };
}
const trTarih = (s) => `${s.slice(8)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
function takvimDurumu(tk) {
  if (!tk?.simdi) return "";
  if (!tk.basladi) return `Takvim ${trTarih(tk.simdi.baslangic)} tarihinde başlıyor. O güne kadar çözdüklerin ısınma sayılır, konular ilk videodan başlar.`;
  const son = tk.bitis ? ` ${tk.tur}. turun tahmini bitişi: ${trTarih(tk.bitis)}.` : "";
  if (tk.fark > 0) return `Planın ${tk.fark} konu önündesin, sonraki konular öne alındı.${son}`;
  if (tk.fark < 0) return `Planın ${-tk.fark} konu gerisindesin. ${tk.kota > tk.temel ? `Kalan konular sıkıştı: haftada ${tk.temel} yerine ${tk.kota} konu.` : "Kalan haftalar yetiyor, haftalık konu sayısı aynı kaldı."}${son}`;
  return `Plana uygun gidiyorsun.${son}`;
}
function konuAd(no) { const k = KONULAR.find((x) => x.no === no); return k ? k.alt : `Konu ${no}`; }
function konuTest(no) { const k = KONULAR.find((x) => x.no === no); return k ? (testBul(k.test)?.kisa || k.test) : ""; }

// ---------- Oturum oluşturma ----------
function agirlikliTest() {
  const w = TESTLER.map((t) => t.agirlik * (1.5 - testBasari(t.ad)));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return TESTLER[i].ad; }
  return TESTLER[0].ad;
}
function yeniSoru(testAd, kullanilan, konuNo) {
  const aday = Object.values(SORULAR).filter((q) =>
    !kullanilan.has(q.id) && !D.kartlar[q.id] && (konuNo ? q.konuNo === konuNo : q.test === testAd));
  return aday.length ? aday[Math.floor(Math.random() * aday.length)] : null;
}
function ekPratik(kullanilan, konuNo) {
  // Görülmüş ama vadesi gelmemiş, en düşük kutudaki sorular
  return Object.values(SORULAR)
    .filter((q) => !kullanilan.has(q.id) && (!konuNo || q.konuNo === konuNo))
    .sort((a, b) => (D.kartlar[a.id]?.kutu ?? 0) - (D.kartlar[b.id]?.kutu ?? 0) || Math.random() - 0.5)[0] || null;
}
function oturumOlustur(n, { sadeceTekrar = false, konuNo = null } = {}) {
  const secilen = [], kullanilan = new Set();
  const ekle = (q) => { if (q && !kullanilan.has(q.id)) { secilen.push(q); kullanilan.add(q.id); } };
  let tekrar = tekrarBekleyen().map((id) => SORULAR[id]);
  if (konuNo) tekrar = tekrar.filter((q) => q.konuNo === konuNo);
  tekrar.sort((a, b) => D.kartlar[a.id].sonraki.localeCompare(D.kartlar[b.id].sonraki));
  const tekrarKota = sadeceTekrar ? n : Math.ceil(n / 2);
  tekrar.slice(0, tekrarKota).forEach(ekle);
  let deneme = 0;
  // Yeni soruların yarısından biraz fazlası takvimde sırası gelen, bitmemiş konulardan gelir
  const haftaKonulari = konuNo ? [] : calisilacakKonular().konular;
  while (!sadeceTekrar && secilen.length < n && deneme++ < n * 10) {
    if (haftaKonulari.length && Math.random() < 0.6) {
      const k = haftaKonulari[Math.floor(Math.random() * haftaKonulari.length)];
      const q = yeniSoru(null, kullanilan, k);
      if (q) { ekle(q); continue; }
    }
    ekle(yeniSoru(konuNo ? null : agirlikliTest(), kullanilan, konuNo));
  }
  while (!sadeceTekrar && secilen.length < n) { const q = ekPratik(kullanilan, konuNo); if (!q) break; ekle(q); }
  return karistir(secilen);
}
// Tam denemenin gerçek sınavla aynı dağılımda olması için her testte yeterli soru gerekir
function tamDenemeEksigi() {
  return TESTLER.map((t) => ({ ad: t.kisa, eksik: t.tam - Object.values(SORULAR).filter((q) => q.test === t.ad).length })).filter((x) => x.eksik > 0);
}
function denemeOlustur(tur) {
  const secilen = [], kullanilan = new Set();
  for (const t of TESTLER) {
    const adet = tur === "tam" ? t.tam : t.mini;
    const havuz = karistir(Object.values(SORULAR).filter((q) => q.test === t.ad));
    // Önce görülmemiş sorular
    havuz.sort((a, b) => (D.kartlar[a.id] ? 1 : 0) - (D.kartlar[b.id] ? 1 : 0));
    havuz.slice(0, adet).forEach((q) => { secilen.push(q); kullanilan.add(q.id); });
  }
  return secilen;
}

// ---------- Çıkmış sorular ----------
// cikmis.js yalnız konum bilgisi tutar: kitapçık adresi, sayfa, soru numarası, resmî doğru şık ve konu.
// Soru metni telif nedeniyle uygulamada yoktur; soru ÖSYM'nin kendi PDF'inde açılır.
// Kartları D.kartlar'da "C-" önekiyle durur; SORULAR'da olmadıkları için internetsiz günlük oturuma karışmazlar.
const CIKMIS_SORULAR = {};
CIKMIS.forEach((s) => s.sorular.forEach(([no, sayfa, dogru, test, konuNo]) => {
  const id = `C-${s.id}-${no}`;
  CIKMIS_SORULAR[id] = { id, konuNo, test: TESTLER[test].ad, dogru, cikmis: { sinavId: s.id, ad: s.ad, yil: s.yil, url: s.url, no, sayfa } };
}));
const cikmisAd = (c) => `${c.yil} ${c.ad}`;
function kokenHtml(q) {
  return q.cikmis
    ? `<div class="koken cikmis">📌 <b>Çıkmış soru</b> · ${esc(cikmisAd(q.cikmis))}, ${q.cikmis.no}. soru${
        q.cikmis.yil < 2018 && ["Türkiye Coğrafyası", "Mevzuat"].includes(q.test) ? "<br>Eski tarihli soru: rakamlar ve kurallar sonradan değişmiş olabilir." : ""}</div>`
    : `<div class="koken">✏️ <b>Özgün soru</b> · Çıkmış soru değil, sınav tarzında yazıldı</div>`;
}
function cikmisBekleyen() {
  const b = bugun();
  return Object.values(CIKMIS_SORULAR).filter((q) => D.kartlar[q.id] && D.kartlar[q.id].sonraki <= b)
    .sort((x, y) => D.kartlar[x.id].sonraki.localeCompare(D.kartlar[y.id].sonraki));
}
// Aynı kitapçığın soruları arka arkaya gelir ki PDF bir kez açılsın
function cikmisOturum(suz, n) {
  const yeni = Object.values(CIKMIS_SORULAR).filter((q) => suz(q) && !D.kartlar[q.id]);
  const kitap = karistir([...new Set(yeni.map((q) => q.cikmis.sinavId))]);
  return kitap.flatMap((k) => yeni.filter((q) => q.cikmis.sinavId === k)).slice(0, n);
}

const cikmisKonu = (no) => Object.values(CIKMIS_SORULAR).filter((q) => q.konuNo === no);
// Bir konunun çıkmış sorularını açan düğme; hiç yoksa düğme yerine kısa bir not
function cikmisKonuDugme(no) {
  const l = cikmisKonu(no), c = l.filter((q) => D.kartlar[q.id]).length;
  if (!l.length) return `<div class="kucuk" style="margin-top:6px">Bu konuda çıkmış soru yok.</div>`;
  return `<button class="btn ikincil" data-cikmis-konu="${no}" ${c < l.length ? "" : "disabled"}>📌 Çıkmış sorular (${c} / ${l.length} çözüldü)</button>`;
}
function cikmisKonuBagla() {
  document.querySelectorAll("[data-cikmis-konu]").forEach((b) => b.addEventListener("click", () =>
    oturumBaslat(cikmisOturum((q) => q.konuNo === +b.dataset.cikmisKonu, D.ayarlar.oturumSoru), "cikmis")));
}

// ---------- Cevap işleme ----------
function cevapKaydet(q, secilen, emin, sureSn, mod) {
  const dogruMu = secilen === q.dogru;
  const b = bugun();
  const k = D.kartlar[q.id] || { kutu: 0, d: 0, y: 0 };
  if (dogruMu && emin) { k.kutu = Math.min((D.kartlar[q.id] ? k.kutu + 1 : 1), ARALIK.length - 1); k.sonraki = gunEkle(b, ARALIK[k.kutu]); }
  else if (dogruMu) { k.sonraki = gunEkle(b, 1); } // doğru ama emin değil: yarın tekrar
  else { k.kutu = 0; k.sonraki = gunEkle(b, 1); }
  dogruMu ? k.d++ : k.y++;
  k.son = b;
  D.kartlar[q.id] = k;
  const g = gunKaydi(b); g.soru++; if (dogruMu) g.dogru++;
  const olay = { tip: "cevap", id: uuid(), zaman: new Date().toISOString(), soruId: q.id, konuNo: q.konuNo, test: q.test,
    secilen: secilen || "", dogruMu, emin, sureSn, mod };
  D.cevapGecmisi.push({ test: q.test, konuNo: q.konuNo, dogruMu, tarih: b, ...(secilen ? {} : { bos: true }) });
  if (D.cevapGecmisi.length > 20000) D.cevapGecmisi.splice(0, 5000);
  D.kuyruk.push(olay);
  return dogruMu;
}
function emineGuncelle(q) {
  // "Emin değildim" sonradan işaretlenirse: kartı yarına çek, kutu ilerlemesini geri al
  const k = D.kartlar[q.id]; if (!k) return;
  k.kutu = Math.max(0, k.kutu - 1);
  k.sonraki = gunEkle(bugun(), 1);
  const son = [...D.kuyruk].reverse().find((o) => o.tip === "cevap" && o.soruId === q.id);
  if (son) son.emin = false;
}

// ---------- Senkron ----------
let senkronda = false;
async function senkron(sessiz = true) {
  const { url, token } = D.ayarlar;
  if (!url) { durumYaz("Senkron ayarlanmadı"); return; }
  if (!navigator.onLine) { durumYaz(`Çevrimdışı · ${D.kuyruk.length} bekliyor`); return; }
  if (senkronda) return; senkronda = true;
  durumYaz("Senkronlanıyor…");
  try {
    if (D.kuyruk.length) {
      const gonder = D.kuyruk.slice(0, 500);
      const r = await fetch(url, { method: "POST", body: JSON.stringify({ token, olaylar: gonder }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.hata || "Gönderilemedi");
      const gid = new Set(gonder.map((o) => o.id));
      D.kuyruk = D.kuyruk.filter((o) => !gid.has(o.id));
    }
    // İki gün geriden iste: eklenme saatinden daha geç görünen sorular kaçmasın (aynı soru gelirse üzerine yazılır)
    const since = D.sonCekilen ? gunEkle(D.sonCekilen.slice(0, 10), -2) + D.sonCekilen.slice(10) : "";
    const r2 = await fetch(`${url}?islem=cek&token=${encodeURIComponent(token)}&since=${encodeURIComponent(since)}`);
    const j2 = await r2.json();
    if (!j2.ok) throw new Error(j2.hata || "Çekilemedi");
    let yeni = 0;
    for (const q of j2.sorular || []) {
      if (q.aktif === false) { delete SORULAR[q.id]; continue; }
      if (!SORULAR[q.id]) yeni++;
      SORULAR[q.id] = q;
    }
    if (j2.plan) D.plan = j2.plan;
    if (Array.isArray(j2.planlar)) D.planlar = j2.planlar;
    if (Array.isArray(j2.takvim) && j2.takvim.length) D.takvim = j2.takvim;
    if (j2.kaynaklar) D.kaynaklar = j2.kaynaklar;
    D.sonCekilen = j2.zaman;
    D.sonSenkron = new Date().toISOString();
    await sorulariKaydet(); await kaydet();
    durumYaz(`Senkron tamam${yeni ? ` · ${yeni} yeni soru` : ""}`);
    if (!sessiz || yeni) goster();
  } catch (e) {
    durumYaz(`Senkron hatası · ${D.kuyruk.length} bekliyor`);
    if (!sessiz) alert("Senkron hatası: " + e.message);
  } finally { senkronda = false; }
}
function durumYaz(t) { $("#senkronDurum").textContent = t; }

// ---------- Ekranlar ----------
let sekme = "bugun";
let OTURUM = null; // {sorular, i, mod, dogru, yanlis, bos, cevaplar, baslangic, bitis, soruBas}

function goster() {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("aktif", b.dataset.sekme === (sekme === "bugun" ? "bugun" : "daha")));
  if (OTURUM) return oturumEkrani();
  ({ bugun: bugunEkrani, daha: dahaEkrani, cikmis: cikmisEkrani, takvim: takvimEkrani, konular: konularEkrani, kayit: kayitEkrani, istatistik: istatistikEkrani, ayarlar: ayarlarEkrani })[sekme]();
  window.scrollTo(0, 0);
}

function bugunEkrani() {
  const g = gunKaydi(), hedef = D.ayarlar.gunlukSoru, kalan = Math.max(0, hedef - g.soru);
  const toplam = Object.keys(SORULAR).length, yarim = D.yarimDeneme;
  const tk = takvimHesapla(), sirada = calisilacakKonular(tk).konular;
  $("#ekran").innerHTML = `
    ${yarim ? `<div class="kart"><h2>Yarım kalan ${yarim.mod === "tam" ? "tam" : "mini"} deneme</h2>
      <div class="kucuk">${Object.values(yarim.secim).filter(Boolean).length} / ${yarim.sorular.length} soru işaretlendi · ${yarim.bitis > Date.now() ? `${Math.ceil((yarim.bitis - Date.now()) / 60000)} dk kaldı` : "süre doldu"}</div>
      <button class="btn" id="yarimDevam">${yarim.bitis > Date.now() ? "Devam et" : "Sonucu gör"}</button>
      <button class="btn ikincil" id="yarimSil">Denemeyi sil</button></div>` : ""}
    <div class="kart ana">
      ${kalan ? `<div class="kucuk">Bugünün hedefi</div>
        <div class="buyuk">${g.soru ? `${kalan} soru kaldı` : `${hedef} soru`}</div>
        <div class="ilerleme" style="margin:10px 0"><div style="width:${Math.min(100, 100 * g.soru / hedef)}%"></div></div>
        <button class="btn dev" id="basla" ${toplam ? "" : "disabled"}>${g.soru ? "Devam et" : "Başla"}</button>
        <div class="kucuk" style="margin-top:8px">Yaklaşık ${kalan} dakika. Tekrarlar ve haftanın konusu içine karışık gelir.</div>`
      : `<div class="buyuk">✓ Bugün tamam</div>
        <div class="kucuk">${g.soru} soru · %${Math.round(100 * g.dogru / g.soru)} doğru · 🔥 ${seri()} gün seri</div>
        <button class="btn ikincil" id="basla">İstersen ${D.ayarlar.oturumSoru} soru daha</button>`}
      ${toplam ? "" : `<div class="kucuk" style="margin-top:8px">Sorular yükleniyor. İnternete bağlıyken birkaç saniye bekle.</div>`}
    </div>
    ${sirada.length ? `<div class="kucuk" style="padding:0 4px">Bu hafta: ${sirada.map((no) => esc(konuAd(no))).join(", ")}</div>` : ""}
    ${tk?.basladi ? `<div class="kucuk" style="padding:4px">${esc(takvimDurumu(tk))}</div>` : ""}`;
  $("#basla")?.addEventListener("click", () => oturumBaslat(oturumOlustur(kalan || D.ayarlar.oturumSoru), "oturum"));
  $("#yarimDevam")?.addEventListener("click", () => { OTURUM = D.yarimDeneme; if (OTURUM.bitis > Date.now()) goster(); else denemeBitir(); });
  $("#yarimSil")?.addEventListener("click", async () => {
    if (!confirm("Yarım kalan deneme silinsin mi? İşaretlediğin cevaplar kaydedilmez.")) return;
    D.yarimDeneme = null; await kaydet(); goster();
  });
}

// "Daha fazla": ana ekrandan kaldırılan her şey burada
function dahaEkrani() {
  const tekrar = tekrarBekleyen().length, eksik = tamDenemeEksigi();
  const gun27 = gunFarki(bugun(), DENEME_2027), h28 = D.ayarlar.hedef2028;
  const git = (id, ikon, ad, alt) => `<button class="secenek" data-git="${id}"><b>${ikon} ${ad}</b><div class="kucuk">${alt}</div></button>`;
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Sayfalar</h2>
      ${git("takvim", "🗓️", "Takvim", "Haftalık konu planı ve ilerleme")}
      ${git("konular", "📚", "Konular", "Konu listesi, video ve okuma bağlantıları")}
      ${git("cikmis", "📌", "Çıkmış sorular", "KPSS, AGS ve benzer sınavlardan gerçek sorular")}
      ${git("kayit", "✍️", "Kitaptan çözdüklerim", "Kitap veya başka denemeden çözdüklerini gir")}
      ${git("istatistik", "📊", "İstatistik", "Doğru oranları, seri ve rozetler")}
      ${git("ayarlar", "⚙️", "Ayarlar", "Senkron, günlük hedef, yedek")}
    </div>
    <div class="kart"><h2>Ek çalışma</h2>
      <button class="btn ikincil" id="tekrar" ${tekrar ? "" : "disabled"}>Sadece tekrarlar (${tekrar} bekliyor)</button>
      <button class="btn ikincil" id="mini">Mini deneme (20 soru, 28 dk)</button>
      <button class="btn ikincil" id="tam" ${eksik.length ? "disabled" : ""}>Tam deneme (80 soru, 110 dk)</button>
      ${eksik.length ? `<div class="kucuk" style="margin-top:6px">Tam deneme için eksik soru: ${eksik.map((x) => `${x.ad} ${x.eksik}`).join(", ")}. Yeni sorular geldikçe açılır.</div>` : ""}
      <button class="btn ikincil" id="senk">Şimdi senkronla</button>
    </div>
    <div class="kart"><div class="satir">
      <div><div class="kucuk">2027 AGS (deneme)</div><div class="buyuk">${gun27 >= 0 ? gun27 + " gün" : "geçti"}</div></div>
      <div style="text-align:right"><div class="kucuk">2028 AGS (hedef)</div><div class="buyuk">${h28 ? gunFarki(bugun(), h28) + " gün" : "—"}</div></div>
    </div></div>`;
  document.querySelectorAll("[data-git]").forEach((b) => b.addEventListener("click", () => { sekme = b.dataset.git; goster(); }));
  $("#tekrar").addEventListener("click", () => oturumBaslat(oturumOlustur(D.ayarlar.oturumSoru, { sadeceTekrar: true }), "tekrar"));
  $("#mini").addEventListener("click", () => oturumBaslat(denemeOlustur("mini"), "mini"));
  $("#tam").addEventListener("click", () => oturumBaslat(denemeOlustur("tam"), "tam"));
  $("#senk").addEventListener("click", () => senkron(false));
}

function cikmisEkrani() {
  const hepsi = Object.values(CIKMIS_SORULAR), bekleyen = cikmisBekleyen(), n = D.ayarlar.oturumSoru;
  const cozulen = (l) => l.filter((q) => D.kartlar[q.id]).length;
  const dugme = (tur, deger, ad, l) => { const c = cozulen(l);
    return `<button class="secenek" data-${tur}="${esc(deger)}" ${c < l.length ? "" : "disabled"}><b>${esc(ad)}</b><div class="kucuk">${c} / ${l.length} çözüldü</div></button>`; };
  const konuDugme = (no) => dugme("cikmis-konu", no, konuAd(no), hepsi.filter((q) => q.konuNo === no));
  const hafta = (haftaBul()?.konuNolar || []).filter((no) => hepsi.some((q) => q.konuNo === no));
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Çıkmış sorular</h2>
      <div class="kucuk">${hepsi.length} soru. Soru ÖSYM'nin PDF'inde açılır, cevabını burada işaretlersin. İnternet gerekir.</div>
      <button class="btn ikincil" id="cTekrar" ${bekleyen.length ? "" : "disabled"}>Tekrarlar (${bekleyen.length} bekliyor)</button>
    </div>
    <div class="kart"><h2>Konuya göre</h2>
      ${hafta.length ? `<div class="kucuk">Bu haftanın konuları</div>${hafta.map(konuDugme).join("")}` : ""}
      ${TESTLER.map((t) => {
        const konular = KONULAR.filter((k) => k.test === t.ad && hepsi.some((q) => q.konuNo === k.no));
        return `<details><summary><b>${esc(t.ad)}</b> <span class="kucuk">· ${konular.length} konu</span></summary>${konular.map((k) => konuDugme(k.no)).join("")}</details>`; }).join("")}
      <div class="kucuk" style="margin-top:6px">Konusu kesin belli olmayan sorular burada yok, Derse göre bölümünde çıkar.</div>
    </div>
    <div class="kart"><h2>Derse göre</h2>
      ${TESTLER.map((t) => [t, hepsi.filter((q) => q.test === t.ad)]).filter(([, l]) => l.length).map(([t, l]) => dugme("ders", t.ad, t.ad, l)).join("")}
    </div>
    <div class="kart"><h2>Sınava göre</h2>
      ${["AGS", "KPSS", "EKYS", "TYT", "ALES", "DGS"].map((tur) => {
        const l = CIKMIS.filter((s) => s.ad.startsWith(tur)); // cikmis.js yeniden eskiye sıralıdır
        return `<details><summary><b>${tur}</b> <span class="kucuk">· ${l.reduce((a, s) => a + s.sorular.length, 0)} soru</span></summary>
          ${l.map((s) => dugme("sinav", s.id, `${cikmisAd(s)}${s.tam ? "" : " (ÖSYM'nin açtığı kısım)"}`, hepsi.filter((q) => q.cikmis.sinavId === s.id))).join("")}</details>`; }).join("")}
    </div>`;
  $("#cTekrar").addEventListener("click", () => oturumBaslat(bekleyen.slice(0, n), "cikmis"));
  cikmisKonuBagla();
  document.querySelectorAll("[data-ders]").forEach((b) => b.addEventListener("click", () => oturumBaslat(cikmisOturum((q) => q.test === b.dataset.ders, n), "cikmis")));
  document.querySelectorAll("[data-sinav]").forEach((b) => b.addEventListener("click", () => oturumBaslat(cikmisOturum((q) => q.cikmis.sinavId === b.dataset.sinav, n), "cikmis")));
}

function oturumBaslat(sorular, mod) {
  if (!sorular.length) { alert("Bu mod için uygun soru yok. Senkronla yeni sorular gelebilir."); return; }
  const dk = mod === "tam" ? 110 : mod === "mini" ? 28 : 0;
  if (dk && D.yarimDeneme && !confirm("Yarım kalan bir denemen var. Silinip yenisi başlasın mı?")) return;
  OTURUM = { sorular, i: 0, mod, cevaplar: [], baslangic: Date.now(), bitis: dk ? Date.now() + dk * 60000 : 0, soruBas: Date.now(), secim: {} };
  if (dk) { D.yarimDeneme = OTURUM; kaydet(); } // uygulama kapanırsa kaldığı yerden sürer
  goster();
}
const denemeMi = () => OTURUM && (OTURUM.mod === "mini" || OTURUM.mod === "tam");

let sayacId = null;
function oturumEkrani() {
  const o = OTURUM, q = o.sorular[o.i];
  clearInterval(sayacId);
  if (denemeMi()) return denemeSoruEkrani();
  const cevap = o.cevaplar[o.i];
  const t = testBul(q.test);
  $("#ekran").innerHTML = `
    <div class="kart">
      <div class="satir kucuk"><span>Soru ${o.i + 1} / ${o.sorular.length}</span><button class="secenek" style="width:auto;margin:0;padding:4px 10px" id="cik">Bitir</button></div>
      <div class="ilerleme" style="margin:8px 0"><div style="width:${100 * o.i / o.sorular.length}%"></div></div>
      <span class="etiket">${esc(t ? t.kisa : q.test)}</span>${q.cikmis ? "" : `<span class="etiket">${esc(q.altKonu)}</span>`}
      ${D.kartlar[q.id] && !cevap ? `<span class="etiket">Tekrar</span>` : ""}
      ${q.cikmis ? `<div class="soru"><b>${esc(cikmisAd(q.cikmis))}</b>\nPDF'in ${q.cikmis.sayfa}. sayfası, <b>${q.cikmis.no}. soru</b></div>
        <a class="btn" style="text-align:center;text-decoration:none;margin-bottom:10px" href="${esc(q.cikmis.url)}#page=${q.cikmis.sayfa}" target="_blank" rel="noopener">Soruyu ÖSYM PDF'inde aç</a>` : `<div class="soru">${esc(q.soru)}</div>`}
      <div id="secenekler" class="${q.cikmis ? "harfler" : ""}">${(q.cikmis ? ["", "", "", "", ""] : q.secenekler).map((s, k) => {
        const h = "ABCDE"[k];
        let c = "";
        if (cevap) { if (h === q.dogru) c = "dogru"; else if (h === cevap.secilen) c = "yanlis"; }
        return `<button class="secenek ${c}" data-h="${h}" ${cevap ? "disabled" : ""}><b>${h}${q.cikmis ? "" : ")"}</b> ${esc(s)}</button>`;
      }).join("")}</div>
      ${cevap ? `
        <div class="aciklama"><b>${cevap.dogruMu ? "Doğru ✓" : "Yanlış ✗ Doğru cevap: " + q.dogru}</b>${q.cikmis ? "" : `\n${esc(q.aciklama)}`}</div>
        ${kokenHtml(q)}
        ${cevap.dogruMu ? `<label style="display:flex;gap:8px;align-items:center;color:#0f172a"><input type="checkbox" id="emin" style="width:auto" ${cevap.emin ? "" : "checked"}> Emin değildim (yarın tekrar sor)</label>` : ""}
        <details><summary class="kucuk">Hatalı soru bildir</summary>
          <textarea id="hataNot" rows="2" placeholder="Ne hatalı? (ör. cevap anahtarı yanlış)"></textarea>
          <button class="btn ikincil" id="hataGonder">Bildir</button>
        </details>
        <button class="btn" id="sonraki">${o.i + 1 < o.sorular.length ? "Sonraki" : "Oturumu bitir"}</button>` : `<button class="btn ikincil" id="bos">Bilmiyorum (boş geç)</button>`}
    </div>`;
  $("#cik").addEventListener("click", oturumBitir);
  if (!cevap) {
    const sec = async (h) => {
      const sure = Math.round((Date.now() - o.soruBas) / 1000);
      const dogruMu = cevapKaydet(q, h, true, sure, o.mod);
      o.cevaplar[o.i] = { secilen: h, dogruMu, emin: true };
      await kaydet(); goster();
    };
    document.querySelectorAll("#secenekler .secenek").forEach((b) => b.addEventListener("click", () => sec(b.dataset.h)));
    $("#bos").addEventListener("click", () => sec(null));
  } else {
    $("#emin")?.addEventListener("change", async (e) => {
      cevap.emin = !e.target.checked;
      if (!cevap.emin) emineGuncelle(q); else { const k = D.kartlar[q.id]; k.kutu = Math.min(k.kutu + 1, ARALIK.length - 1); k.sonraki = gunEkle(bugun(), ARALIK[k.kutu]); }
      await kaydet();
    });
    $("#hataGonder").addEventListener("click", async () => {
      D.kuyruk.push({ tip: "hata", id: uuid(), zaman: new Date().toISOString(), soruId: q.id, not: $("#hataNot").value });
      await kaydet(); $("#hataGonder").textContent = "Bildirildi ✓"; $("#hataGonder").disabled = true;
    });
    $("#sonraki").addEventListener("click", () => {
      if (o.i + 1 < o.sorular.length) { o.i++; o.soruBas = Date.now(); goster(); } else oturumBitir();
    });
  }
}

function denemeSoruEkrani() {
  const o = OTURUM, q = o.sorular[o.i], t = testBul(q.test);
  $("#ekran").innerHTML = `
    <div class="kart">
      <div class="satir kucuk"><span>Soru ${o.i + 1} / ${o.sorular.length}</span><b id="sayac"></b></div>
      <div class="ilerleme" style="margin:8px 0"><div style="width:${100 * o.i / o.sorular.length}%"></div></div>
      <span class="etiket">${esc(t ? t.kisa : q.test)}</span>
      <div class="soru">${esc(q.soru)}</div>
      ${q.secenekler.map((s, k) => { const h = "ABCDE"[k];
        return `<button class="secenek" data-h="${h}" style="${o.secim[o.i] === h ? "border-color:#1e3a8a;background:#eff6ff" : ""}"><b>${h})</b> ${esc(s)}</button>`; }).join("")}
      <div class="satir"><button class="btn ikincil" id="geri" ${o.i ? "" : "disabled"}>Önceki</button><button class="btn ikincil" id="ileri">${o.i + 1 < o.sorular.length ? "Sonraki" : "Son soru"}</button></div>
      <button class="btn" id="bitir">Denemeyi bitir</button>
    </div>`;
  document.querySelectorAll(".secenek").forEach((b) => b.addEventListener("click", () => {
    o.secim[o.i] = o.secim[o.i] === b.dataset.h ? undefined : b.dataset.h; // tekrar dokununca boş bırakılır
    kaydet(); goster();
  }));
  $("#geri").addEventListener("click", () => { o.i--; kaydet(); goster(); });
  $("#ileri").addEventListener("click", () => { if (o.i + 1 < o.sorular.length) { o.i++; kaydet(); goster(); } });
  $("#bitir").addEventListener("click", () => { if (confirm("Denemeyi bitirmek istiyor musun?")) denemeBitir(); });
  const tik = () => {
    const kalan = Math.max(0, o.bitis - Date.now());
    const el = $("#sayac"); if (el) el.textContent = `${Math.floor(kalan / 60000)}:${String(Math.floor(kalan / 1000) % 60).padStart(2, "0")}`;
    if (!kalan) { clearInterval(sayacId); denemeBitir(); }
  };
  tik(); sayacId = setInterval(tik, 1000);
}

async function denemeBitir() {
  clearInterval(sayacId);
  const o = OTURUM, sure = Math.round((Math.min(Date.now(), o.bitis) - o.baslangic) / 1000);
  OTURUM = null; D.yarimDeneme = null; // sonuç ve silme aynı kayıtta yazılır, deneme iki kez sayılmaz
  const testSonuc = {};
  let d = 0, y = 0, b = 0;
  o.sorular.forEach((q, i) => {
    const s = o.secim[i] || null;
    const r = (testSonuc[q.test] ||= { d: 0, y: 0, b: 0 });
    if (!s) { r.b++; b++; cevapKaydet(q, null, true, 0, o.mod); }
    else if (cevapKaydet(q, s, true, 0, o.mod)) { r.d++; d++; } else { r.y++; y++; }
  });
  const net = d - y / 4;
  const kayit = { tarih: bugun(), tur: o.mod, d, y, b, net, sureSn: sure, testler: testSonuc };
  D.denemeler.push(kayit);
  D.kuyruk.push({ tip: "deneme", id: uuid(), zaman: new Date().toISOString(), ...kayit, testler: JSON.stringify(testSonuc) });
  gunKaydi().oturum++;
  await kaydet();
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Deneme sonucu</h2>
      <div class="buyuk">${net.toFixed(2)} net</div>
      <div class="kucuk">${d} doğru · ${y} yanlış · ${b} boş · ${Math.round(sure / 60)} dk</div>
      <table style="margin-top:8px"><tr><th>Test</th><th>D</th><th>Y</th><th>B</th><th>Net</th></tr>
      ${TESTLER.filter((t) => testSonuc[t.ad]).map((t) => { const r = testSonuc[t.ad];
        return `<tr><td>${t.kisa}</td><td>${r.d}</td><td>${r.y}</td><td>${r.b}</td><td>${(r.d - r.y / 4).toFixed(2)}</td></tr>`; }).join("")}
      </table>
      <div class="kucuk" style="margin-top:8px">Yanlış ve boş bıraktığın sorular yarın tekrar listende olacak. Denemedeki soruların hepsi özgündür, çıkmış soru değildir.</div>
      <button class="btn" id="tamam">Tamam</button></div>`;
  $("#tamam").addEventListener("click", () => { sekme = "bugun"; goster(); });
  senkron();
}

async function oturumBitir() {
  const o = OTURUM; OTURUM = null;
  const cevaplanan = o.cevaplar.filter(Boolean);
  if (cevaplanan.length >= Math.min(5, o.sorular.length)) gunKaydi().oturum++;
  await kaydet();
  const d = cevaplanan.filter((c) => c.dogruMu).length;
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Oturum bitti</h2>
      <div class="buyuk">${d} / ${cevaplanan.length}</div>
      <div class="kucuk">${o.mod === "cikmis" ? "Yanlışların yarın Çıkmış sorular sayfasındaki Tekrarlar düğmesinde olacak." : "Yanlışların ve emin olmadıkların yarın tekrar gelecek."} 🔥 ${seri()} gün seri</div>
      ${yeniRozetler()}
      <button class="btn" id="tamam">Tamam</button></div>`;
  $("#tamam").addEventListener("click", () => { sekme = o.mod === "cikmis" ? "cikmis" : "bugun"; goster(); });
  senkron();
}

// ---------- Rozetler ----------
function rozetler() {
  const toplam = Object.values(D.gunluk).reduce((a, g) => a + g.soru, 0);
  const en = enUzunSeri();
  return [
    ["İlk adım", toplam >= 1], ["100 soru", toplam >= 100], ["500 soru", toplam >= 500], ["1000 soru", toplam >= 1000], ["5000 soru", toplam >= 5000],
    ["3 gün seri", en >= 3], ["7 gün seri", en >= 7], ["30 gün seri", en >= 30], ["100 gün seri", en >= 100],
    ["İlk mini deneme", D.denemeler.some((x) => x.tur === "mini")], ["İlk tam deneme", D.denemeler.some((x) => x.tur === "tam")],
    ["10 konu pekişti", Object.values(D.konuDurum).filter((v) => v >= 2).length >= 10],
  ];
}
function enUzunSeri() {
  const gunler = Object.keys(D.gunluk).filter((g) => D.gunluk[g].soru > 0).sort();
  let en = 0, n = 0, onceki = null;
  for (const g of gunler) { n = onceki && gunFarki(onceki, g) === 1 ? n + 1 : 1; en = Math.max(en, n); onceki = g; }
  return en;
}
function yeniRozetler() {
  const acik = rozetler().filter(([, a]) => a).map(([ad]) => ad);
  const eski = new Set(D.acikRozetler || []);
  const yeni = acik.filter((r) => !eski.has(r));
  D.acikRozetler = acik; kaydet();
  return yeni.length ? `<div style="margin-top:8px">${yeni.map((r) => `<span class="rozet">🏅 ${esc(r)}</span>`).join("")}</div>` : "";
}

function durumIsareti(no) { return ["○", "◔", "◑", "●"][Math.max(D.konuDurum[no] || 0, konuBitti(no, 1, konuKanitlari()) ? 2 : 0)]; }

function takvimEkrani() {
  const tk = takvimHesapla(), t = tk ? tk.haftalar : [], h = tk?.simdi, b = bugun(), kanit = konuKanitlari();
  const sirada = calisilacakKonular(tk);
  const kalanGun = h ? gunFarki(b, h.bitis) + 1 : 0;
  const haftaSatiri = (x) => {
    const bitti = x.konuNolar.filter((no) => konuBitti(no, turNo(x) || 1, kanit, undefined, ekSayisi(x, no))).length;
    const simdi = h && x.hafta === h.hafta;
    return `<details ${simdi ? "open" : ""} style="${simdi ? "background:#fef9c3;border-radius:8px;padding:0 6px" : ""}">
      <summary><b>H${x.hafta}</b> <span class="kucuk">${x.baslangic.slice(8)}.${x.baslangic.slice(5, 7)}–${x.bitis.slice(8)}.${x.bitis.slice(5, 7)}.${x.bitis.slice(2, 4)} · ${esc(x.evre)}${x.konuNolar.length ? ` · ${bitti}/${x.konuNolar.length}` : ""}</span></summary>
      ${x.konuNolar.map((no) => `<div class="kucuk">${durumIsareti(no)} ${esc(konuAd(no))} · ${esc(konuTest(no))}</div>`).join("")}
      ${x.not ? `<div class="kucuk" style="margin:4px 0">📌 ${esc(x.not)}</div>` : ""}
    </details>`;
  };
  const gelecek = h ? t.filter((x) => x.hafta > h.hafta).slice(0, 3) : [];
  $("#ekran").innerHTML = `
    ${h ? `<div class="kart">
      <div class="satir"><h2>${b < h.baslangic ? "Sıradaki" : "Bu hafta"}: Hafta ${h.hafta}</h2><span class="kucuk">${b < h.baslangic ? `${h.baslangic.slice(8)}.${h.baslangic.slice(5, 7)}'de başlıyor` : `${kalanGun} gün kaldı`}</span></div>
      <div class="kucuk">${esc(h.evre)} · ${h.baslangic} – ${h.bitis}</div>
      <div class="aciklama">${esc(takvimDurumu(tk))}</div>
      ${sirada.onde && sirada.konular.length ? `<div class="kucuk" style="margin-top:8px">✅ Bu haftanın konuları bitti. İstersen öne geç: ${esc(sirada.konular.map(konuAd).join(", "))}. Hızlı oturumda sorular artık bu konulardan gelir.</div>` : ""}
      ${h.not ? `<div class="aciklama">📌 ${esc(h.not)}</div>` : ""}
      ${h.konuNolar.map((no) => { const s = konuIstatistik(no), kay = (D.kaynaklar[no] || [])[0];
        return `<div style="border-top:1px solid var(--kenar);padding:8px 0;margin-top:8px">
          <div><b>${esc(konuAd(no))}</b> <span class="etiket">${esc(konuTest(no))}</span></div>
          <div class="kucuk">${s.n ? `${Math.round(100 * s.d / s.n)}% doğru (${s.n} soru${s.b ? `, ${s.b} boş` : ""})` : s.b ? `${s.b} boş` : "Henüz soru çözülmedi"}${konuBitti(no, turNo(h) || 1, kanit, undefined, ekSayisi(h, no)) ? " · ✅ bitti" : ""}</div>
          <select data-konu="${no}" style="margin-top:6px">${KONU_DURUM.map((ad, i) => `<option value="${i}" ${(D.konuDurum[no] || 0) === i ? "selected" : ""}>${ad}</option>`).join("")}</select>
          <div class="satir" style="margin-top:6px">
            ${kay ? `<a class="btn ikincil" style="text-align:center;text-decoration:none;margin:0" href="${esc(kay.url)}" target="_blank" rel="noopener">▶ Konu anlatımı</a>` : ""}
            ${Object.values(SORULAR).some((q) => q.konuNo === no)
              ? `<button class="btn ikincil" style="margin:0" data-calis="${no}">Soru çöz</button>`
              : `<button class="btn ikincil" style="margin:0" disabled>Sorular sabah gelecek</button>`}
          </div>
          ${cikmisKonuDugme(no)}</div>`; }).join("")}
    </div>` : `<div class="kart"><div class="kucuk">Takvim bitti.</div></div>`}
    ${D.plan ? `<div class="kart"><h2>Günün planı</h2><div class="kucuk">${esc(D.plan.tarih)}</div><div class="aciklama">${esc(D.plan.metin)}</div>
      ${(D.planlar || []).length > 1 ? `<details><summary class="kucuk">Önceki günlerin planları</summary>${D.planlar.slice(0, -1).reverse().map((p) => `<div class="kucuk" style="margin-top:6px"><b>${esc(p.tarih)}</b><br>${esc(p.metin)}</div>`).join("")}</details>` : ""}
    </div>` : ""}
    ${gelecek.length ? `<div class="kart"><h2>Gelecek haftalar</h2>${gelecek.map(haftaSatiri).join("")}</div>` : ""}
    <div class="kart"><h2>Tüm takvim</h2>
      <div class="kucuk">○ öğrenilmedi · ◔ çalıştım · ◑ pekişti · ● ustalaştım</div>
      <div class="kucuk">1. turda her ders kendi kanalının video sırasıyla ilerler. Bir konu en az 10 soru ve %50 başarıyla biter. Takvim her Pazartesi biten konulara göre yenilenir.</div>
      ${t.map(haftaSatiri).join("")}
    </div>`;
  document.querySelectorAll("select[data-konu]").forEach((s) => s.addEventListener("change", async () => {
    const no = +s.dataset.konu; D.konuDurum[no] = +s.value; D.konuTarih[no] = bugun();
    D.kuyruk.push({ tip: "konu", id: uuid(), zaman: new Date().toISOString(), konuNo: no, durum: KONU_DURUM[+s.value] });
    await kaydet(); goster(); senkron();
  }));
  document.querySelectorAll("[data-calis]").forEach((b) => b.addEventListener("click", () => {
    const sorular = oturumOlustur(D.ayarlar.oturumSoru, { konuNo: +b.dataset.calis });
    oturumBaslat(sorular, "konu");
  }));
  cikmisKonuBagla();
}

// ---------- Konular ----------
function konularEkrani() {
  $("#ekran").innerHTML = TESTLER.map((t) => `
    <div class="kart"><h2>${t.ad}</h2>
      ${KONULAR.filter((k) => k.test === t.ad).map((k) => {
        const s = konuIstatistik(k.no), soruSay = Object.values(SORULAR).filter((q) => q.konuNo === k.no).length;
        const kay = D.kaynaklar[k.no] || [];
        return `<details><summary>${esc(k.alt)} <span class="kucuk">· ${s.n ? Math.round(100 * s.d / s.n) + "% (" + s.n + ")" : "—"} · ${KONU_DURUM[D.konuDurum[k.no] || 0]}</span></summary>
          <div class="kucuk">${esc(k.ana)} · havuzda ${soruSay} soru</div>
          <select data-konu="${k.no}">${KONU_DURUM.map((ad, i) => `<option value="${i}" ${(D.konuDurum[k.no] || 0) === i ? "selected" : ""}>${ad}</option>`).join("")}</select>
          ${kay.length ? `<div style="margin-top:6px">${kay.map((x) => `<div>▶ <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.baslik)}</a></div>`).join("")}</div>` : `<div class="kucuk" style="margin-top:6px">Kaynak bağlantıları senkronla gelecek.</div>`}
          <button class="btn ikincil" data-calis="${k.no}" ${soruSay ? "" : "disabled"}>Bu konudan çalış</button>
          ${cikmisKonuDugme(k.no)}
        </details>`; }).join("")}
    </div>`).join("");
  document.querySelectorAll("select[data-konu]").forEach((s) => s.addEventListener("change", async () => {
    const no = +s.dataset.konu; D.konuDurum[no] = +s.value; D.konuTarih[no] = bugun();
    D.kuyruk.push({ tip: "konu", id: uuid(), zaman: new Date().toISOString(), konuNo: no, durum: KONU_DURUM[+s.value] });
    await kaydet();
  }));
  document.querySelectorAll("[data-calis]").forEach((b) => b.addEventListener("click", () =>
    oturumBaslat(oturumOlustur(D.ayarlar.oturumSoru, { konuNo: +b.dataset.calis }), "konu")));
  cikmisKonuBagla();
}

// ---------- Dış kaynak kaydı ----------
function kayitEkrani() {
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Kitap / deneme sonucu ekle</h2>
      <div class="kucuk">Soru bankasından veya başka bir denemeden çözdüğün seti buraya gir.</div>
      <label>Konu</label>
      <select id="kKonu"><option value="0">Karma (deneme)</option>
        ${TESTLER.map((t) => `<optgroup label="${t.ad}">${KONULAR.filter((k) => k.test === t.ad).map((k) => `<option value="${k.no}">${esc(k.alt)}</option>`).join("")}</optgroup>`).join("")}
      </select>
      <label>Kaynak</label><input id="kKaynak" placeholder="ör. Soru bankası, ÖSYM 2026 AGS">
      <div class="satir"><div><label>Doğru</label><input id="kD" type="number" min="0" inputmode="numeric"></div>
        <div><label>Yanlış</label><input id="kY" type="number" min="0" inputmode="numeric"></div>
        <div><label>Boş</label><input id="kB" type="number" min="0" inputmode="numeric"></div></div>
      <button class="btn" id="kEkle">Kaydet</button>
    </div>
    <div class="kart"><h2>Son kayıtlar</h2>
      ${D.disKayitlar.length ? `<table><tr><th>Tarih</th><th>Konu</th><th>D/Y/B</th></tr>${D.disKayitlar.slice(-15).reverse().map((x) =>
        `<tr><td>${x.tarih.slice(5)}</td><td>${esc(x.konu)}</td><td>${x.d}/${x.y}/${x.b}</td></tr>`).join("")}</table>` : `<div class="kucuk">Henüz kayıt yok.</div>`}
    </div>`;
  $("#kEkle").addEventListener("click", async () => {
    const no = +$("#kKonu").value, k = KONULAR.find((x) => x.no === no);
    const kayit = { tarih: bugun(), konuNo: no, konu: k ? k.alt : "Karma", test: k ? k.test : "Karma", kaynak: $("#kKaynak").value,
      d: +$("#kD").value || 0, y: +$("#kY").value || 0, b: +$("#kB").value || 0 };
    if (!kayit.d && !kayit.y && !kayit.b) return alert("Doğru, yanlış veya boş sayısı gir.");
    D.disKayitlar.push(kayit);
    D.kuyruk.push({ tip: "dis", id: uuid(), zaman: new Date().toISOString(), ...kayit });
    const g = gunKaydi(); g.soru += kayit.d + kayit.y + kayit.b; g.dogru += kayit.d;
    await kaydet(); goster(); senkron();
  });
}

// ---------- İstatistik ----------
function istatistikEkrani() {
  const son7 = [...Array(7)].map((_, i) => gunEkle(bugun(), i - 6));
  const maks = Math.max(1, ...son7.map((g) => D.gunluk[g]?.soru || 0));
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Testlere göre</h2>
      <table><tr><th>Test</th><th>Çözülen</th><th>Boş</th><th>Doğru</th><th>Net/10</th></tr>
      ${TESTLER.map((t) => { const c = D.cevapGecmisi.filter((x) => x.test === t.ad), d = c.filter((x) => x.dogruMu).length;
        const bos = c.filter((x) => x.bos).length, y = c.length - d - bos, n = d + y;
        return `<tr><td>${t.kisa}</td><td>${c.length}</td><td>${bos}</td><td>${n ? Math.round(100 * d / n) + "%" : "—"}</td><td>${c.length ? ((d - y / 4) / c.length * 10).toFixed(1) : "—"}</td></tr>`; }).join("")}
      </table><div class="kucuk" style="margin-top:6px">Net/10: 10 soruda ortalama net (4 yanlış 1 doğruyu götürür). Boşlar neti düşürmez; doğru yüzdesi yalnız cevapladıklarındandır.</div></div>
    <div class="kart"><h2>Son 7 gün</h2>
      ${son7.map((g) => { const n = D.gunluk[g]?.soru || 0; return `<div class="satir kucuk"><span style="width:44px">${g.slice(5)}</span><div class="ilerleme" style="flex:1"><div style="width:${100 * n / maks}%"></div></div><span style="width:32px;text-align:right">${n}</span></div>`; }).join("")}
    </div>
    <div class="kart"><h2>Denemeler</h2>
      ${D.denemeler.length ? `<table><tr><th>Tarih</th><th>Tür</th><th>Net</th></tr>${D.denemeler.slice(-10).reverse().map((x) =>
        `<tr><td>${x.tarih}</td><td>${x.tur === "tam" ? "Tam" : "Mini"}</td><td>${x.net.toFixed(2)}</td></tr>`).join("")}</table>` : `<div class="kucuk">Henüz deneme yok.</div>`}
    </div>
    <div class="kart"><h2>Rozetler</h2>${rozetler().map(([ad, a]) => `<span class="rozet ${a ? "" : "kilitli"}">${a ? "🏅" : "🔒"} ${esc(ad)}</span>`).join("")}
      <div class="kucuk" style="margin-top:6px">En uzun seri: ${enUzunSeri()} gün</div></div>`;
}

// ---------- Ayarlar ----------
function ayarlarEkrani() {
  const a = D.ayarlar;
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Senkron</h2>
      <label>Google Apps Script adresi</label><input id="aUrl" value="${esc(a.url)}" placeholder="https://script.google.com/macros/s/.../exec">
      <label>Anahtar</label><input id="aToken" value="${esc(a.token)}">
      <div class="kucuk" style="margin-top:6px">Son senkron: ${D.sonSenkron ? new Date(D.sonSenkron).toLocaleString("tr-TR") : "hiç"} · Gönderilmeyi bekleyen: ${D.kuyruk.length}</div>
    </div>
    <div class="kart"><h2>Çalışma</h2>
      <label>Oturum başına soru</label><input id="aSoru" type="number" min="5" max="40" value="${a.oturumSoru}">
      <label>Günlük soru hedefi</label><input id="aGunluk" type="number" min="5" max="100" value="${a.gunlukSoru}">
      <label>2028 AGS tarihi (açıklanınca)</label><input id="aHedef" type="date" value="${esc(a.hedef2028)}">
    </div>
    <button class="btn" id="aKaydet">Kaydet ve senkronla</button>
    <button class="btn ikincil" id="aYedek">Verilerimi indir (yedek)</button>
    <div class="kucuk" style="margin-top:10px">Sürüm ${SURUM}</div>`;
  $("#aKaydet").addEventListener("click", async () => {
    a.url = $("#aUrl").value.trim(); a.token = $("#aToken").value.trim();
    a.oturumSoru = Math.max(5, +$("#aSoru").value || 15); a.gunlukSoru = Math.max(5, +$("#aGunluk").value || 15);
    a.hedef2028 = $("#aHedef").value;
    await kaydet(); senkron(false);
  });
  $("#aYedek").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ durum: D, sorular: SORULAR })], { type: "application/json" });
    const l = document.createElement("a"); l.href = URL.createObjectURL(blob); l.download = `ags-yedek-${bugun()}.json`; l.click();
  });
}

// ---------- Başlat ----------
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
  if (OTURUM && !confirm(denemeMi() ? "Denemeden çıkılsın mı? Bugün ekranından devam edebilirsin, süre işlemeye devam eder." : "Oturumdan çıkılsın mı? Cevapladıkların kaydedildi.")) return;
  if (OTURUM && !denemeMi()) { const o = OTURUM; OTURUM = null; if (o.cevaplar.filter(Boolean).length >= 5) gunKaydi().oturum++; kaydet(); }
  else OTURUM = null;
  clearInterval(sayacId);
  sekme = b.dataset.sekme; goster();
}));

(async function baslat() {
  await db.ac();
  D = Object.assign(VARSAYILAN(), (await db.al("durum")) || {});
  D.ayarlar = Object.assign(VARSAYILAN().ayarlar, D.ayarlar);
  if (!D.ayarlar.sade) { D.ayarlar.sade = true; D.ayarlar.oturumSoru = 15; D.ayarlar.gunlukSoru = 15; delete D.ayarlar.gunlukOturum; await kaydet(); } // 1.3.0: günlük hedef 15 soru
  SORULAR = (await db.al("sorular")) || {};
  // Kurulum bağlantısı: ...#url=...&token=... ile açılırsa ayarları doldur
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("url")) { D.ayarlar.url = h.get("url"); D.ayarlar.token = h.get("token") || ""; await kaydet(); history.replaceState(null, "", location.pathname); }
  if (navigator.storage?.persist) navigator.storage.persist();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
  goster();
  durumYaz(D.kuyruk.length ? `${D.kuyruk.length} bekliyor` : "Hazır");
  senkron();
  window.addEventListener("online", () => senkron());
})();
