// 72 alt konu (ÖSYM 2026 MEB-AGS konu dağılımına göre)
const KONULAR = [
{
"no": 1,
"test": "Sözel Yetenek",
"ana": "Sözcükte Anlam",
"alt": "Gerçek, mecaz, yan ve terim anlam"
},
{
"no": 2,
"test": "Sözel Yetenek",
"ana": "Sözcükte Anlam",
"alt": "Deyimler, atasözleri ve ikilemeler"
},
{
"no": 3,
"test": "Sözel Yetenek",
"ana": "Sözcükte Anlam",
"alt": "Sözcükler arası anlam ilişkileri"
},
{
"no": 4,
"test": "Sözel Yetenek",
"ana": "Cümlede Anlam",
"alt": "Cümle yorumlama ve anlam ilişkileri (neden-sonuç, amaç, koşul)"
},
{
"no": 5,
"test": "Sözel Yetenek",
"ana": "Cümlede Anlam",
"alt": "Öznel-nesnel yargı, örtülü anlam, kesinlik"
},
{
"no": 6,
"test": "Sözel Yetenek",
"ana": "Anlatımın Oluşması",
"alt": "Anlatım biçimleri ve düşünceyi geliştirme yolları"
},
{
"no": 7,
"test": "Sözel Yetenek",
"ana": "Anlatımın Oluşması",
"alt": "Anlatım bozuklukları"
},
{
"no": 8,
"test": "Sözel Yetenek",
"ana": "Paragrafta Anlam",
"alt": "Ana düşünce, yardımcı düşünce, konu ve başlık"
},
{
"no": 9,
"test": "Sözel Yetenek",
"ana": "Paragrafta Anlam",
"alt": "Paragraf yapısı (ekleme, çıkarma, sıralama, bölme)"
},
{
"no": 10,
"test": "Sözel Yetenek",
"ana": "Paragrafta Anlam",
"alt": "Paragrafta çıkarım ve yorum"
},
{
"no": 11,
"test": "Sözel Yetenek",
"ana": "Sözel Mantık",
"alt": "Sıralama ve yerleştirme"
},
{
"no": 12,
"test": "Sözel Yetenek",
"ana": "Sözel Mantık",
"alt": "Gruplama, eşleştirme ve tablo okuma"
},
{
"no": 13,
"test": "Sayısal Yetenek",
"ana": "Temel Matematik",
"alt": "Sayılar, bölünebilme, EBOB-EKOK"
},
{
"no": 14,
"test": "Sayısal Yetenek",
"ana": "Temel Matematik",
"alt": "Rasyonel ve ondalık sayılar, üslü ve köklü ifadeler"
},
{
"no": 15,
"test": "Sayısal Yetenek",
"ana": "Temel Matematik",
"alt": "Oran-orantı ve denklem kurma"
},
{
"no": 16,
"test": "Sayısal Yetenek",
"ana": "Temel Matematik",
"alt": "Sayı, kesir ve yaş problemleri"
},
{
"no": 17,
"test": "Sayısal Yetenek",
"ana": "Temel Matematik",
"alt": "Yüzde, kâr-zarar, karışım ve hız problemleri"
},
{
"no": 18,
"test": "Sayısal Yetenek",
"ana": "Temel Matematik",
"alt": "Kümeler, permütasyon ve olasılık temelleri"
},
{
"no": 19,
"test": "Sayısal Yetenek",
"ana": "Grafik ve Tablo Yorumlama",
"alt": "Sütun, çizgi ve daire grafikleri, tablolar"
},
{
"no": 20,
"test": "Sayısal Yetenek",
"ana": "Mantıksal Muhakeme Problemleri",
"alt": "Örüntüler ve şekil-sayı ilişkileri"
},
{
"no": 21,
"test": "Sayısal Yetenek",
"ana": "Mantıksal Muhakeme Problemleri",
"alt": "Sayısal mantık (koşullu dağıtım ve sıralama)"
},
{
"no": 22,
"test": "Tarih",
"ana": "Osmanlı Öncesi Türk Devletleri Tarihi",
"alt": "İlk Türk devletleri ve kültür-medeniyet"
},
{
"no": 23,
"test": "Tarih",
"ana": "Osmanlı Öncesi Türk Devletleri Tarihi",
"alt": "İlk Müslüman Türk devletleri ve Anadolu Selçuklu"
},
{
"no": 24,
"test": "Tarih",
"ana": "Osmanlı Tarihi",
"alt": "Kuruluş ve yükselme dönemi siyasi tarih"
},
{
"no": 25,
"test": "Tarih",
"ana": "Osmanlı Tarihi",
"alt": "Osmanlı kültür ve medeniyeti (yönetim, ordu, toprak, eğitim)"
},
{
"no": 26,
"test": "Tarih",
"ana": "Osmanlı Tarihi",
"alt": "Duraklama, gerileme, dağılma ve ıslahatlar"
},
{
"no": 27,
"test": "Tarih",
"ana": "Atatürk İlkeleri ve İnkılap Tarihi",
"alt": "Millî Mücadele: hazırlık dönemi ve cepheler"
},
{
"no": 28,
"test": "Tarih",
"ana": "Atatürk İlkeleri ve İnkılap Tarihi",
"alt": "Cumhuriyet dönemi inkılapları"
},
{
"no": 29,
"test": "Tarih",
"ana": "Atatürk İlkeleri ve İnkılap Tarihi",
"alt": "Atatürk ilkeleri"
},
{
"no": 30,
"test": "Tarih",
"ana": "Atatürk İlkeleri ve İnkılap Tarihi",
"alt": "Atatürk dönemi dış politika"
},
{
"no": 31,
"test": "Tarih",
"ana": "Çağdaş Türk ve Dünya Tarihi",
"alt": "1938 sonrası Türkiye ve dünya, Soğuk Savaş"
},
{
"no": 32,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Fiziki Coğrafyası",
"alt": "Coğrafi konum"
},
{
"no": 33,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Fiziki Coğrafyası",
"alt": "Yer şekilleri"
},
{
"no": 34,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Fiziki Coğrafyası",
"alt": "İklim ve bitki örtüsü"
},
{
"no": 35,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Fiziki Coğrafyası",
"alt": "Su, toprak ve doğal afetler"
},
{
"no": 36,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Beşerî ve Ekonomik Coğrafyası",
"alt": "Nüfus ve yerleşme"
},
{
"no": 37,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Beşerî ve Ekonomik Coğrafyası",
"alt": "Tarım ve hayvancılık"
},
{
"no": 38,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Beşerî ve Ekonomik Coğrafyası",
"alt": "Madenler, enerji ve sanayi"
},
{
"no": 39,
"test": "Türkiye Coğrafyası",
"ana": "Türkiye Beşerî ve Ekonomik Coğrafyası",
"alt": "Ulaşım, ticaret ve turizm"
},
{
"no": 40,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimin Temelleri",
"alt": "Eğitimin temel kavramları"
},
{
"no": 41,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimin Temelleri",
"alt": "Tarihî ve felsefi temeller (felsefe akımları)"
},
{
"no": 42,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimin Temelleri",
"alt": "Toplumsal, ekonomik ve politik temeller"
},
{
"no": 43,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Türk Millî Eğitim Sisteminin Genel Yapısı",
"alt": "Amaçlar, ilkeler ve eğitim kademeleri"
},
{
"no": 44,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Türkiye Yüzyılı Maarif Modeli",
"alt": "Temel yaklaşım, beceri çerçevesi, erdem-değer-eylem"
},
{
"no": 45,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Öğretim Yöntem ve Teknikleri",
"alt": "Öğretim ilkeleri, strateji ve modeller"
},
{
"no": 46,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Öğretim Yöntem ve Teknikleri",
"alt": "Öğretim yöntem ve teknikleri"
},
{
"no": 47,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Sınıf Yönetimi",
"alt": "Sınıf yönetimi modelleri, disiplin ve iletişim"
},
{
"no": 48,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Program Okuryazarlığı",
"alt": "Program öğeleri ve program yaklaşımları"
},
{
"no": 49,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimde Ölçme ve Değerlendirme",
"alt": "Temel kavramlar ve ölçek türleri"
},
{
"no": 50,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimde Ölçme ve Değerlendirme",
"alt": "Geçerlik ve güvenirlik"
},
{
"no": 51,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimde Ölçme ve Değerlendirme",
"alt": "Ölçme araçları (yazılı, test, performans, alternatif)"
},
{
"no": 52,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimde Ölçme ve Değerlendirme",
"alt": "Temel istatistik ve madde analizi"
},
{
"no": 53,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitimde Ölçme ve Değerlendirme",
"alt": "Değerlendirme ve not verme"
},
{
"no": 54,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Öğrenme Psikolojisi",
"alt": "Davranışçı kuramlar"
},
{
"no": 55,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Öğrenme Psikolojisi",
"alt": "Bilişsel kuramlar ve bilgi işleme"
},
{
"no": 56,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Öğrenme Psikolojisi",
"alt": "Sosyal öğrenme ve yapılandırmacılık"
},
{
"no": 57,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Öğrenme Psikolojisi",
"alt": "Güdülenme, bellek ve öğrenme transferi"
},
{
"no": 58,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Gelişim Psikolojisi",
"alt": "Gelişimin temel kavramları ve ilkeleri, fiziksel gelişim"
},
{
"no": 59,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Gelişim Psikolojisi",
"alt": "Bilişsel gelişim (Piaget, Vygotsky)"
},
{
"no": 60,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Gelişim Psikolojisi",
"alt": "Kişilik ve psikososyal gelişim (Freud, Erikson)"
},
{
"no": 61,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Gelişim Psikolojisi",
"alt": "Ahlak gelişimi (Kohlberg), dil gelişimi, ekolojik kuram"
},
{
"no": 62,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Rehberlik",
"alt": "Rehberliğin temel kavramları, ilkeleri ve hizmetleri"
},
{
"no": 63,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Rehberlik",
"alt": "Bireyi tanıma teknikleri"
},
{
"no": 64,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Rehberlik",
"alt": "Kariyer gelişimi ve psikolojik danışma kuramları"
},
{
"no": 65,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitim ve Öğretim Teknolojileri",
"alt": "İletişim, öğretim materyalleri ve öğretim tasarımı modelleri"
},
{
"no": 66,
"test": "Eğitim Bilimleri ve TMES",
"ana": "Eğitim ve Öğretim Teknolojileri",
"alt": "Uzaktan eğitim, dijital vatandaşlık, yapay zekâ ve eğitim"
},
{
"no": 67,
"test": "Mevzuat",
"ana": "Türkiye Cumhuriyeti Anayasası",
"alt": "Temel ilkeler, temel hak ve ödevler"
},
{
"no": 68,
"test": "Mevzuat",
"ana": "Türkiye Cumhuriyeti Anayasası",
"alt": "Devletin yapısı (yasama, yürütme, yargı)"
},
{
"no": 69,
"test": "Mevzuat",
"ana": "İnsan Hakları Hukuku",
"alt": "Temel kavramlar ve uluslararası belgeler"
},
{
"no": 70,
"test": "Mevzuat",
"ana": "1739 sayılı Millî Eğitim Temel Kanunu",
"alt": "Genel amaçlar, temel ilkeler ve sistemin yapısı"
},
{
"no": 71,
"test": "Mevzuat",
"ana": "222 sayılı İlköğretim ve Eğitim Kanunu",
"alt": "Zorunlu eğitim, okul ve yükümlülükler"
},
{
"no": 72,
"test": "Mevzuat",
"ana": "7528 sayılı Öğretmenlik Mesleği Kanunu",
"alt": "Akademi, kariyer basamakları, hak ve yükümlülükler"
}
];
