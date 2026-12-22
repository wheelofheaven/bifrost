/**
 * The index of sources (/sources/): search, filters, order, and the rows.
 *
 * The rows come without their details; opening one fetches the source's own
 * page and shows its text and its "Cited by" list. Kind, order and "only
 * cited" are kept in the address, like the search term (section-filter.js),
 * so Back from a source returns to the same list. In A–Z order a bar of
 * letters stays in reach above the list.
 */
(function () {
    'use strict';

    const list = document.getElementById('sources-list');
    if (!list) return;
    const root = document.querySelector('.sources');
    const search = document.getElementById('sources-search');
    const medium = document.getElementById('sources-medium-filter');
    const sort = document.getElementById('sources-sort');
    const cited = document.getElementById('sources-cited-only');
    const none = document.getElementById('sources-no-results');
    const count = document.getElementById('sources-visible-count');

    // "c. 5th–4th c. BCE" → -450, "1991 (2nd ed. 1998)" → 1991, '' → null.
    function yearOf(text) {
        const before = /BC/i.test(text) || /^-/.test(text);
        const century = text.match(/(\d+)(?:st|nd|rd|th)(?:\s*[–-]\s*(\d+)(?:st|nd|rd|th))?\s*(?:c\.|cent)/i);
        if (century) {
            const n = (Number(century[1]) + Number(century[2] || century[1])) / 2;
            return before ? -(n * 100 - 50) : n * 100 - 50;
        }
        const year = text.match(/\d{3,4}/) || text.match(/\d{2}/);
        return year ? (before ? -Number(year[0]) : Number(year[0])) : null;
    }

    const rows = [...list.children].map((el, place) => {
        const date = el.querySelector('.source-card__date');
        return {
            el, place,
            letter: el.dataset.letter || '',
            note: el.querySelector('.source-card__note')?.textContent || '',
            title: el.querySelector('.source-card__title').textContent.trim(),
            byline: date.textContent.trim(),
            medium: el.dataset.medium || '',
            cited: Number(el.dataset.cited || 0),
            year: yearOf(date.lastElementChild.textContent),
        };
    });

    const orders = {
        '': (a, b) => a.place - b.place,
        cited: (a, b) => b.cited - a.cited || a.place - b.place,
        // Undated ones last, whichever way round.
        newest: (a, b) => (b.year ?? -Infinity) - (a.year ?? -Infinity) || a.place - b.place,
        oldest: (a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.place - b.place,
    };
    let order = '';

    // ---- Letters ------------------------------------------------------------
    const bar = document.getElementById('sources-letters');
    const letters = new Map();
    if (bar) {
        for (const letter of new Set(rows.map((r) => r.letter).filter(Boolean))) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'wiki-alphabet__link wiki-alphabet__link--active';
            button.textContent = letter;
            button.addEventListener('click', () => jump(letter));
            bar.append(button);
            letters.set(letter, button);
        }
    }

    function showLetters() {
        if (!bar) return;
        const seen = new Set(rows.filter((r) => !r.el.hidden).map((r) => r.letter));
        letters.forEach((button, letter) => { button.disabled = !seen.has(letter); });
        // Only the A–Z order has letters to jump to, and only a long list needs them.
        bar.hidden = Boolean(sort.value) || seen.size < 4;
        mark();
    }

    function jump(letter) {
        const row = rows.find((r) => r.letter === letter && !r.el.hidden);
        if (!row) return;
        // Rows off screen have an estimated height, and on a phone the site's bar
        // slides in or out: hold the row in place until both have settled, or
        // until the reader scrolls.
        const off = () => row.el.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 8;
        const end = performance.now() + 500;
        let held = true;
        const free = () => { held = false; };
        ['wheel', 'touchstart', 'keydown'].forEach((type) => window.addEventListener(type, free, { once: true, passive: true }));
        (function hold() {
            const top = off();
            if (Math.abs(top) > 1) window.scrollBy({ top, behavior: 'instant' });
            if (held && performance.now() < end) requestAnimationFrame(hold);
            else mark();
        })();
        row.el.querySelector('summary').focus({ preventScroll: true });
    }

    let current = null;
    function mark() {
        if (!bar || bar.hidden) return;
        const box = bar.getBoundingClientRect();
        const at = document.elementFromPoint(box.left + box.width / 2, box.bottom + 24)?.closest('.source-card');
        const button = at ? letters.get(at.dataset.letter) : null;
        if (button === current) return;
        current?.removeAttribute('aria-current');
        button?.setAttribute('aria-current', 'true');
        current = button || null;
        if (button) {
            const b = button.getBoundingClientRect();
            if (b.left < box.left || b.right > box.right) bar.scrollLeft += b.left - box.left - box.width / 2;
        }
    }
    let due = 0;
    window.addEventListener('scroll', () => {
        if (!due) due = requestAnimationFrame(() => { due = 0; mark(); });
    }, { passive: true });

    function apply() {
        const onlyCited = cited.getAttribute('aria-pressed') === 'true';
        let visible = 0;
        for (const row of rows) {
            const show = (!field || field.matches(row.title, row.byline, row.note)) &&
                (!medium.value || row.medium === medium.value) && (!onlyCited || row.cited > 0);
            if (row.el.hidden === show) row.el.hidden = !show;
            if (show) visible++;
        }
        if (sort.value !== order) {
            order = sort.value;
            list.append(...[...rows].sort(orders[order] || orders['']).map((r) => r.el));
        }
        if (count) count.textContent = visible === rows.length ? String(rows.length) : `${visible} / ${rows.length}`;
        none?.classList.toggle('hidden', visible > 0);
        showLetters();
    }

    function remember() {
        const url = new URL(location.href);
        const set = (key, value) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
        set('type', medium.value);
        set('sort', sort.value);
        set('cited', cited.getAttribute('aria-pressed') === 'true' ? '1' : '');
        if (url.href !== location.href) history.replaceState(history.state, '', url);
    }

    const start = new URLSearchParams(location.search);
    const pick = (select, value) => { if ([...select.options].some((o) => o.value === value)) select.value = value; };
    pick(medium, start.get('type') || '');
    pick(sort, start.get('sort') || '');
    cited.setAttribute('aria-pressed', String(start.get('cited') === '1'));

    const field = search && window.wohFilter(search, { root, onChange: apply });
    [medium, sort].forEach((el) => el.addEventListener('change', () => { apply(); remember(); }));
    cited.addEventListener('click', () => {
        cited.setAttribute('aria-pressed', String(cited.getAttribute('aria-pressed') !== 'true'));
        apply();
        remember();
    });
    // "Clear" on an empty result means everything, not only the words.
    root.querySelectorAll('.filter-actions [data-filter-clear]').forEach((b) => b.addEventListener('click', () => {
        medium.value = '';
        cited.setAttribute('aria-pressed', 'false');
        apply();
        remember();
    }));
    if (field) field.start(); else apply();

    // ---- Rows ---------------------------------------------------------------
    const pages = new Map();
    function load(url) {
        if (!pages.has(url)) {
            pages.set(url, fetch(url).then((r) => {
                if (!r.ok) throw new Error(String(r.status));
                return r.text();
            }).catch((e) => { pages.delete(url); throw e; }));
        }
        return pages.get(url);
    }

    // The toggle is only the chevron (<summary>); the record is shown below
    // the row's own lines, as a part of the row, and hidden when it closes.
    async function fill(details) {
        const row = details.closest('.source-card');
        const shown = row.querySelector('.source-card__body');
        if (shown) { shown.hidden = !details.open; return; }
        if (!details.open) return;
        const link = row.querySelector('.source-card__title-link');
        const body = document.createElement('div');
        body.className = 'source-card__body';
        body.id = `record-${link.pathname.split('/').filter(Boolean).pop()}`;
        details.querySelector('summary').setAttribute('aria-controls', body.id);
        body.setAttribute('aria-busy', 'true');
        row.append(body);
        try {
            const doc = new DOMParser().parseFromString(await load(link.href), 'text/html');
            doc.querySelectorAll('.source-page__content, .source-page__cited, .source-page__visit').forEach((part) => {
                part.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
                body.append(document.importNode(part, true));
            });
        } catch (e) { /* the link below is still there */ }
        body.removeAttribute('aria-busy');
        body.hidden = !details.open;
        const more = link.cloneNode(true);
        more.className = 'source-card__open';
        more.textContent = `${root.dataset.openLabel} →`;
        body.append(more);
    }

    list.addEventListener('toggle', (e) => { if (e.target.matches?.('.source-card__details')) fill(e.target); }, true);
    // The whole row opens and closes, except its links and the record itself.
    list.addEventListener('click', (e) => {
        const row = e.target.closest('.source-card');
        if (!row || e.target.closest('a, summary, .source-card__body') || getSelection().toString()) return;
        const details = row.querySelector('.source-card__details');
        details.open = !details.open;
    });
    // Start loading when a hand reaches for the row.
    list.addEventListener('pointerdown', (e) => {
        const row = e.target.closest('.source-card');
        if (row && !e.target.closest('a, .source-card__body')) load(row.querySelector('.source-card__title-link').href).catch(() => {});
    }, { passive: true });
})();
