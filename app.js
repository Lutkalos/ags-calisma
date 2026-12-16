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
const SURUM = "1.1.0";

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
  denemeler: [], disKayitlar: [], cevapGecmisi: [],
  ayarlar: { url: "", token: "", oturumSoru: 12, gunlukOturum: 3, hedef2028: "" },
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
  const c = D.cevapGecmisi.filter((x) => x.konuNo === no);
  return { n: c.length, d: c.filter((x) => x.dogruMu).length };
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
function haftaBul(tarih = bugun()) {
  const t = takvim();
  if (!t.length) return null;
  if (tarih < t[0].baslangic) return t[0];
  return t.find((h) => h.baslangic <= tarih && tarih <= h.bitis) || null;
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
  // Yeni soruların yaklaşık yarısı bu haftanın takvim konularından gelir
  const hafta = konuNo ? null : haftaBul();
  const haftaKonulari = hafta ? hafta.konuNolar : [];
  while (!sadeceTekrar && secilen.length < n && deneme++ < n * 10) {
    if (haftaKonulari.length && Math.random() < 0.5) {
      const k = haftaKonulari[Math.floor(Math.random() * haftaKonulari.length)];
      const q = yeniSoru(null, kullanilan, k);
      if (q) { ekle(q); continue; }
    }
    ekle(yeniSoru(konuNo ? null : agirlikliTest(), kullanilan, konuNo));
  }
  while (!sadeceTekrar && secilen.length < n) { const q = ekPratik(kullanilan, konuNo); if (!q) break; ekle(q); }
  return karistir(secilen);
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
  D.cevapGecmisi.push({ test: q.test, konuNo: q.konuNo, dogruMu, tarih: b });
  if (D.cevapGecmisi.length > 20000) D.cevapGecmisi.splice(0, 5000);
  D.kuyruk.push(olay);
  return dogruMu;
}
function emineGuncelle(q) {
  // "Emin değildim" sonradan işaretlenirse: kartı yarına çek
  const k = D.kartlar[q.id]; if (!k) return;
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
    const r2 = await fetch(`${url}?islem=cek&token=${encodeURIComponent(token)}&since=${encodeURIComponent(D.sonCekilen)}`);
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
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("aktif", b.dataset.sekme === sekme));
  if (OTURUM) return oturumEkrani();
  ({ bugun: bugunEkrani, takvim: takvimEkrani, konular: konularEkrani, kayit: kayitEkrani, istatistik: istatistikEkrani, ayarlar: ayarlarEkrani })[sekme]();
  window.scrollTo(0, 0);
}

