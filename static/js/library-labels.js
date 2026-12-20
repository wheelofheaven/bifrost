/**
 * Labels of the reader's own tools (notes, bookmarks, connections).
 *
 * The scripts are written in English and the English words are the keys.
 * On a translated page templates/library-book.html prints the table of that
 * language, from data/reader-labels.json, before the scripts; a word that is
 * not in it stays English.
 */
window.wohLabel = function (text, n) {
    const label = (window.__readerLabels && window.__readerLabels[text]) || text;
    return n === undefined ? label : label.replace('{n}', n);
};

/* The words repeated on every verse are printed in English and replaced here:
   nearly all of them sit in closed popovers, and printing them translated
   would mean a table lookup per verse at build time. */
(function () {
    'use strict';
    if (!window.__readerLabels) return;
    const L = window.wohLabel;
    const each = (selector, fn) => document.querySelectorAll(selector).forEach(fn);

    each('.library-book__commentary-link', el => {
        el.title = L('Open notes');
        el.setAttribute('aria-label', L('Open notes'));
    });
    each('.library-book__commentary-popover', el => {
        const ref = el.querySelector('.library-book__commentary-popover-ref');
        const verse = ref && ref.textContent.replace(/^\s*Verse\s+/, '').trim();
        if (ref) ref.textContent = L('Verse {n}', verse);
        el.querySelector('.library-book__commentary-popover-title').textContent = L('Verse notes');
        el.querySelector('.library-book__commentary-popover-close').setAttribute('aria-label', L('Close notes'));
        el.setAttribute('aria-label', L('Verse notes') + ' · ' + L('Verse {n}', verse));
    });
    each('.library-book__community-notes-title', el => { el.textContent = L('Community notes'); });
    each('.library-book__para-reference', el => el.setAttribute('aria-label', L('Reference translation')));
    each('.library-book__paragraph summary', el => {
        if (el.textContent.trim() === 'French source') el.textContent = L('French source');
    });
})();
