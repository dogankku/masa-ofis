// Toplantı kaydı: ortamı dinle, canlı yazıya dök, bitince özet / kararlar / yapılacaklar çıkar
// Yazıya dökme tarayıcının konuşma tanıma özelliğiyle yapılır (Chrome / Edge). Ses kaydı yalnızca bu cihazda saklanır.
import { store, blobs, uid, esc, toast } from './store.js';
import { scheduleSync } from './cloud.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canTranscribe = !!SR;

// ---------- Özetleyici (yapay zekâ kullanmadan, cihaz üzerinde) ----------
const STOP = new Set(('ve veya ile ama fakat ancak da de ki mi mı mu mü bir bu şu o bunu şunu onu buna şuna ona bunlar şunlar onlar ben sen biz siz ben de için gibi kadar daha çok en her hiç şey şeyi şeyler evet hayır tamam yani işte şimdi sonra önce diye eğer çünkü hem ya ise olarak olan olur oldu olsun var yok değil artık bile sadece zaten aslında bence galiba belki nasıl neden niye ne nerede kim hangi şöyle böyle öyle burada orada bir şekilde tabii tabi peki hani mesela yine biraz bayağı falan filan the and to of a in is it that we you this').split(' '));
const stem = w => w.slice(0, 6);
const words = s => s.toLocaleLowerCase('tr').replace(/[^\p{L}\d\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
const RX_TODO = /(yapılacak|yapacağız|yapacak|yapalım|hazırla|gönder|ilet|arayacak|arayalım|kontrol et|takip et|gözden geçir|halledelim|halledecek|gerek(iyor)?|lazım|unutma|son tarih|teslim|bitirelim|bitirecek|(?:ec|ac)e(?:ğ|k)(?:iz|im|sin)?\b|(?:el|al)im\b)/i;
const RX_DECISION = /(belirlen|karar|anlaştık|anlaşıldı|onayla|onaylandı|kabul|kesinleş|seçtik|belirledik|uygun gördük|netleşti|sabitledik|evet diyoruz|tamamdır böyle)/i;
const RX_DATE = /\b(bugün|yarın|öbür gün|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar|hafta ?sonu|haftaya|gelecek hafta|ay sonu|ay başı|\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?|\d{1,2} (?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık))\b/i;

export function summarize(lines) {
  const sents = lines.map(l => l.text.trim()).filter(t => t.split(/\s+/).length >= 3);
  const freq = new Map(), forms = new Map();
  for (const s of sents) for (const w of words(s)) { const k = stem(w); freq.set(k, (freq.get(k) || 0) + 1); const f = forms.get(k) || new Map(); f.set(w, (f.get(w) || 0) + 1); forms.set(k, f); }
  const score = s => { const ws = words(s); return ws.length ? ws.reduce((a, w) => a + (freq.get(stem(w)) || 0), 0) / Math.sqrt(ws.length) : 0; };
  const n = Math.min(8, Math.max(3, Math.round(sents.length * 0.15)));
  const top = sents.map((s, i) => ({ s, i, sc: score(s) })).sort((a, b) => b.sc - a.sc).slice(0, n).sort((a, b) => a.i - b.i).map(x => x.s);
  const keywords = [...freq].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => [...forms.get(k)].sort((a, b) => b[1] - a[1])[0][0]);
  const decisions = sents.filter(s => RX_DECISION.test(s));
  const todos = sents.filter(s => RX_TODO.test(s) && !decisions.includes(s) && !/(toplantıyı (burada )?bitir|teşekkür)/i.test(s)).slice(0, 15);
  const dates = sents.filter(s => RX_DATE.test(s)).map(s => s.match(RX_DATE)[0]);
  return { top, keywords, decisions, todos, dates: [...new Set(dates)] };
}
const cap = s => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);

