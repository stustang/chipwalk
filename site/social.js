// Sharing, likes and the analytics hook, shared by the game and the leaderboard page.
// Share buttons are plain links to each network's share page: no third-party scripts or trackers.
(function () {
  const API = 'https://api.chipwalk.com';
  const SITE = 'https://chipwalk.com';
  const LIKED_KEY = 'chipwalk/liked';
  const enc = encodeURIComponent;

  // Every share and like click goes through here; Google Analytics hooks in via window.gtag.
  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) {}
  }

  const NETWORKS = [
    ['LinkedIn', (t, u) => `https://www.linkedin.com/sharing/share-offsite/?url=${enc(u)}`],
    ['X', (t, u) => `https://x.com/intent/post?text=${enc(t)}&url=${enc(u)}`],
    ['Facebook', (t, u) => `https://www.facebook.com/sharer/sharer.php?u=${enc(u)}`],
    ['Reddit', (t, u) => `https://www.reddit.com/submit?url=${enc(u)}&title=${enc(t)}`],
    ['Bluesky', (t, u) => `https://bsky.app/intent/compose?text=${enc(t + ' ' + u)}`],
    ['WhatsApp', (t, u) => `https://wa.me/?text=${enc(t + ' ' + u)}`],
    ['Email', (t, u) => `mailto:?subject=${enc('Chipwalk')}&body=${enc(t + '\n\n' + u)}`],
  ];

  const css = `
.cw-dialog { border: 0; padding: 0; border-radius: 18px; background: var(--panel); color: var(--ink);
  width: min(380px, calc(100vw - 32px)); box-shadow: 0 12px 40px rgb(20 24 33 / .25); }
.cw-dialog::backdrop { background: rgb(10 12 16 / .45); backdrop-filter: blur(2px); }
.cw-share { padding: 24px; display: flex; flex-direction: column; gap: 14px; font-family: var(--display); }
.cw-share h2 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
.cw-share .cw-text { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); background: var(--bg); border-radius: 10px; padding: 10px 12px; }
.cw-share .cw-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.cw-share a, .cw-share button { font: 600 12px var(--display); color: var(--ink); background: transparent; text-decoration: none;
  display: flex; justify-content: center; align-items: center;
  border: 1px solid var(--exit-off); border-radius: 999px; padding: 9px 12px; cursor: pointer; }
.cw-share a:hover, .cw-share button:hover { border-color: var(--ink); }
.cw-share .cw-primary { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.cw-share .cw-row { display: flex; gap: 8px; }
.cw-share .cw-row > * { flex: 1; }
.cw-share .cw-msg { min-height: 16px; font-size: 12px; color: var(--muted); margin: 0; }
.cw-like[aria-pressed="true"] { color: var(--player); border-color: var(--player); }
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  let dialog = null;
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'cw-dialog';
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    document.body.appendChild(dialog);
    return dialog;
  }

  // Opens the share dialog. opts: { title, text, url, kind } where kind labels the event ('game' or 'score').
  function share(opts) {
    const o = Object.assign({ title: 'Share Chipwalk', text: 'Chipwalk: 100 small grid puzzles for short breaks. Free, no sign-up.', url: SITE, kind: 'game' }, opts);
    const d = ensureDialog();
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    d.innerHTML = `<div class="cw-share">
      <h2>${esc(o.title)}</h2>
      <p class="cw-text">${esc(o.text)} ${esc(o.url)}</p>
      ${navigator.share ? '<button type="button" class="cw-primary" data-native>Share…</button>' : ''}
      <div class="cw-grid">${NETWORKS.map(([name, make]) =>
        `<a href="${esc(make(o.text, o.url))}" target="_blank" rel="noopener" data-net="${name}">${name}</a>`).join('')}
        <button type="button" data-copy>Copy link</button></div>
      <p class="cw-msg" data-msg aria-live="polite"></p>
      <div class="cw-row"><button type="button" data-close>Close</button></div>
    </div>`;
    d.querySelectorAll('[data-net]').forEach((a) => a.addEventListener('click', () => track('share', { method: a.dataset.net, content_type: o.kind })));
    d.querySelector('[data-close]').onclick = () => d.close();
    d.querySelector('[data-copy]').onclick = () => {
      const msg = d.querySelector('[data-msg]');
      const text = `${o.text} ${o.url}`;
      track('share', { method: 'Copy link', content_type: o.kind });
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
        .then(() => { msg.textContent = 'Copied. Paste it anywhere.'; })
        .catch(() => { msg.textContent = text; });
    };
    const native = d.querySelector('[data-native]');
    if (native) native.onclick = () => {
      navigator.share({ title: 'Chipwalk', text: o.text, url: o.url })
        .then(() => track('share', { method: 'Native', content_type: o.kind }))
        .catch(() => {});
    };
    if (!d.open) d.showModal();
    track('share_open', { content_type: o.kind });
  }

  const isOpen = () => !!(dialog && dialog.open);

  // Turns a button into the like counter: "♥ 1.2K". One like per browser.
  function bindLike(btn) {
    const fmt = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
    let count = null;
    let liked = false;
    try { liked = localStorage.getItem(LIKED_KEY) === '1'; } catch (e) {}
    btn.classList.add('cw-like');
    const render = () => {
      btn.setAttribute('aria-pressed', String(liked));
      btn.setAttribute('aria-label', `${liked ? 'You liked Chipwalk' : 'Like Chipwalk'}${count === null ? '' : `, ${count} likes`}`);
      btn.textContent = `♥ ${count === null ? 'Like' : fmt.format(count)}`;
    };
    render();
    fetch(`${API}/likes`, { signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { count = d.likes; render(); } }).catch(() => {});
    btn.addEventListener('click', () => {
      if (liked) return;
      liked = true; if (count !== null) count++; render();
      try { localStorage.setItem(LIKED_KEY, '1'); } catch (e) {}
      track('like');
      fetch(`${API}/likes`, { method: 'POST', signal: AbortSignal.timeout(5000) })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { count = d.likes; render(); } }).catch(() => {});
    });
  }

  window.ChipwalkSocial = { share, isOpen, bindLike, track, SITE };
})();
