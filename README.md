# Masa Ofis

Tarayıcıda çalışan, çevrimdışı kullanılabilen ofis paketi: **Belge**, **Tablo**, **Sunum**.

## Özellikler (v0.1)
- **Belge:** zengin metin, başlıklar, listeler, tablo, resim, bağlantı, bul/değiştir, sözcük sayacı; .docx/.html/.txt içe aktarma; Word (.doc), HTML, PDF dışa aktarma
- **Tablo:** formül motoru (TOPLA, ORTALAMA, EĞER, DÜŞEYARA, ETOPLA, EĞERSAY… Türkçe ve İngilizce adlar), aralık seçimi, kopyala/yapıştır (Excel uyumlu), sıralama, otomatik toplam, satır/sütun ekle-sil, sayı biçimleri (₺, %, $), grafik; .xlsx/.csv içe ve dışa aktarma
- **Sunum:** sürükle-bırak metin/resim/şekil, temalar, slayt çoğaltma ve sıralama, tam ekran sunum modu; .pptx dışa aktarma
- Dosyalar cihazda (IndexedDB) saklanır, otomatik kaydedilir; PWA olarak kurulabilir

## Çalıştırma
Herhangi bir statik sunucu yeterli: `python3 -m http.server` → http://localhost:8000
GitHub Pages'e doğrudan konabilir.

## Yol haritası
1. Web çekirdeği (bu sürüm)
2. Bulut hesap + senkron (Supabase), yapay zekâ asistanı
3. Masaüstü (Tauri) ve Android (Capacitor) paketleri

## v0.2
- **Bulut hesabı (Supabase):** e-posta + şifre ya da şifresiz giriş bağlantısı; dosyalar cihazda kalır, giriş yapınca arka planda eşitlenir (en son düzenleme kazanır). Her kullanıcı yalnızca kendi dosyalarını görür (RLS).
- **Yeni arayüz:** Scrolltide house style — kâğıt/mürekkep zemin, tek vurgu rengi, Inter + Instrument Serif + JetBrains Mono.
- **Tanıtım sayfası:** `/tanitim/` — kaydırdıkça masaya belge, tablo ve sunum pencereleri iner.

## v0.3
- **Yeni arayüz:** koyu, canlı, cam görünüm; sol menü (telefonda alt menü), modül renkleri, Ctrl+K komut paleti, karşılama paneli, önizlemeli dosya kartları.
- **Posta (Outlook / Hotmail / Microsoft 365):** klasörler, gelen kutusu, arama, okuma, yanıtla / tümünü yanıtla / ilet, ekler (indir + gönder), bayrak, arşivle, sil, Masa Ofis dosyasını e-postaya ekleme.
- **Takvim:** aylık görünüm, Outlook takvimi + cihazdaki etkinlikler, etkinlik ekle/sil.
- **Kişiler:** Outlook kişileri + yerel kişiler, ara, ekle, düzenle, tek tıkla e-posta yaz.