// ---------- Kayıt ekranı ----------
export function startMeeting(onSaved) {
  const ov = document.createElement('div'); ov.className = 'meet';
  ov.innerHTML = `
    <div class="meet-card">
      <header><span class="dot"></span><b>Toplantı kaydı</b><span class="mtime">00:00</span><span class="spacer"></span>
        <select class="mlang" title="Konuşma dili"><option value="tr-TR">Türkçe</option><option value="en-US">English</option><option value="de-DE">Deutsch</option><option value="ar-SA">العربية</option><option value="fr-FR">Français</option></select></header>
      <input class="mtitle" placeholder="Toplantının adı (ör. Haftalık satış toplantısı)">
      <canvas class="mwave" height="56"></canvas>
      <div class="mlive" aria-live="polite"><p class="hint">${SR ? 'Dinlemeye başlamak için “Başlat”a bas. Konuşmalar burada canlı olarak yazıya dökülür.' : 'Bu tarayıcı canlı yazıya dökmeyi desteklemiyor (Chrome veya Edge kullan). Ses yine de kaydedilir; notlarını elle ekleyebilirsin.'}</p></div>
      <div class="mnote"><input placeholder="Elle not ekle ve Enter'a bas…"></div>
      <footer>
        <button class="btn" data-m="speaker" disabled title="Konuşan kişi değişti">👤 Konuşmacı değişti</button>
        <button class="btn" data-m="mark" disabled title="Bu anı önemli olarak işaretle">⭐ Önemli an</button>
        <span class="spacer"></span>
        <button class="btn ghost" data-m="cancel">Vazgeç</button>
        <button class="btn" data-m="pause" disabled>⏸ Duraklat</button>
        <button class="btn grad" data-m="go">● Başlat</button>
      </footer>
    </div>`;
  document.body.appendChild(ov);
  const $ = s => ov.querySelector(s);
  const live = $('.mlive'), timeEl = $('.mtime'), wave = $('.mwave');
  let stream, rec, chunks = [], recog, running = false, paused = false, t0 = 0, pausedAt = 0, pausedTotal = 0, timer, raf, speaker = 1;
  const lines = [], marks = [];
  let interim = null;
  const elapsed = () => (paused ? pausedAt : Date.now()) - t0 - pausedTotal;
  const fmt = ms => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

  function addLine(text, kind = 'speech') {
    const t = elapsed();
    lines.push({ t, text, speaker, kind });
    live.querySelector('.hint')?.remove();
    const p = document.createElement('p'); p.className = 'ml ' + kind;
    p.innerHTML = `<time>${fmt(t)}</time><span>${kind === 'speech' ? `<em>K${speaker}</em> ` : ''}${esc(text)}</span>`;
    interim ? live.insertBefore(p, interim) : live.appendChild(p);
    live.scrollTop = live.scrollHeight;
  }
  function startRecog() {
    if (!SR || !running || paused) return;
    recog = new SR(); recog.lang = $('.mlang').value; recog.continuous = true; recog.interimResults = true;
    recog.onresult = e => {
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const t = r[0].transcript.trim(); if (t) addLine(cap(t)); } else tmp += r[0].transcript;
      }
      if (tmp) { if (!interim) { interim = document.createElement('p'); interim.className = 'ml interim'; live.appendChild(interim); } interim.textContent = tmp; live.scrollTop = live.scrollHeight; }
      else { interim?.remove(); interim = null; }
    };
    recog.onerror = e => { if (e.error === 'not-allowed') { toast('Mikrofon izni verilmedi'); } else if (e.error === 'network') toast(window.masaDesktop ? 'Masaüstü uygulamasında canlı yazıya dökme yok; ses kaydı sürüyor. Yazıya dökme için Masa Ofis’i Chrome ya da Edge’de aç.' : 'Yazıya dökme için internet gerekli (ses kaydı sürüyor)'); else if (e.error === 'service-not-allowed' || e.error === 'language-not-supported') toast('Bu ortamda canlı yazıya dökme kullanılamıyor; ses kaydı sürüyor'); };
    recog.onend = () => { interim?.remove(); interim = null; if (running && !paused) setTimeout(startRecog, 250); }; // sessizlikte durursa yeniden başlat
    try { recog.start(); } catch {}
  }
  function drawWave(analyser) {
    const ctx = wave.getContext('2d'), buf = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      raf = requestAnimationFrame(draw);
      wave.width = wave.clientWidth * devicePixelRatio; wave.height = 56 * devicePixelRatio;
      analyser.getByteFrequencyData(buf);
      ctx.clearRect(0, 0, wave.width, wave.height);
      const n = 48, bw = wave.width / n;
      for (let i = 0; i < n; i++) {
        const v = paused ? 0.04 : buf[Math.floor(i * buf.length / n / 1.5)] / 255;
        const h = Math.max(3, v * wave.height * .9);
        const g = ctx.createLinearGradient(0, 0, 0, wave.height); g.addColorStop(0, '#f472b6'); g.addColorStop(1, '#8b7bff');
        ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(i * bw + bw * .2, (wave.height - h) / 2, bw * .6, h, 3); ctx.fill();
      }
    };
    draw();
  }
  async function go() {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { toast('Mikrofona erişilemedi. Tarayıcı izinlerini kontrol et.'); return; }
    running = true; t0 = Date.now(); ov.classList.add('on');
    try { rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '' , audioBitsPerSecond: 32000 }); rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start(5000); } catch { rec = null; }
    const ac = new AudioContext(); const an = ac.createAnalyser(); an.fftSize = 256; ac.createMediaStreamSource(stream).connect(an); drawWave(an);
    ov._ac = ac;
    timer = setInterval(() => { timeEl.textContent = fmt(elapsed()); }, 500);
    startRecog();
    $('[data-m=go]').textContent = '■ Bitir ve özetle'; $('[data-m=pause]').disabled = false; $('[data-m=mark]').disabled = false; $('[data-m=speaker]').disabled = false; $('.mlang').disabled = true;
  }
  function togglePause() {
    paused = !paused;
    if (paused) { pausedAt = Date.now(); recog?.stop(); rec?.state === 'recording' && rec.pause(); ov.classList.add('paused'); $('[data-m=pause]').textContent = '▶ Devam et'; }
    else { pausedTotal += Date.now() - pausedAt; rec?.state === 'paused' && rec.resume(); ov.classList.remove('paused'); $('[data-m=pause]').textContent = '⏸ Duraklat'; startRecog(); }
  }
  function cleanup() { running = false; clearInterval(timer); cancelAnimationFrame(raf); try { recog?.abort(); } catch {} stream?.getTracks().forEach(t => t.stop()); ov._ac?.close(); }
  async function finish() {
    const dur = elapsed();
    if (interim?.textContent.trim()) addLine(cap(interim.textContent.trim()));
    const recDone = rec && rec.state !== 'inactive' ? new Promise(r => { rec.onstop = r; rec.stop(); }) : Promise.resolve();
    cleanup(); await recDone;
    const speech = lines.filter(l => l.kind === 'speech');
    if (!speech.length && !lines.length && !chunks.length) { ov.remove(); toast('Kayıt boş olduğu için not oluşturulmadı'); return; }
    const sm = summarize([...speech, ...lines.filter(l => l.kind === 'note').map(l => ({ ...l, text: l.text.replace(/^✎\s*/, '') }))].sort((a, b) => a.t - b.t));
    const when = new Date(Date.now() - dur);
    const title = $('.mtitle').value.trim() || `Toplantı — ${when.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} ${when.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    const speakers = new Set(speech.map(l => l.speaker)).size;
    const li = arr => arr.map(x => `<li>${esc(x)}</li>`).join('');
    const html = `
      <p><b>📅 ${when.toLocaleString('tr-TR', { dateStyle: 'full', timeStyle: 'short' })}</b> · ⏱ ${fmt(dur)} · 👥 ${speakers || 1} konuşmacı · 🗣 ${speech.length} cümle</p>
      ${sm.keywords.length ? `<p>${sm.keywords.map(k => '#' + k.replace(/\s+/g, '_')).join(' ')}</p>` : ''}
      <h2>📝 Özet</h2>${sm.top.length ? `<ul>${li(sm.top)}</ul>` : '<p>Özet çıkarmak için yeterli konuşma yok.</p>'}
      <h2>✅ Kararlar</h2>${sm.decisions.length ? `<ul>${li(sm.decisions)}</ul>` : '<p>Belirgin bir karar cümlesi bulunamadı.</p>'}
      <h2>📌 Yapılacaklar</h2>${sm.todos.length ? `<ul class="todo">${li(sm.todos)}</ul>` : '<ul class="todo"><li><br></li></ul>'}
      ${sm.dates.length ? `<h3>Geçen tarihler</h3><p>${sm.dates.map(esc).join(' · ')}</p>` : ''}
      ${marks.length || lines.some(l => l.kind !== 'speech') ? `<h2>⭐ Önemli anlar ve notlar</h2><ul>${lines.filter(l => l.kind !== 'speech').map(l => `<li><b>${fmt(l.t)}</b> — ${esc(l.text)}</li>`).join('')}</ul>` : ''}
      <h2>🗒 Tam döküm</h2>
      ${speech.length ? speech.map(l => `<div class="tr-line"><time>${fmt(l.t)}</time><p><b>K${l.speaker}:</b> ${esc(l.text)}</p></div>`).join('') : '<p>Yazıya dökülmüş konuşma yok.</p>'}`;
    const id = uid();
    const audio = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null;
    if (audio) await blobs.put('audio-' + id, audio);
    await store.put({ id, type: 'note', title, content: { html, notebook: 'toplantilar', audio: !!audio, meeting: { duration: dur, lines: lines.length } }, created: Date.now(), updated: Date.now() });
    scheduleSync();
    ov.remove();
    toast('Toplantı notu oluşturuldu');
    onSaved?.(id);
  }
  ov.addEventListener('click', async e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    if (m === 'go') running ? finish() : go();
    if (m === 'pause') togglePause();
    if (m === 'mark') { const txt = prompt('Bu an için kısa not (isteğe bağlı):', '') ?? null; if (txt !== null) { marks.push(elapsed()); addLine('⭐ ' + (txt || 'Önemli an'), 'mark'); } }
    if (m === 'speaker') { speaker++; addLine(`Konuşmacı ${speaker} konuşuyor`, 'sys'); }
    if (m === 'cancel') { if (!running || confirm('Kayıt silinsin mi?')) { cleanup(); ov.remove(); } }
  });
  $('.mnote input').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.value.trim()) { addLine('✎ ' + e.target.value.trim(), 'note'); e.target.value = ''; } });
}