function bugunEkrani() {
  const g = gunKaydi(), hedef = D.ayarlar.gunlukOturum, tekrar = tekrarBekleyen().length;
  const toplam = Object.keys(SORULAR).length, gorulmemis = Object.values(SORULAR).filter((q) => !D.kartlar[q.id]).length;
  const hs = new Date().getDay(), haftaSonu = hs === 0 || hs === 6;
  const gun27 = gunFarki(bugun(), DENEME_2027);
  const h28 = D.ayarlar.hedef2028;
  $("#ekran").innerHTML = `
    <div class="kart">
      <div class="satir">
        <div><div class="kucuk">2027 AGS (deneme)</div><div class="buyuk">${gun27 >= 0 ? gun27 + " gün" : "geçti"}</div></div>
        <div style="text-align:right"><div class="kucuk">2028 AGS (hedef)</div><div class="buyuk">${h28 ? gunFarki(bugun(), h28) + " gün" : "—"}</div></div>
      </div>
      ${h28 ? "" : `<div class="kucuk">2028 tarihi açıklanınca Ayarlar'dan girebilirsin.</div>`}
    </div>
    <div class="kart">
      <div class="satir"><h2>Bugünkü hedef</h2><div>🔥 ${seri()} gün seri</div></div>
      <div class="kucuk">${Math.min(g.oturum, hedef)} / ${hedef} oturum · ${g.soru} soru · ${g.soru ? Math.round(100 * g.dogru / g.soru) : 0}% doğru</div>
      <div class="ilerleme" style="margin-top:8px"><div style="width:${Math.min(100, 100 * g.oturum / hedef)}%"></div></div>
      <button class="btn" id="hizli" ${toplam ? "" : "disabled"}>Hızlı oturum (${D.ayarlar.oturumSoru} soru)</button>
      ${tekrar ? `<button class="btn ikincil" id="tekrar">Sadece tekrarlar (${tekrar} bekliyor)</button>` : `<div class="kucuk" style="margin-top:8px">Bugün tekrar bekleyen soru yok.</div>`}
      ${haftaSonu ? `<button class="btn ikincil" id="mini">Hafta sonu mini deneme (20 soru)</button>` : ""}
    </div>
    ${haftaKarti()}
    ${D.plan ? `<div class="kart"><h2>Günün planı</h2><div class="kucuk">${esc(D.plan.tarih)}</div><div class="aciklama">${esc(D.plan.metin)}</div></div>` : ""}
    <div class="kart">
      <div class="kucuk">Soru havuzu: ${toplam} soru, ${gorulmemis} tanesi henüz görülmedi.</div>
      ${toplam ? "" : `<div class="kucuk">Sorular senkronla gelir. Önce Ayarlar'dan senkron adresini gir.</div>`}
      <details><summary class="kucuk">Diğer çalışma modları</summary>
        <button class="btn ikincil" id="mini2">Mini deneme (20 soru, 28 dk)</button>
        <button class="btn ikincil" id="tam">Tam deneme (80 soru, 110 dk)</button>
      </details>
      <button class="btn ikincil" id="senk">Şimdi senkronla</button>
    </div>`;
  $("#haftaGit")?.addEventListener("click", () => { sekme = "takvim"; goster(); });
  $("#hizli")?.addEventListener("click", () => oturumBaslat(oturumOlustur(D.ayarlar.oturumSoru), "oturum"));
  $("#tekrar")?.addEventListener("click", () => oturumBaslat(oturumOlustur(D.ayarlar.oturumSoru, { sadeceTekrar: true }), "tekrar"));
  $("#mini")?.addEventListener("click", () => oturumBaslat(denemeOlustur("mini"), "mini"));
  $("#mini2").addEventListener("click", () => oturumBaslat(denemeOlustur("mini"), "mini"));
  $("#tam").addEventListener("click", () => oturumBaslat(denemeOlustur("tam"), "tam"));
  $("#senk").addEventListener("click", () => senkron(false));
}

function oturumBaslat(sorular, mod) {
  if (!sorular.length) { alert("Bu mod için uygun soru yok. Senkronla yeni sorular gelebilir."); return; }
  const dk = mod === "tam" ? 110 : mod === "mini" ? 28 : 0;
  OTURUM = { sorular, i: 0, mod, cevaplar: [], baslangic: Date.now(), bitis: dk ? Date.now() + dk * 60000 : 0, soruBas: Date.now(), secim: {} };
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
      <span class="etiket">${esc(t ? t.kisa : q.test)}</span><span class="etiket">${esc(q.altKonu)}</span>
      ${D.kartlar[q.id] && !cevap ? `<span class="etiket">Tekrar</span>` : ""}
      <div class="soru">${esc(q.soru)}</div>
      <div id="secenekler">${q.secenekler.map((s, k) => {
        const h = "ABCDE"[k];
        let c = "";
        if (cevap) { if (h === q.dogru) c = "dogru"; else if (h === cevap.secilen) c = "yanlis"; }
        return `<button class="secenek ${c}" data-h="${h}" ${cevap ? "disabled" : ""}><b>${h})</b> ${esc(s)}</button>`;
      }).join("")}</div>
      ${cevap ? `
        <div class="aciklama"><b>${cevap.dogruMu ? "Doğru ✓" : "Yanlış ✗ Doğru cevap: " + q.dogru}</b>\n${esc(q.aciklama)}</div>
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
      if (!cevap.emin) emineGuncelle(q); else { const k = D.kartlar[q.id]; k.sonraki = gunEkle(bugun(), ARALIK[k.kutu]); }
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
    goster();
  }));
  $("#geri").addEventListener("click", () => { o.i--; goster(); });
  $("#ileri").addEventListener("click", () => { if (o.i + 1 < o.sorular.length) { o.i++; goster(); } });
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
  const o = OTURUM, sure = Math.round((Date.now() - o.baslangic) / 1000);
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
  OTURUM = null;
  $("#ekran").innerHTML = `
    <div class="kart"><h2>Deneme sonucu</h2>
      <div class="buyuk">${net.toFixed(2)} net</div>
      <div class="kucuk">${d} doğru · ${y} yanlış · ${b} boş · ${Math.round(sure / 60)} dk</div>
      <table style="margin-top:8px"><tr><th>Test</th><th>D</th><th>Y</th><th>B</th><th>Net</th></tr>
      ${TESTLER.filter((t) => testSonuc[t.ad]).map((t) => { const r = testSonuc[t.ad];
        return `<tr><td>${t.kisa}</td><td>${r.d}</td><td>${r.y}</td><td>${r.b}</td><td>${(r.d - r.y / 4).toFixed(2)}</td></tr>`; }).join("")}
      </table>
      <div class="kucuk" style="margin-top:8px">Yanlış ve boş bıraktığın sorular yarın tekrar listende olacak.</div>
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
      <div class="kucuk">Yanlışların ve emin olmadıkların yarın tekrar gelecek. 🔥 ${seri()} gün seri</div>
      ${yeniRozetler()}
      <button class="btn" id="tamam">Tamam</button></div>`;
  $("#tamam").addEventListener("click", () => { sekme = "bugun"; goster(); });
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

