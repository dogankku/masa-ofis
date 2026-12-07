// E-posta sağlayıcıları: Outlook (Microsoft Graph) ve Gmail (Gmail API) — ortak arayüz
// list/get/send vb. aynı biçimde veri döndürür; Posta ekranı sağlayıcıdan bağımsızdır.
import { graph, isConnected, me } from './ms.js';
import { gapi, gConnected, gEmail, gExpired } from './google.js';

const MB = 1048576;
const addr = r => ({ name: r?.emailAddress?.name || '', address: r?.emailAddress?.address || '' });
const toGraph = list => list.map(a => ({ emailAddress: { address: a } }));

// ================= Outlook =================
const OUT_FOLDERS = ['inbox', 'drafts', 'sentitems', 'archive', 'junkemail', 'deleteditems'];
const OUT_ICON = { inbox: '📥', drafts: '📝', sentitems: '📤', archive: '🗄', junkemail: '⚠', deleteditems: '🗑' };
const SEL = '$select=id,subject,from,receivedDateTime,isRead,bodyPreview,hasAttachments,flag,conversationId&$top=40';
const mapOutItem = m => ({ id: m.id, subject: m.subject || '', from: addr(m.from), date: m.receivedDateTime, isRead: m.isRead, preview: m.bodyPreview || '', hasAtt: m.hasAttachments, flagged: m.flag?.flagStatus === 'flagged' });

export const outlook = {
  id: 'outlook', name: 'Outlook', color: '#0a64d8',
  connected: () => isConnected(),
  async email() { const p = await me(); return p.mail || p.userPrincipalName; },
  async folders() {
    const wk = await Promise.all(OUT_FOLDERS.map(n => graph(`/me/mailFolders/${n}?$select=id,displayName,unreadItemCount`).then(f => ({ id: f.id, name: f.displayName, unread: f.unreadItemCount, icon: OUT_ICON[n], wk: n })).catch(() => null)));
    const all = await graph('/me/mailFolders?$top=50&$select=id,displayName,unreadItemCount');
    const known = new Set(wk.filter(Boolean).map(f => f.id));
    return [...wk.filter(Boolean), ...all.value.filter(f => !known.has(f.id)).map(f => ({ id: f.id, name: f.displayName, unread: f.unreadItemCount, icon: '📁' }))];
  },
  async list(folder, q, next) {
    const url = next || (q ? `/me/messages?$search="${encodeURIComponent(q.replace(/"/g, ''))}"&${SEL}` : `/me/mailFolders/${folder}/messages?${SEL}&$orderby=receivedDateTime desc`);
    const r = await graph(url);
    return { items: r.value.map(mapOutItem), next: r['@odata.nextLink'] || null };
  },
  async get(id) {
    const m = await graph(`/me/messages/${id}?$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,isRead,flag,parentFolderId`, { headers: { Prefer: 'outlook.body-content-type="html"' } });
    const atts = m.hasAttachments ? (await graph(`/me/messages/${id}/attachments?$select=id,name,size,contentType,isInline`)).value.filter(a => !a.isInline).map(a => ({ id: a.id, name: a.name, size: a.size })) : [];
    return { id: m.id, subject: m.subject || '', from: addr(m.from), to: (m.toRecipients || []).map(addr), cc: (m.ccRecipients || []).map(addr), date: m.receivedDateTime, html: m.body?.contentType === 'html' ? m.body.content : null, text: m.body?.contentType !== 'html' ? m.body?.content : null, attachments: atts, isRead: m.isRead, flagged: m.flag?.flagStatus === 'flagged', folder: m.parentFolderId };
  },
  async attachment(id, attId) {
    const a = await graph(`/me/messages/${id}/attachments/${attId}`);
    return new Blob([Uint8Array.from(atob(a.contentBytes), c => c.charCodeAt(0))], { type: a.contentType || 'application/octet-stream' });
  },
  markRead: (id, v) => graph(`/me/messages/${id}`, { method: 'PATCH', body: { isRead: v } }),
  flag: (id, v) => graph(`/me/messages/${id}`, { method: 'PATCH', body: { flag: { flagStatus: v ? 'flagged' : 'notFlagged' } } }),
  archive: id => graph(`/me/messages/${id}/move`, { method: 'POST', body: { destinationId: 'archive' } }),
  trash: id => graph(`/me/messages/${id}/move`, { method: 'POST', body: { destinationId: 'deleteditems' } }),
  maxAttach: 150 * MB,
  async send({ mode, source, to, cc, subject, html, files, onProgress }) {
    let draft;
    if (source) {
      const fn = { reply: 'createReply', replyAll: 'createReplyAll', forward: 'createForward' }[mode];
      draft = await graph(`/me/messages/${source.id}/${fn}`, { method: 'POST' });
      const quoted = (await graph(`/me/messages/${draft.id}?$select=body`, { headers: { Prefer: 'outlook.body-content-type="html"' } })).body.content;
      await graph(`/me/messages/${draft.id}`, { method: 'PATCH', body: { subject, toRecipients: toGraph(to), ccRecipients: toGraph(cc), body: { contentType: 'HTML', content: html + quoted } } });
    } else draft = await graph('/me/messages', { method: 'POST', body: { subject, toRecipients: toGraph(to), ccRecipients: toGraph(cc), body: { contentType: 'HTML', content: html } } });
    for (const f of files) {
      if (f.size <= 3 * MB) {
        const bytes = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        await graph(`/me/messages/${draft.id}/attachments`, { method: 'POST', body: { '@odata.type': '#microsoft.graph.fileAttachment', name: f.name, contentType: f.type || 'application/octet-stream', contentBytes: btoa(bin) } });
      } else {
        // Büyük ek: yükleme oturumu ile parça parça (en fazla 150 MB)
        const s = await graph(`/me/messages/${draft.id}/attachments/createUploadSession`, { method: 'POST', body: { AttachmentItem: { attachmentType: 'file', name: f.name, size: f.size, contentType: f.type || 'application/octet-stream' } } });
        const CH = 4 * 320 * 1024;
        for (let off = 0; off < f.size; off += CH) {
          const end = Math.min(f.size, off + CH);
          const r = await fetch(s.uploadUrl, { method: 'PUT', headers: { 'Content-Range': `bytes ${off}-${end - 1}/${f.size}`, 'Content-Type': 'application/octet-stream' }, body: f.slice(off, end) });
          if (!r.ok && r.status !== 200 && r.status !== 201 && r.status !== 202) throw new Error(`Ek yüklenemedi (${f.name})`);
          onProgress?.(`${f.name}: %${Math.round(end / f.size * 100)}`);
        }
      }
    }
    await graph(`/me/messages/${draft.id}/send`, { method: 'POST' });
  },
  async inbox() {
    const [r, inbox] = await Promise.all([graph(`/me/mailFolders/inbox/messages?$select=id,subject,from,receivedDateTime,isRead&$top=5&$orderby=receivedDateTime desc`), graph('/me/mailFolders/inbox?$select=unreadItemCount')]);
    return { items: r.value.map(mapOutItem), unread: inbox.unreadItemCount };
  },
};

