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
