/**
 * Footnotes and citations, read where they stand.
 *
 * A marker ([a], [3]) links to its entry at the end of the page. With a mouse
 * or the keyboard the entry shows beside the marker, and a click still goes
 * there; on a touch screen the first tap shows it, with a link to the list.
 * One element for the page, in the dress of the claim note
 * (claim-notes.js, sass/components/_claim-inline.scss).
 *
 * The same note can be referred to more than once, so the way back from the
 * list returns to the marker the reader came from, not to the first one.
 */
(function () {
    'use strict';

    const MARKER = '.wiki-cite__link, .wiki-cite__text, .wiki-footnote__link';
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    const small = window.matchMedia('(max-width: 600px)');
    let note = null;
    let current = null;
    let origin = null;
    let timer = 0;

    const targetOf = (link) => {
        const href = link.getAttribute('href') || '';
        return href.startsWith('#') ? document.getElementById(decodeURIComponent(href.slice(1))) : null;
    };
    // What the author wrote at this very citation (chapter, page, why), which
    // says more than the entry in the list. *Titles* are in Markdown italics.
    const said = new WeakMap();
    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    // A source cited twice gives two markers one id (cite.html cannot know
    // which use comes first). The first keeps it, as the target of the plain
    // link back; the others get -2, -3, ...
    const uses = new Map();
    document.querySelectorAll('[id^="citeref-"], [id^="fnref-"]').forEach((el) => {
        const n = (uses.get(el.id) || 0) + 1;
        uses.set(el.id, n);
        if (n > 1) el.id = `${el.id}-${n}`;
    });

    function build() {
        note = document.createElement('div');
        note.className = 'claim-note claim-note--peek';
        note.id = 'note-peek';
        note.setAttribute('role', 'note');
        note.hidden = true;
        document.body.appendChild(note);
        note.addEventListener('pointerenter', () => clearTimeout(timer));
        note.addEventListener('pointerleave', () => { if (canHover.matches) later(close); });
        note.addEventListener('click', (e) => {
            if (!e.target.closest('.claim-note__go')) return;
            origin = current;
            close();
        });
    }

    function later(fn) {
        clearTimeout(timer);
        timer = setTimeout(fn, 180);
    }

    function place(marker) {
        const docked = small.matches;
        note.classList.toggle('claim-note--docked', docked);
        note.style.left = note.style.top = '';
        if (docked) return;
        const r = marker.getBoundingClientRect();
        const w = note.offsetWidth;
        let top = r.bottom + 8;
        if (top + note.offsetHeight > window.innerHeight - 16) top = Math.max(16, r.top - note.offsetHeight - 8);
        note.style.left = Math.max(16, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 16)) + 'px';
        note.style.top = top + 'px';
    }

    function open(marker) {
        if (current === marker) return true;
        const entry = targetOf(marker);
        const own = said.get(marker);
        if (!entry && !own) return false;
        if (!note) build();
        if (current) current.removeAttribute('aria-describedby');

        const label = document.createElement('p');
        label.className = 'claim-note__label';
        label.textContent = marker.textContent.trim();
        const body = document.createElement('div');
        body.className = 'claim-note__desc';
        if (own) {
            body.innerHTML = esc(own).replace(/\*([^*]+)\*/g, '<em>$1</em>');
        } else {
            const copy = entry.cloneNode(true);
            copy.querySelectorAll('[class*="backlink"]').forEach((el) => el.remove());
            copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
            body.append(...copy.childNodes);
        }
        note.replaceChildren(label, body);

        // The source itself, and the place in the list.
        const links = document.createElement('p');
        links.className = 'claim-note__links';
        const source = own && entry?.querySelector('a[class*="reference-link"], a[class*="source-link"]');
        if (source) {
            const a = source.cloneNode(true);
            a.removeAttribute('class');
            links.append(a);
        }
        const heading = entry?.closest('section')?.querySelector('h2, h3')?.textContent.trim();
        if (heading) {
            const go = document.createElement('a');
            go.className = 'claim-note__go';
            go.href = marker.getAttribute('href');
            go.textContent = `${heading} ↓`;
            links.append(go);
        } else if (marker.href) {
            const go = document.createElement('a');
            go.href = marker.href;
            go.textContent = `${document.querySelector('.navbar a[href*="/sources/"]')?.textContent.trim() || marker.textContent} →`;
            links.append(go);
        }
        if (links.childNodes.length) note.append(links);

        note.hidden = false;
        current = marker;
        marker.setAttribute('aria-describedby', note.id);
        place(marker);
        requestAnimationFrame(() => note.classList.add('claim-note--open'));
        return true;
    }

    function close() {
        clearTimeout(timer);
        if (!current) return;
        note.classList.remove('claim-note--open');
        note.hidden = true;
        current.removeAttribute('aria-describedby');
        current = null;
    }

    // The native tooltip would lie over the preview.
    document.querySelectorAll(MARKER).forEach((link) => {
        if (link.title && link.closest('.wiki-cite')) said.set(link, link.title);
        if (link.title || targetOf(link)) link.removeAttribute('title');
        if (!link.href && said.has(link)) { link.tabIndex = 0; link.setAttribute('role', 'button'); }
    });

    document.addEventListener('pointerover', (e) => {
        if (!canHover.matches || e.pointerType === 'touch') return;
        const marker = e.target.closest?.(MARKER);
        if (marker) later(() => open(marker));
    });
    document.addEventListener('pointerout', (e) => {
        if (!canHover.matches || !e.target.closest?.(MARKER)) return;
        if (note && note.contains(e.relatedTarget)) return;
        later(close);
    });
    document.addEventListener('focusin', (e) => {
        const marker = e.target.closest?.(MARKER);
        if (marker && marker.matches(':focus-visible')) open(marker);
        else if (current && !note.contains(e.target)) close();
    });

    document.addEventListener('click', (e) => {
        const marker = e.target.closest?.(MARKER);
        if (marker) {
            if (!canHover.matches && current !== marker && open(marker)) e.preventDefault();
            else if (marker.hash && targetOf(marker)) { origin = marker; close(); }
            else if (!marker.href) open(marker);
            return;
        }
        const back = e.target.closest?.('a[href^="#fnref-"], a[href^="#citeref-"]');
        if (back && origin?.isConnected && back.closest('li')?.contains(targetOf(origin))) {
            e.preventDefault();
            origin.scrollIntoView({ block: 'center' });
            origin.focus({ preventScroll: true });
            close();
            return;
        }
        if (current && !note.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    window.addEventListener('scroll', () => {
        if (current && !note.classList.contains('claim-note--docked')) close();
    }, { passive: true });
})();