// ================= Gmail =================
const G_SYS = [['INBOX', 'Gelen Kutusu', '📥'], ['STARRED', 'Yıldızlı', '⭐'], ['IMPORTANT', 'Önemli', '❗'], ['SENT', 'Gönderilmiş', '📤'], ['DRAFT', 'Taslaklar', '📝'], ['SPAM', 'Spam', '⚠'], ['TRASH', 'Çöp Kutusu', '🗑']];
const b64urlDecode = s => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
const utf8 = bytes => new TextDecoder('utf-8').decode(bytes);
const hdr = (m, n) => m.payload?.headers?.find(h => h.name.toLowerCase() === n.toLowerCase())?.value || '';
const parseAddr = s => { const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(s || ''); return m ? { name: m[1].trim(), address: m[2] } : { name: '', address: (s || '').trim() }; };
const parseList = s => (s || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x => x.trim()).filter(Boolean).map(parseAddr);
const decodeHeader = s => s.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (m, cs, enc, txt) => { try { const bytes = enc.toUpperCase() === 'B' ? Uint8Array.from(atob(txt), c => c.charCodeAt(0)) : Uint8Array.from(txt.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (x, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0)); return new TextDecoder(cs).decode(bytes); } catch { return m; } });
const mapGItem = m => ({ id: m.id, threadId: m.threadId, subject: decodeHeader(hdr(m, 'Subject')), from: parseAddr(decodeHeader(hdr(m, 'From'))), date: new Date(+m.internalDate).toISOString(), isRead: !m.labelIds?.includes('UNREAD'), preview: (m.snippet || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'), hasAtt: false, flagged: !!m.labelIds?.includes('STARRED') });
const b64 = bytes => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const encWord = s => /^[\x00-\x7F]*$/.test(s) ? s : `=?UTF-8?B?${b64(new TextEncoder().encode(s))}?=`;
async function pool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }

export const gmail = {
  id: 'gmail', name: 'Gmail', color: '#ea4335',
  connected: () => gConnected(),
  expired: () => gExpired(),
  email: () => gEmail(),
  async folders() {
    const r = await gapi('/labels');
    const sys = await pool(G_SYS, 4, async ([id, name, icon]) => { const l = await gapi('/labels/' + id).catch(() => null); return l ? { id, name, icon, unread: id === 'INBOX' || id === 'SPAM' ? l.messagesUnread : 0 } : null; });
    const user = (r.labels || []).filter(l => l.type === 'user').sort((a, b) => a.name.localeCompare(b.name, 'tr')).map(l => ({ id: l.id, name: l.name, icon: '🏷' }));
    return [...sys.filter(Boolean), ...user];
  },
  async list(folder, q, next) {
    const p = new URLSearchParams({ maxResults: '30' }); if (q) p.set('q', q); else p.set('labelIds', folder); if (next) p.set('pageToken', next);
    const r = await gapi('/messages?' + p);
    const items = await pool(r.messages || [], 8, m => gapi(`/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`).then(mapGItem));
    return { items, next: r.nextPageToken || null };
  },
  async get(id) {
    const m = await gapi(`/messages/${id}?format=full`);
    let html = null, text = null; const atts = [];
    const walk = part => {
      if (part.filename && part.body?.attachmentId) atts.push({ id: part.body.attachmentId, name: part.filename, size: part.body.size, mime: part.mimeType });
      else if (part.mimeType === 'text/html' && part.body?.data && !html) html = utf8(b64urlDecode(part.body.data));
      else if (part.mimeType === 'text/plain' && part.body?.data && !text) text = utf8(b64urlDecode(part.body.data));
      (part.parts || []).forEach(walk);
    };
    walk(m.payload);
    return { id: m.id, threadId: m.threadId, messageId: hdr(m, 'Message-ID') || hdr(m, 'Message-Id'), references: hdr(m, 'References'), subject: decodeHeader(hdr(m, 'Subject')), from: parseAddr(decodeHeader(hdr(m, 'From'))), to: parseList(decodeHeader(hdr(m, 'To'))), cc: parseList(decodeHeader(hdr(m, 'Cc'))), date: new Date(+m.internalDate).toISOString(), html, text, attachments: atts, isRead: !m.labelIds?.includes('UNREAD'), flagged: !!m.labelIds?.includes('STARRED') };
  },
  async attachment(id, attId) { const a = await gapi(`/messages/${id}/attachments/${attId}`); return new Blob([b64urlDecode(a.data)]); },
  markRead: (id, v) => gapi(`/messages/${id}/modify`, { method: 'POST', body: v ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] } }),
  flag: (id, v) => gapi(`/messages/${id}/modify`, { method: 'POST', body: v ? { addLabelIds: ['STARRED'] } : { removeLabelIds: ['STARRED'] } }),
  archive: id => gapi(`/messages/${id}/modify`, { method: 'POST', body: { removeLabelIds: ['INBOX'] } }),
  trash: id => gapi(`/messages/${id}/trash`, { method: 'POST' }),
  maxAttach: 35 * MB,
  async send({ mode, source, to, cc, subject, html, files, onProgress }) {
    const from = await gEmail();
    const boundary = 'masa' + Math.random().toString(36).slice(2);
    let quoted = '';
    if (source) quoted = `<br><blockquote style="border-left:2px solid #ccc;margin:0;padding-left:10px">${source.html || (source.text || '').replace(/\n/g, '<br>')}</blockquote>`;
    const head = [`From: ${from}`, `To: ${to.join(', ')}`, ...(cc.length ? [`Cc: ${cc.join(', ')}`] : []), `Subject: ${encWord(subject)}`, 'MIME-Version: 1.0',
      ...(source && mode !== 'forward' && source.messageId ? [`In-Reply-To: ${source.messageId}`, `References: ${(source.references ? source.references + ' ' : '') + source.messageId}`] : []),
      `Content-Type: multipart/mixed; boundary="${boundary}"`, '', ''].join('\r\n');
    const enc = new TextEncoder();
    const chunks = [enc.encode(head), enc.encode(`--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(enc.encode(html + quoted)).replace(/.{76}/g, '$&\r\n')}\r\n`)];
    // İletirken orijinal ekleri de ekle
    const all = [...files];
    if (source && mode === 'forward') for (const a of source.attachments || []) all.push(new File([await gmail.attachment(source.id, a.id)], a.name, { type: a.mime || 'application/octet-stream' }));
    for (const f of all) {
      onProgress?.(`Hazırlanıyor: ${f.name}`);
      const bytes = new Uint8Array(await f.arrayBuffer());
      chunks.push(enc.encode(`--${boundary}\r\nContent-Type: ${f.type || 'application/octet-stream'}; name="${encWord(f.name)}"\r\nContent-Disposition: attachment; filename="${encWord(f.name)}"\r\nContent-Transfer-Encoding: base64\r\n\r\n`), enc.encode(b64(bytes).replace(/.{76}/g, '$&\r\n') + '\r\n'));
    }
    chunks.push(enc.encode(`--${boundary}--`));
    const raw = new Blob(chunks, { type: 'message/rfc822' });
    onProgress?.('Gönderiliyor…');
    const res = await gapi('/messages/send?uploadType=media', { method: 'POST', body: raw, headers: { 'Content-Type': 'message/rfc822' }, upload: true });
    return res;
  },
  async inbox() {
    const [r, inbox] = await Promise.all([gmail.list('INBOX'), gapi('/labels/INBOX')]);
    return { items: r.items.slice(0, 5), unread: inbox.messagesUnread };
  },
};

export const providers = [outlook, gmail];
export const connectedProviders = () => providers.filter(p => p.connected());
