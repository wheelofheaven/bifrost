/**
 * Library Search - find in this book, and go to a verse
 *
 * The field sits in the Read section of the book's sidebar (library-book.html).
 * Words are found as they are typed; "1:5" followed by Enter goes to the verse.
 * Matches are painted with the CSS Custom Highlight API, so the text itself is
 * never touched; browsers without it still get the marked verse and the bar.
 */

const LibrarySearch = (function() {
    'use strict';

    const MIN_LENGTH = 2;
    const REFERENCE = /^(?:[\w-]+[\s-])?(\d+)\s*[:：.,]\s*(\d+)$/;

    let input, clearBtn, bar, count, status;
    let paragraphs = [];
    let results = [];
    let current = -1;

    function init() {
        input = document.getElementById('library-book-search');
        bar = document.getElementById('library-search-bar');
        if (input && bar) {
            paragraphs = Array.from(document.querySelectorAll('.library-book__paragraph'));
            clearBtn = document.getElementById('library-search-clear');
            count = bar.querySelector('.library-search__count');
            status = document.getElementById('library-search-status');

            let timer = 0;
            input.addEventListener('input', () => {
                clearTimeout(timer);
                clearBtn.hidden = !input.value;
                timer = setTimeout(() => search(input.value), 250);
            });
            input.addEventListener('keydown', e => {
                if (e.key === 'Escape') {
                    e.stopPropagation();
                    clear();
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const ref = input.value.trim().match(REFERENCE);
                    if (ref) goToReference(Number(ref[1]), Number(ref[2]));
                    else go(e.shiftKey ? -1 : 1);
                }
            });
            clearBtn.addEventListener('click', () => { clear(); input.focus(); });
            bar.querySelector('[data-find="prev"]').addEventListener('click', () => go(-1));
            bar.querySelector('[data-find="next"]').addEventListener('click', () => go(1));
            bar.querySelector('[data-find="clear"]').addEventListener('click', clear);
            // The interlinear line is searched only while it is shown.
            new MutationObserver(() => { if (results.length) search(input.value, true); })
                .observe(document.querySelector('.library-book'), { attributeFilter: ['class'] });
        }

        // Canonical references in the address: #TBWTT-1:5, #GEN-WOH-1:5
        const hash = decodeURIComponent(window.location.hash.slice(1)).match(/^[\w-]+-(\d+):(\d+)$/);
        if (hash) setTimeout(() => goToReference(Number(hash[1]), Number(hash[2])), 500);
    }

    // Lower case without accents and points, one character for each character
    // of the text, so that a position in one is a position in the other.
    function fold(text) {
        let out = '';
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c < '\u0080') { out += c.toLowerCase(); continue; }
            if (/\p{M}/u.test(c)) { out += '\u0000'; continue; }
            if (c === '\u2019' || c === '\u2018') { out += "'"; continue; }
            if (c === '\u00a0') { out += ' '; continue; }
            out += (c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()[0]) || c;
        }
        return out;
    }

    const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    function rangesIn(element, pattern) {
        const nodes = [];
        let text = '';
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT,
            node => node.parentElement.closest('button, .library-book__cuneiform-badge')
                ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
        while (walker.nextNode()) {
            nodes.push([text.length, walker.currentNode]);
            text += walker.currentNode.data;
        }
        const at = offset => {
            let i = nodes.length - 1;
            while (nodes[i][0] > offset) i--;
            return [nodes[i][1], offset - nodes[i][0]];
        };
        return Array.from(fold(text).matchAll(pattern), match => {
            const range = new Range();
            range.setStart(...at(match.index));
            const [node, offset] = at(match.index + match[0].length - 1);
            range.setEnd(node, offset + 1);
            return range;
        });
    }

    // `stay` refreshes the matches without moving the page.
    function search(query, stay) {
        query = query.trim();
        results = [];
        current = -1;
        const words = fold(query).replaceAll('\u0000', '');
        if (words.length >= MIN_LENGTH && !REFERENCE.test(query)) {
            const pattern = new RegExp(
                words.split(/\s+/).map(word => Array.from(word, escape).join('\u0000*')).join('[\\s\u0000]+'), 'g');
            const root = document.querySelector('.library-book');
            const layers = ['.library-book__para-translation'];
            if (root.classList.contains('library-book--interlinear')) layers.push('.library-book__para-original');
            if (root.classList.contains('library-book--show-reference')) layers.push('.library-book__para-reference');
            paragraphs.forEach(paragraph => {
                paragraph.querySelectorAll(layers.join()).forEach(layer => {
                    rangesIn(layer, pattern).forEach(range => results.push({ paragraph, range }));
                });
            });
            status.textContent = results.length ? '' : status.dataset.none;
        } else {
            status.textContent = '';
        }
        paint();
        if (results.length) {
            // Start from where the reader is, not from the top of the book.
            const here = results.findIndex(r => r.paragraph.getBoundingClientRect().bottom > 0);
            show(here < 0 ? 0 : here, stay);
        }
    }

    function paint() {
        bar.hidden = !results.length;
        if (!window.Highlight || !CSS.highlights) return;
        if (results.length) CSS.highlights.set('library-search', new Highlight(...results.map(r => r.range)));
        else CSS.highlights.delete('library-search');
        CSS.highlights.delete('library-search-current');
    }

    function show(index, stay) {
        results[current]?.paragraph.classList.remove('library-book__paragraph--found');
        document.querySelectorAll('.library-book__paragraph--found')
            .forEach(p => p.classList.remove('library-book__paragraph--found'));
        current = index;
        const { paragraph, range } = results[current];
        paragraph.classList.add('library-book__paragraph--found');
        count.textContent = `${current + 1} / ${results.length}`;
        if (window.Highlight && CSS.highlights) {
            const highlight = new Highlight(range);
            highlight.priority = 1;
            CSS.highlights.set('library-search-current', highlight);
        }
        if (!stay) paragraph.scrollIntoView({ block: 'center' });
    }

    function go(step) {
        if (results.length) show((current + step + results.length) % results.length);
    }

    function clear() {
        if (!input) return;
        input.value = '';
        clearBtn.hidden = true;
        search('');
        document.querySelectorAll('.library-book__paragraph--found')
            .forEach(p => p.classList.remove('library-book__paragraph--found'));
    }

    function goToReference(chapter, verse) {
        const target = document.getElementById(`c${chapter}p${verse}`)
            || document.querySelector(`.library-book__paragraph[data-ref-id$="-${chapter}:${verse}"]`);
        if (!target) {
            if (status) status.textContent = status.dataset.none;
            return;
        }
        if (input) { clear(); input.blur(); }
        window.selectParagraph(target.id);
        target.scrollIntoView({ block: 'center' });
    }

    return { init, search, goToReference, next: () => go(1), previous: () => go(-1), clear };
})();

document.addEventListener('DOMContentLoaded', () => LibrarySearch.init());

window.LibrarySearch = LibrarySearch;