function haftaKarti() {
  const h = haftaBul();
  if (!h) return "";
  return `<div class="kart"><div class="satir"><h2>Hafta ${h.hafta} · ${esc(h.evre)}</h2><span class="kucuk">${h.bitis.slice(8)}.${h.bitis.slice(5, 7)}'e kadar</span></div>
    ${h.konuNolar.length ? h.konuNolar.map((no) => `<div class="kucuk">${durumIsareti(no)} ${esc(konuAd(no))} <span class="etiket">${esc(konuTest(no))}</span></div>`).join("") : `<div class="kucuk">${esc(h.not || "Bu hafta yeni konu yok.")}</div>`}
    <button class="btn ikincil" id="haftaGit">Haftalık takvimi aç</button></div>`;
}
function durumIsareti(no) { return ["○", "◔", "◑", "●"][D.konuDurum[no] || 0]; }

function takvimEkrani() {
  const t = takvim(), h = haftaBul(), b = bugun();
  const kalanGun = h ? gunFarki(b, h.bitis) + 1 : 0;
  const haftaSatiri = (x) => {
    const bitti = x.konuNolar.filter((no) => (D.konuDurum[no] || 0) >= 1).length;
    const simdi = h && x.hafta === h.hafta, gecmis = x.bitis < b;
    return `<details ${simdi ? "open" : ""} style="${simdi ? "background:#fef9c3;border-radius:8px;padding:0 6px" : ""}">
      <summary><b>H${x.hafta}</b> <span class="kucuk">${x.baslangic.slice(8)}.${x.baslangic.slice(5, 7)}–${x.bitis.slice(8)}.${x.bitis.slice(5, 7)}.${x.bitis.slice(2, 4)} · ${esc(x.evre)}${x.konuNolar.length ? ` · ${bitti}/${x.konuNolar.length}` : ""}${gecmis && x.konuNolar.length && bitti < x.konuNolar.length ? " ⚠" : ""}</span></summary>
      ${x.konuNolar.map((no) => `<div class="kucuk">${durumIsareti(no)} ${esc(konuAd(no))} · ${esc(konuTest(no))}</div>`).join("")}
      ${x.not ? `<div class="kucuk" style="margin:4px 0">📌 ${esc(x.not)}</div>` : ""}
    </details>`;
  };
  const gelecek = h ? t.filter((x) => x.hafta > h.hafta).slice(0, 3) : [];
  $("#ekran").innerHTML = `
    ${h ? `<div class="kart">
      <div class="satir"><h2>${b < h.baslangic ? "Sıradaki" : "Bu hafta"}: Hafta ${h.hafta}</h2><span class="kucuk">${b < h.baslangic ? `${h.baslangic.slice(8)}.${h.baslangic.slice(5, 7)}'de başlıyor` : `${kalanGun} gün kaldı`}</span></div>
      <div class="kucuk">${esc(h.evre)} · ${h.baslangic} – ${h.bitis}</div>
      ${h.not ? `<div class="aciklama">📌 ${esc(h.not)}</div>` : ""}
      ${h.konuNolar.map((no) => { const s = konuIstatistik(no), kay = (D.kaynaklar[no] || [])[0];
        return `<div style="border-top:1px solid var(--kenar);padding:8px 0;margin-top:8px">
          <div><b>${esc(konuAd(no))}</b> <span class="etiket">${esc(konuTest(no))}</span></div>
          <div class="kucuk">${s.n ? `${Math.round(100 * s.d / s.n)}% doğru (${s.n} soru)` : "Henüz soru çözülmedi"}</div>
          <select data-konu="${no}" style="margin-top:6px">${KONU_DURUM.map((ad, i) => `<option value="${i}" ${(D.konuDurum[no] || 0) === i ? "selected" : ""}>${ad}</option>`).join("")}</select>
          <div class="satir" style="margin-top:6px">
            ${kay ? `<a class="btn ikincil" style="text-align:center;text-decoration:none;margin:0" href="${esc(kay.url)}" target="_blank" rel="noopener">▶ Konu anlatımı</a>` : ""}
            ${Object.values(SORULAR).some((q) => q.konuNo === no)
              ? `<button class="btn ikincil" style="margin:0" data-calis="${no}">Soru çöz</button>`
              : `<button class="btn ikincil" style="margin:0" disabled>Sorular sabah gelecek</button>`}
          </div></div>`; }).join("")}
    </div>` : `<div class="kart"><div class="kucuk">Takvim bitti.</div></div>`}
    ${D.plan ? `<div class="kart"><h2>Günün planı</h2><div class="kucuk">${esc(D.plan.tarih)}</div><div class="aciklama">${esc(D.plan.metin)}</div>
      ${(D.planlar || []).length > 1 ? `<details><summary class="kucuk">Önceki günlerin planları</summary>${D.planlar.slice(0, -1).reverse().map((p) => `<div class="kucuk" style="margin-top:6px"><b>${esc(p.tarih)}</b><br>${esc(p.metin)}</div>`).join("")}</details>` : ""}
    </div>` : ""}
    ${gelecek.length ? `<div class="kart"><h2>Gelecek haftalar</h2>${gelecek.map(haftaSatiri).join("")}</div>` : ""}
    <div class="kart"><h2>Tüm takvim</h2>
      <div class="kucuk">○ öğrenilmedi · ◔ çalıştım · ◑ pekişti · ● ustalaştım · ⚠ geride kalan hafta</div>
      ${t.map(haftaSatiri).join("")}
    </div>`;
  document.querySelectorAll("select[data-konu]").forEach((s) => s.addEventListener("change", async () => {
    const no = +s.dataset.konu; D.konuDurum[no] = +s.value;
    D.kuyruk.push({ tip: "konu", id: uuid(), zaman: new Date().toISOString(), konuNo: no, durum: KONU_DURUM[+s.value] });
    await kaydet(); goster(); senkron();
  }));
  document.querySelectorAll("[data-calis]").forEach((b) => b.addEventListener("click", () => {
    const sorular = oturumOlustur(D.ayarlar.oturumSoru, { konuNo: +b.dataset.calis });
    oturumBaslat(sorular, "konu");
  }));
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
        </details>`; }).join("")}
    </div>`).join("");
  document.querySelectorAll("select[data-konu]").forEach((s) => s.addEventListener("change", async () => {
    const no = +s.dataset.konu; D.konuDurum[no] = +s.value;
    D.kuyruk.push({ tip: "konu", id: uuid(), zaman: new Date().toISOString(), konuNo: no, durum: KONU_DURUM[+s.value] });
    await kaydet();
  }));
  document.querySelectorAll("[data-calis]").forEach((b) => b.addEventListener("click", () =>
    oturumBaslat(oturumOlustur(D.ayarlar.oturumSoru, { konuNo: +b.dataset.calis }), "konu")));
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
      <table><tr><th>Test</th><th>Çözülen</th><th>Doğru</th><th>Net/10</th></tr>
      ${TESTLER.map((t) => { const c = D.cevapGecmisi.filter((x) => x.test === t.ad); const d = c.filter((x) => x.dogruMu).length;
        const y = c.length - d; return `<tr><td>${t.kisa}</td><td>${c.length}</td><td>${c.length ? Math.round(100 * d / c.length) + "%" : "—"}</td><td>${c.length ? ((d - y / 4) / c.length * 10).toFixed(1) : "—"}</td></tr>`; }).join("")}
      </table><div class="kucuk" style="margin-top:6px">Net/10: 10 soruda ortalama net (4 yanlış 1 doğruyu götürür). Boşlar yanlış sayılmıştır.</div></div>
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
      <label>Günlük oturum hedefi</label><input id="aOturum" type="number" min="1" max="10" value="${a.gunlukOturum}">
      <label>2028 AGS tarihi (açıklanınca)</label><input id="aHedef" type="date" value="${esc(a.hedef2028)}">
    </div>
    <button class="btn" id="aKaydet">Kaydet ve senkronla</button>
    <button class="btn ikincil" id="aYedek">Verilerimi indir (yedek)</button>
    <div class="kucuk" style="margin-top:10px">Sürüm ${SURUM}</div>`;
  $("#aKaydet").addEventListener("click", async () => {
    a.url = $("#aUrl").value.trim(); a.token = $("#aToken").value.trim();
    a.oturumSoru = Math.max(5, +$("#aSoru").value || 12); a.gunlukOturum = Math.max(1, +$("#aOturum").value || 3);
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
  if (OTURUM && !confirm("Oturumdan çıkılsın mı? Cevapladıkların kaydedildi.")) return;
  if (OTURUM && !denemeMi()) { const o = OTURUM; OTURUM = null; if (o.cevaplar.filter(Boolean).length >= 5) gunKaydi().oturum++; kaydet(); }
  else OTURUM = null;
  clearInterval(sayacId);
  sekme = b.dataset.sekme; goster();
}));

(async function baslat() {
  await db.ac();
  D = Object.assign(VARSAYILAN(), (await db.al("durum")) || {});
  D.ayarlar = Object.assign(VARSAYILAN().ayarlar, D.ayarlar);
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
