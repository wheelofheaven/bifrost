/**
 * /ref/ passage page. Reads the address from the path (/ref/GEN-WOH-1:26),
 * ?r=, a bare query (?GEN-WOH-1:26) or the hash, and renders the unit:
 * translation, original, reference lines, notes and connections.
 * A citation ("Genesis 1:26") is resolved to its address first.
 */
(function () {
    'use strict';

    const R = window.WohRefs;
    const RTL = ['he', 'hbo', 'arc', 'ar', 'ara', 'arb', 'fa', 'fas', 'syr', 'sam', 'ave'];
    const LANG_NAMES = { en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', ja: '日本語', ko: '한국어', ru: 'Русский', zh: '简体中文', 'zh-Hant': '繁體中文', he: 'עברית' };

    function addressFromLocation() {
        const path = decodeURIComponent(location.pathname.replace(/^\/(?:[a-z]{2}(?:-Hant)?\/)?ref\/?/, '').replace(/\/$/, ''));
        if (path) return path;
        const q = new URLSearchParams(location.search);
        if (q.get('r') || q.get('q')) return q.get('r') || q.get('q');
        const bare = decodeURIComponent(location.search.replace(/^\?/, ''));
        if (bare && !bare.includes('=')) return bare;
        return decodeURIComponent(location.hash.replace(/^#/, ''));
    }

    function showError(message) {
        const err = document.getElementById('passage-go-error');
        err.textContent = message;
        err.hidden = false;
    }

    async function go(input, replace) {
        let ref = (input || '').trim().replace(/\s+/g, ' ');
        if (!ref) return;
        if (!/^[A-Z][A-Z0-9]*(?:-WOH)?-\S+$/.test(ref)) {
            const fromCite = await R.fromCitation(ref);
            if (!fromCite) { showError(`No passage found for “${ref}”.`); return; }
            ref = fromCite;
        }
        const data = await R.passage(ref);
        if (!data) { showError(`No passage found for “${ref}”.`); return; }
        const url = `/ref/${ref}${location.search.includes('lang=') ? location.search : ''}`;
        if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
        render(data);
    }

    function pickLang(unit) {
        const avail = Object.keys(unit.i18n || {});
        const q = new URLSearchParams(location.search).get('lang');
        if (q && avail.includes(q)) return q;
        const page = R.lang();
        if (avail.includes(page)) return page;
        for (const l of navigator.languages || []) {
            const base = l.startsWith('zh-TW') || l.startsWith('zh-HK') ? 'zh-Hant' : l.split('-')[0];
            if (avail.includes(base)) return base;
        }
        return avail.includes('en') ? 'en' : avail[0];
    }

    async function render(data) {
        const { unit, shard, ref } = data;
        const root = document.getElementById('passage-root');
        const bookTitle = R.title(shard.titles, 'en');
        const label = `${bookTitle} ${data.suffix}`;  // suffix = locator after the code
        document.getElementById('passage-title').textContent = label;
        document.title = `${label} — Wheel of Heaven`;
        const addr = document.getElementById('passage-address');
        addr.textContent = ref;
        addr.hidden = false;
        document.getElementById('passage-book').innerHTML =
            `<a href="/library/${R.esc(shard.book)}/">${R.esc(bookTitle)}</a>`;
        document.getElementById('passage-go-error').hidden = true;

        const lang = pickLang(unit);
        const langs = Object.keys(unit.i18n || {});
        const origLang = unit.text_lang || shard.originalLang || '';
        const rtl = RTL.includes(origLang);
        const context = `/library/${shard.book}/#${unit.anchor}`;
        const notes = typeof unit.notes === 'object' && unit.notes ? (unit.notes[lang] || unit.notes.en || '') : (unit.notes || '');
        const citation = `${label}, Wheel of Heaven. ${R.refUrl(ref, true)}`;

        root.innerHTML = `
            ${unit.i18n && unit.i18n[lang] ? `<blockquote class="passage__translation" lang="${R.esc(lang)}"${lang === 'he' ? ' dir="rtl"' : ''}>${R.line(unit.i18n[lang])}</blockquote>` : ''}
            ${langs.length > 1 ? `<nav class="passage__langs" aria-label="Translation language">${langs.map(l =>
                `<a class="passage__lang${l === lang ? ' is-current' : ''}" href="?lang=${l}" data-lang="${l}"${l === lang ? ' aria-current="true"' : ''}>${R.esc(LANG_NAMES[l] || l)}</a>`).join('')}</nav>` : ''}
            ${unit.rasm ? `<p class="passage__witness" lang="${R.esc(origLang)}" dir="rtl"><span class="passage__label" dir="ltr">Manuscript${unit.witness_primary ? `: ${R.esc(unit.witness_primary)}` : ''}</span>${R.esc(unit.rasm.replace(/ \| /g, ' '))}</p>` : ''}
            ${unit.original ? `<p class="passage__original" lang="${R.esc(origLang)}"${rtl ? ' dir="rtl"' : ''}>${R.esc(unit.original)}</p>` : ''}
            ${unit.translit ? `<p class="passage__translit">${R.esc(unit.translit)}</p>` : ''}
            ${(unit.references || []).map(r => `<p class="passage__reference"><span class="passage__label">${R.esc(r.label)}</span>${R.esc(r.text)}</p>`).join('')}
            <div class="passage__actions">
                <a class="passage__action passage__action--primary" href="${context}">Read in context</a>
                <button class="passage__action" type="button" data-copy="${R.esc(R.refUrl(ref, true))}">Copy link</button>
                <button class="passage__action" type="button" data-copy="${R.esc(citation)}">Copy citation</button>
            </div>
            ${notes ? `<section class="passage__section"><h2 class="passage__heading">Notes</h2><div class="passage__notes">${R.md(notes)}</div></section>` : ''}
            <section class="passage__section passage__section--connections" hidden><h2 class="passage__heading">Connections</h2><div class="passage-connections passage-connections--page"></div></section>
            <nav class="passage__pager" aria-label="Neighbouring passages">
                ${data.prev ? `<a class="passage__pager-link" rel="prev" href="/ref/${R.esc(data.prev.refId)}" data-ref="${R.esc(data.prev.refId)}">← ${R.esc(data.prev.refId)}</a>` : '<span></span>'}
                ${data.next ? `<a class="passage__pager-link" rel="next" href="/ref/${R.esc(data.next.refId)}" data-ref="${R.esc(data.next.refId)}">${R.esc(data.next.refId)} →</a>` : ''}
            </nav>
            <p class="passage__meta">${R.esc(shard.chapterTitle || '')}${shard.license ? ` · ${R.esc(shard.license)}` : ''}</p>`;

        root.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => R.copy(b.dataset.copy)));
        root.querySelectorAll('.passage__lang').forEach(a => a.addEventListener('click', e => {
            e.preventDefault();
            history.replaceState(null, '', `/ref/${ref}?lang=${a.dataset.lang}`);
            render(data);
        }));
        root.querySelectorAll('.passage__pager-link').forEach(a => a.addEventListener('click', e => {
            e.preventDefault();
            go(a.dataset.ref, false);
            window.scrollTo({ top: 0 });
        }));

        const doc = await R.connections(shard.book);
        const html = R.renderConnections(doc, ref, lang);
        if (html) {
            const sec = root.querySelector('.passage__section--connections');
            sec.querySelector('.passage-connections').innerHTML = html;
            sec.hidden = false;
        }
    }

    function init() {
        if (!R) return;
        document.getElementById('passage-go').addEventListener('submit', e => {
            e.preventDefault();
            go(document.getElementById('passage-go-input').value, false);
        });
        window.addEventListener('popstate', () => { const a = addressFromLocation(); if (a) go(a, true); });
        const address = addressFromLocation();
        if (address) go(address, true);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
