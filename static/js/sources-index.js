/**
 * The index of sources (/sources/): search, filters, order, and the rows.
 *
 * The rows come without their details; opening one fetches the source's own
 * page and shows its text and its "Cited by" list. Kind, order and "only
 * cited" are kept in the address, like the search term (section-filter.js),
 * so Back from a source returns to the same list.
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

    function apply() {
        const onlyCited = cited.getAttribute('aria-pressed') === 'true';
        let visible = 0;
        for (const row of rows) {
            const show = (!field || field.matches(row.title, row.byline)) &&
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

    async function fill(details) {
        if (details.querySelector('.source-card__body')) return;
        const body = document.createElement('div');
        body.className = 'source-card__body';
        body.setAttribute('aria-busy', 'true');
        details.append(body);
        const link = details.querySelector('.source-card__title-link');
        try {
            const doc = new DOMParser().parseFromString(await load(link.href), 'text/html');
            doc.querySelectorAll('.source-page__content, .source-page__cited, .source-page__visit').forEach((part) => {
                part.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
                body.append(document.importNode(part, true));
            });
        } catch (e) { /* the link below is still there */ }
        body.removeAttribute('aria-busy');
        const more = link.cloneNode(true);
        more.className = 'source-card__open';
        more.textContent = `${root.dataset.openLabel} →`;
        body.append(more);
    }

    list.addEventListener('toggle', (e) => { if (e.target.open) fill(e.target); }, true);
    // Start loading when a hand reaches for the row.
    list.addEventListener('pointerdown', (e) => {
        const row = e.target.closest('.source-card__summary');
        if (row && !e.target.closest('a')) load(row.querySelector('a').href).catch(() => {});
    }, { passive: true });
})();
