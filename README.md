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