### Outlook bağlantısı için kurulum
1. https://entra.microsoft.com → Uygulama kayıtları → Yeni kayıt
2. Hesap türü: "Herhangi bir kuruluş dizinindeki hesaplar ve kişisel Microsoft hesapları"
3. Yeniden yönlendirme: **Tek sayfalı uygulama (SPA)** → `https://dogankku.github.io/masa-ofis/ms-auth.html`
4. Uygulama (istemci) kimliğini Masa Ofis › Posta ekranına yapıştır (ya da `js/ms.js` içindeki `DEFAULT_CLIENT_ID`'ye yaz).

## v0.5
- **Şerit menü** (Giriş / Ekle / Düzen / Gözden Geçir / Görünüm …) tüm düzenleyicilerde.
- **Belge:** sayfa yapısı (boyut, yön, kenar boşluğu, sütunlar), üst/alt bilgi, yazdırırken sayfa numarası, sayfa sonu, içindekiler, dipnot, yorumlar, izlenen değişiklikler (kabul/ret), satır aralığı, biçim boyacısı, büyük/küçük harf, simgeler, yakınlaştırma, odak modu.
- **Tablo:** çoklu sayfa ve `Sayfa2!A1` başvuruları, filtre, koşullu biçimlendirme (renk ölçeği, veri çubuğu…), bölmeleri dondur, birleştir, kenarlık, sütun genişliği, ondalık, özet tablo (pivot), yinelenenleri kaldır, bul/değiştir, 70+ fonksiyon (ÇAPRAZARA, EĞERHATA, ÇOKETOPLA…).
- **Sunum:** 7 tema, 8 düzen, tablo/şekil/çizgi/simge, geçişler, giriş animasyonları, konuşmacı notları, gizli slayt, sunum araç çubuğu ve süre, PDF ve .pptx (notlarla) dışa aktarma.
- **Not Defteri:** not defterleri, şablonlar, yapılacaklar, #etiketler, arama, sabitleme, bulut eşitleme.
- **Toplantı kaydı:** ortamı dinler, canlı yazıya döker (Chrome/Edge), ses kaydı; bitince özet, kararlar, yapılacaklar ve tam dökümle not oluşturur.
- **PDF:** aç, metin/vurgu/çizim/dikdörtgen/beyazla kapat/imza/resim ekle, sayfa döndür/sil/çoğalt/sırala, birleştir, form doldur, metni belgeye aktar, resimlerden ve belgeden PDF oluştur. Kütüphaneler `vendor/` içinde, internet gerekmez.
- **Mesajlar:** her yere yaz (WhatsApp, Telegram, X, e-posta, SMS), Telegram botu ile uygulama içinde iki yönlü sohbet, X taslakları ve zincire bölme.

## v0.6 — yarım kalan modüller tamamlandı
- **Word:** gerçek `.docx` kaydetme (başlıklar, biçimler, listeler, tablolar, resimler, sayfa yapısı, üst/alt bilgi, sayfa numarası alanı, içindekiler, dipnot, yorum, izlenen değişiklikler).
- **Excel:** tabloya yerleşen ve canlı güncellenen grafikler, veri doğrulama (açılır liste / sayı aralığı), hücre notları, sağ tık menüsü, satır yüksekliği.
- **PowerPoint:** `.pptx` açma (metin, resim, şekil, tablo, arka plan, notlar), video ekleme (dosya / YouTube).
- **PDF:** mevcut yazıyı değiştirme ve silme, "kalıcı olarak kaldır" (bilgiyi dosyadan tamamen siler), Türkçe OCR (taranmış PDF ve resimler).
- **Takvim:** gün / hafta / ay görünümü, tekrarlayan etkinlikler, hatırlatma bildirimleri.
- **E-posta:** Gmail hesabı, birden çok hesap, Outlook'ta 150 MB'a ve Gmail'de 35 MB'a kadar ek.
- Tüm kütüphaneler `vendor/` içinde; internet olmadan da çalışır (Supabase eşitleme ve hesap bağlantıları hariç).

### Gmail bağlantısı için kurulum
1. Google Cloud Console → yeni proje → **Gmail API**'yi etkinleştir.
2. **OAuth izin ekranı**: Harici, kendi e-postanı test kullanıcısı olarak ekle.
3. **Kimlik bilgileri → OAuth istemci kimliği → Web uygulaması**: JavaScript kaynağı `https://dogankku.github.io`, yönlendirme `https://dogankku.github.io/masa-ofis/google-auth.html`.
4. İstemci kimliğini Masa Ofis › Posta › Hesap ekle ekranına yapıştır.

## v0.7 — paylaşım, görevler, şablonlar, yapışkan notlar, Outlook ekleri
- **Paylaşım:** belge/tablo/sunumu bağlantıyla paylaş (görüntüleyebilir ya da düzenleyebilir; hesap gerekmez). Çakışma algılama, bağlantıyı kaldırma, "Benimle paylaşılanlar".
- **Sürüm geçmişi:** otomatik sürümler (en fazla 10 dakikada bir), adlandırılmış sürüm, önizleme, geri yükleme, kopya olarak açma.
- **Görevler (To Do):** Günüm, Önemli, Planlanan, listeler, adımlar, son tarih, hatırlatma, tekrar; e-postadan ve nottan görev.
- **Şablon galerisi:** dilekçe, resmi yazı, istifa, CV, ön yazı, fiyat teklifi, tutanak, rapor; bütçe, KDV'li fatura (yazıyla tutar), stok, satış, maaş, proje planı, not çizelgesi; 3 sunum.
- **Yeni formüller:** `KDV`, `KDVLİ`, `KDVSİZ`, `YAZIYLA`.
- **Yapışkan notlar:** renkli, sürüklenebilir, boyutlandırılabilir notlar; ana sayfada şerit.
- **Posta:** imza (logo dahil), gelen kutusu kuralları (sunucuda), zamanlanmış gönderim, toplantı daveti gönderme ve Katılacağım/Belki/Hayır yanıtı.

## v0.8 — Şirket paneli ve görünüm ayarları
- **Şirket paneli** (`#sirket`): küçük işletmeler için arka ofis.
  - **Özet:** toplam bakiye, kategorisiz hareketler, bugün çalışanlar, kart harcaması, aylık net harcama, nakit ömrü, gecikmiş faturalar; önceki döneme göre gelir/harcama grafiği (7/30/90 gün); bordro durumu; Görevler ile ortak yapılacaklar; son e-postalar; kurul toplantısı ve beyanname takvimi.
  - **Analiz:** 12 aylık gelir-gider, kategori dağılımı, işe alım ekleyerek nakit ömrü planlayıcı.
  - **Banka:** hesaplar, hareketler, tek tek / toplu / otomatik kategorileme (geri al), transfer, Excel/CSV ekstre içe aktarma (Türk bankası biçimleri, tekrar kontrolü), Excel'e aktarma.
  - **Kartlar:** harcama-limit çubuğu, dondurma, limit.
  - **Faturalar:** taslak → gönderildi → gecikmiş → ödendi, KDV'li kalemler, yazdır/PDF (yazıyla tutar), e-postayla gönder, tahsilatı banka hareketine işleme.
  - **Ekip:** çalışanlar, kıdeme göre yıllık izin hakkı, izin onay/red (takvime eklenir), organizasyon şeması.
  - **Bordro:** 2026 gelir vergisi dilimleri, SGK, damga vergisi ve asgari ücret istisnasıyla brütten nete; onay → bankaya gönderildi → ödendi; ücret pusulası, Excel ve banka talimatı.
  - **Şirket:** şirket bilgileri, yükümlülük takvimi (tekrarlı), belgeler (bitiş tarihi), kurul toplantıları ve karar tutanağı.
  - Örnek verilerle (TL) ya da boş başlama; veriler buluta eşitlenir (belgelerin dosyaları cihazda kalır).
- **Görünüm:** açık / koyu / sistem teması, vurgu rengi (hazır ya da özel), yazı boyutu, başlık yazı tipi, cam ya da düz kartlar, köşeler, sıklık, sakin hareket.

## v0.9 — Office eksikleri, arama, tek gelen kutusu, tarayıcı, e-imza kaydı
- **Word:** gerçek sayfa görünümü (ayrı sayfalar, her sayfada üst/alt bilgi ve numara; Akış görünümü de var) ve **adres mektup birleştirme** (Postalar sekmesi: Masa Ofis tablosu ya da Excel/CSV listesi, alan ekleme, önizleme, tek belgede birleştirme, kişiye özel e-posta gönderimi).
- **Excel:** üç renk ölçeği, eksi değerleri de gösteren veri çubukları, ▲▶▼ simge kümeleri, en büyük/küçük N, ortalamanın üstü/altı; **sayfa koruması** (isteğe bağlı şifre, kilidi açık hücreler, yapı ve biçim kilidi).
- **PowerPoint:** **asıl slayt** (logo/filigran, alt bilgi, tarih, slayt numarası), **Morph** geçişi, sunumu **videoya aktarma** (MP4 ya da WebM).
- **Uygulama genelinde arama** (Ctrl+K): belgeler, tablolar, sunumlar, notlar, görevler, yapışkan notlar, takvim, kişiler, şirket verisi, PDF içerikleri ve e-postalar; Türkçe karakter duyarsız, vurgulu alıntı.
- **Tek gelen kutusu** (Mesajlar › Tümü): bağlı e-posta hesapları, Telegram sohbetleri ve gönderilen WhatsApp/X mesajları tek listede.
- **Belge tarayıcı** (PDF › Belge tara): kamera ya da fotoğraf, otomatik kenar bulma, perspektif düzeltme, belge/gri/siyah-beyaz filtre, çok sayfa, isteğe bağlı OCR.
- **PDF e-imza kaydı:** imzalı PDF'in sonuna imza kayıt sayfası, doğrulama kodu ve SHA-256 parmak izi; herkese açık doğrulama sayfası `dogrula.html`. Basit elektronik imzadır; 5070 sayılı Kanun'daki güvenli e-imza yerine geçmez.

## v1.0 — Masaüstü ve Android uygulamaları
- **Masaüstü (Electron)** — `desktop/`: Windows (kurulum + taşınabilir), macOS (.dmg), Linux (AppImage, .deb). Türkçe menü, pencere boyutu hatırlama, kamera/mikrofon/bildirim izinleri, İndirilenler klasörüne kaydetme, dış bağlantıları tarayıcıda açma, internetsiz açılışta bilgilendirme ekranı. Yayındaki web uygulamasını açar; güncellemeler kendiliğinden gelir, ilk açılıştan sonra internetsiz çalışır.
- **Android (Capacitor)** — `mobile/`: APK ve Google Play için AAB. Kamera, mikrofon; indirilen dosyalar “Kaydet ya da paylaş” ekranıyla telefona kaydedilir.
- **Otomatik derleme** — `.github/workflows/release.yml`: `git tag v1.0.0 && git push origin v1.0.0` ile tüm paketler derlenip GitHub Releases'a eklenir.
- Android imzalı sürüm için depo ayarlarına (Settings › Secrets › Actions) şunları ekleyin: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Eklenmezse test (debug) APK'sı üretilir.

### Uygulamalardaki sınırlar
- Canlı toplantı yazıya dökme masaüstü ve Android uygulamalarında çalışmaz (ses kaydı çalışır); Chrome/Edge'de web sürümünde çalışır.
- Google, uygulama içinden girişe izin vermediği için Gmail Android uygulamasında bağlanamaz; telefonda web sürümünü kullanın. Outlook çalışır.
- Android'de yazdırma yerine dosya paylaşılır (Word/PowerPoint/HTML).
- Paketler kod imzası olmadan derlenir: Windows SmartScreen ve macOS Gatekeeper ilk açılışta uyarı gösterir.

## Lisanslama (yalnızca masaüstü sürümü)
- **Model:** İlk **200 açılış ücretsiz** deneme; sonra donanıma bağlı (HWID) lisans anahtarı gerekir.
- **HWID:** Her bilgisayarın kararlı donanım kimliğinden (Windows'ta MachineGuid, Mac'te IOPlatformUUID, Linux'ta machine-id + CPU) türetilir.
- **Sayaç 3+ gizli yerde:** Windows'ta Kayıt Defteri (HKCU) + gizli dosyalar (ProgramData, LocalAppData, AppData); Mac/Linux'ta 3 gizli dosya. En büyük değer esas alınır, biri silinse bile deneme sıfırlanmaz. Durum makineye özel anahtarla (AES-256-GCM) şifrelenir; başka bilgisayara kopyalanamaz.
- **Anahtar doğrulama:** ECDSA P-256 imza. Açık anahtar uygulamada gömülü (`desktop/license.js`); **özel anahtar depoda yoktur** ve yalnızca üreticinin keygen aracındadır.
- **Etkinleştirme:** Yardım › “Lisans / Etkinleştirme”. Müşteri HWID'ini gönderir, üretici keygen ile anahtar/`.lic` üretir, müşteri yapıştırır ya da dosyayı yükler.
- **Keygen aracı** (`keygen.html` tarayıcıda, `keygen.js` Node ile) gizlidir; özel anahtar içerir, paylaşılmaz ve depoya konmaz.
- Web (GitHub Pages) ve Android sürümlerinde donanım kimliği/kayıt defteri olmadığından bu kilit uygulanmaz.
