/**
 * Wide tables and code blocks scroll sideways inside their own box on a
 * phone (mixin mobile-table-scroll, pre { overflow-x: auto }). A box that
 * scrolls must be reachable with the keyboard, or its hidden columns are
 * out of reach: give it a place in the tab order while, and only while,
 * it is wider than its room.
 */
(function () {
    'use strict';

    const boxes = [...document.querySelectorAll('main table, main pre')];
    if (!boxes.length) return;

    function check() {
        for (const box of boxes) {
            const wide = box.scrollWidth > box.clientWidth + 1 && getComputedStyle(box).overflowX !== 'visible';
            if (wide && !box.hasAttribute('tabindex')) {
                box.tabIndex = 0;
                box.dataset.scrollRegion = '';
            } else if (!wide && box.dataset.scrollRegion !== undefined) {
                box.removeAttribute('tabindex');
                delete box.dataset.scrollRegion;
            }
        }
    }

    let due = 0;
    const later = () => { if (!due) due = requestAnimationFrame(() => { due = 0; check(); }); };
    if ('ResizeObserver' in window) {
        const watch = new ResizeObserver(later);
        boxes.forEach((box) => watch.observe(box));
    } else {
        window.addEventListener('resize', later, { passive: true });
    }
    check();
})();
