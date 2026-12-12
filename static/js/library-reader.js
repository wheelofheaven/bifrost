/**
 * Library Reader - Reading experience enhancements
 *
 * Features:
 * - Font size adjustment (small, medium, large, x-large)
 * - Theme selection (light, sepia, dark)
 * - View mode (translation only, original only, side-by-side)
 * - Reading progress tracking
 * - Keyboard navigation
 * - Reference URL handling
 *
 * Requires: library-storage.js
 */

const LibraryReader = (function() {
    'use strict';

    // Configuration
    //
    // fontSizes is set as an *inline* --reader-font-size on the
    // .library-book__content element, which overrides any CSS default.
    // Keep these values in sync with the SCSS defaults in
    // pages/_library.scss (the [data-font-size="..."] selectors) so the
    // two paths agree.
    const CONFIG = {
        fontSizes: {
            small: '0.9375rem',
            medium: '1.125rem',
            large: '1.25rem',
            'x-large': '1.375rem'
        },
        themes: ['light', 'sepia', 'dark'],
        // Only two view modes now. The legacy 'original' / 'side-by-side'
        // entries were collapsed into a single 'interlinear' affordance —
        // any stored preference using those legacy values is normalised
        // to 'interlinear' below.
        viewModes: ['translation', 'interlinear'],
        progressSaveInterval: 3000, // ms
        scrollDebounceDelay: 150
    };

    // State
    let state = {
        bookSlug: null,
        bookCode: null,
        currentChapter: 1,
        currentParagraph: 1,
        totalChapters: 1,
        isInitialized: false,
        progressSaveTimeout: null
    };

    // DOM elements cache
    let elements = {};

    /**
     * Initialize the reader
     */
    function init(options = {}) {
        if (state.isInitialized) return;

        // Get book info from data attributes or options
        const bookContainer = document.querySelector('.library-book');
        if (!bookContainer) {
            console.log('[LibraryReader] Not on a book page, skipping init');
            return;
        }

        state.bookSlug = options.bookSlug || bookContainer.dataset.bookSlug || getBookSlugFromUrl();
        state.bookCode = options.bookCode || bookContainer.dataset.bookCode || '';
        state.totalChapters = document.querySelectorAll('.library-book__chapter').length;

        // Cache DOM elements
        cacheElements();

        // Apply stored preferences
        applyStoredPreferences();

        // Set up event listeners
        setupEventListeners();

        // Guard for the search-FAB "back to top" flash (see restoreProgress)
        installSearchFabFlashGuard();

        // Handle deep linking
        handleDeepLink();

        // Restore reading progress
        restoreProgress();

        // Add to reading history. The ref recorded here is the load-time
        // position; scheduleProgressSave() refreshes it as the reader moves.
        if (window.LibraryStorage) {
            window.LibraryStorage.addToHistory(state.bookSlug, getBookTitle(), getCurrentRef());
        }

        state.isInitialized = true;
        console.log('[LibraryReader] Initialized for:', state.bookSlug);
    }

    /**
     * Get book slug from current URL
     */
    function getBookSlugFromUrl() {
        const path = window.location.pathname;
        const match = path.match(/\/library\/([^/]+)/);
        return match ? match[1] : '';
    }

    /**
     * Cache DOM elements for performance
     */
    function cacheElements() {
        elements = {
            container: document.querySelector('.library-book'),
            content: document.querySelector('.library-book__content'),
            chapters: document.querySelectorAll('.library-book__chapter'),
            paragraphs: document.querySelectorAll('.library-book__paragraph'),
            tocItems: document.querySelectorAll('.library-book__toc-item'),
            chapterProgress: document.getElementById('chapter-progress'),
            paragraphProgress: document.getElementById('paragraph-progress'),
            currentChapterDisplay: document.getElementById('current-chapter-display'),
            settingsBtn: document.getElementById('reader-settings-btn'),
            settingsPanel: document.getElementById('reader-settings-panel')
        };
    }

    /**
     * Apply stored preferences from localStorage
     */
    function applyStoredPreferences() {
        if (!window.LibraryStorage) return;

        const prefs = window.LibraryStorage.getPreferences();

        // Apply font size
        setFontSize(prefs.fontSize, false);

        // Apply reader theme
        setReaderTheme(prefs.theme, false);

        // Interlinear visibility is restored by library-book.html, the
        // single owner of that state; the retired viewMode pref must not
        // switch it on or off here.
    }

    /**
     * Set font size for reading content
     */
    function setFontSize(size, save = true) {
        if (!CONFIG.fontSizes[size]) return;

        const content = elements.content || document.querySelector('.library-book__content');
        if (content) {
            content.style.setProperty('--reader-font-size', CONFIG.fontSizes[size]);
            content.dataset.fontSize = size;
        }

        // Update button states
        document.querySelectorAll('[data-font-size]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.fontSize === size);
        });

        if (save && window.LibraryStorage) {
            window.LibraryStorage.setPreference('fontSize', size);
        }
    }

    /**
     * Set reader theme (light, sepia, dark)
     */
    function setReaderTheme(theme, save = true) {
        const container = elements.container || document.querySelector('.library-book');
        if (!container) return;

        // Remove existing theme classes
        CONFIG.themes.forEach(t => container.classList.remove(`library-book--theme-${t}`));

        // Apply new theme (or inherit from system if 'auto')
        if (theme !== 'auto') {
            container.classList.add(`library-book--theme-${theme}`);
        }

        container.dataset.readerTheme = theme;

        // Update button states
        document.querySelectorAll('[data-reader-theme]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.readerTheme === theme);
        });

        if (save && window.LibraryStorage) {
            window.LibraryStorage.setPreference('theme', theme);
        }
    }

    /**
     * Set view mode (translation, interlinear).
     *
     * Legacy stored prefs ('original' / 'side-by-side') are coerced to
     * 'interlinear' since both visually showed the original alongside.
     */
    function setViewMode(mode, save = true) {
        if (mode === 'original' || mode === 'side-by-side') mode = 'interlinear';

        const root = document.querySelector('.library-book');
        if (root) {
            root.classList.toggle('library-book--interlinear', mode === 'interlinear');
        }

        const toggle = document.getElementById('interlinear-toggle');
        if (toggle) {
            const active = mode === 'interlinear';
            toggle.classList.toggle('library-book__btn--active', active);
            toggle.setAttribute('aria-pressed', String(active));
        }

        if (save && window.LibraryStorage) {
            window.LibraryStorage.setPreference('viewMode', mode);
        }
    }

    /**
     * Toggle between view modes
     */
    function cycleViewMode() {
        const prefs = window.LibraryStorage ? window.LibraryStorage.getPreferences() : { viewMode: 'translation' };
        const currentIndex = CONFIG.viewModes.indexOf(prefs.viewMode);
        const nextIndex = (currentIndex + 1) % CONFIG.viewModes.length;
        setViewMode(CONFIG.viewModes[nextIndex]);
    }

    /**
     * Set up event listeners
     */
    function setupEventListeners() {
        // Scroll tracking for progress
        let scrollTimeout;
        window.addEventListener('scroll', () => {
            clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(() => {
                updateCurrentPosition();
                scheduleProgressSave();
            }, CONFIG.scrollDebounceDelay);
        }, { passive: true });

        // Keyboard shortcuts
        document.addEventListener('keydown', handleKeyboard);

        // Settings panel toggle
        if (elements.settingsBtn) {
            elements.settingsBtn.addEventListener('click', toggleSettingsPanel);
        }

        // Font size buttons
        document.querySelectorAll('[data-font-size]').forEach(btn => {
            btn.addEventListener('click', () => setFontSize(btn.dataset.fontSize));
        });

        // Theme buttons
        document.querySelectorAll('[data-reader-theme]').forEach(btn => {
            btn.addEventListener('click', () => setReaderTheme(btn.dataset.readerTheme));
        });

        // Paragraph click for selection
        elements.paragraphs.forEach(para => {
            para.addEventListener('click', () => {
                selectParagraph(para.id);
            });
        });
    }

    /**
     * Handle keyboard shortcuts
     */
    function handleKeyboard(e) {
        // Ignore if in input field
        if (e.target.matches('input, textarea, select')) return;

        switch (e.key) {
            case 'j': // Next paragraph
                navigateParagraph(1);
                break;
            case 'k': // Previous paragraph
                navigateParagraph(-1);
                break;
            case 'n': // Next chapter
                navigateChapter(1);
                break;
            case 'p': // Previous chapter
                navigateChapter(-1);
                break;
            case 'b': // Toggle bookmark
                toggleCurrentBookmark();
                break;
            case 'o': // Toggle interlinear (translation + original)
            case 's': // Backward-compat alias from the old split shortcut
                toggleInterlinear();
                break;
            case '/': // Focus search
                e.preventDefault();
                focusSearch();
                break;
            case 'Escape':
                closeAllPanels();
                break;
            case '?': // Show keyboard shortcuts
                if (e.shiftKey) {
                    showKeyboardShortcuts();
                }
                break;
        }
    }

    /**
     * Navigate paragraphs
     */
    function navigateParagraph(direction) {
        const paragraphs = Array.from(elements.paragraphs);
        const current = document.querySelector('.library-book__paragraph--selected');
        let currentIndex = current ? paragraphs.indexOf(current) : -1;

        let newIndex = currentIndex + direction;
        if (newIndex < 0) newIndex = 0;
        if (newIndex >= paragraphs.length) newIndex = paragraphs.length - 1;

        if (paragraphs[newIndex]) {
            selectParagraph(paragraphs[newIndex].id);
            paragraphs[newIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }

    /**
     * Navigate chapters
     */
    function navigateChapter(direction) {
        const newChapter = state.currentChapter + direction;
        if (newChapter >= 1 && newChapter <= state.totalChapters) {
            scrollToChapter(newChapter);
        }
    }

    /**
     * Select a paragraph
     */
    // An address a merged quotation absorbed (#c5p6 inside the unit shown
    // 5–6) is a zero-size anchor inside that unit: resolve it to the unit.
    function paragraphFor(id) {
        const el = id && document.getElementById(id);
        return el ? (el.closest('.library-book__paragraph') || el) : null;
    }

    function selectParagraph(paragraphId) {
        // Remove previous selection
        elements.paragraphs.forEach(p => p.classList.remove('library-book__paragraph--selected'));

        // Select new paragraph
        const para = paragraphFor(paragraphId);
        if (para) paragraphId = para.id;
        if (para) {
            para.classList.add('library-book__paragraph--selected');

            // Update URL
            const newUrl = window.location.pathname + '#' + paragraphId;
            history.replaceState(null, null, newUrl);

            // Schedule progress save
            scheduleProgressSave();
        }
    }

    /**
     * Scroll to specific chapter
     */
    function scrollToChapter(chapterNumber) {
        const chapter = document.getElementById('chapter-' + chapterNumber);
        if (chapter) {
            chapter.scrollIntoView({ behavior: 'smooth', block: 'start' });
            state.currentChapter = chapterNumber;
            updateProgressDisplay();
        }
    }

    /**
     * Update current reading position based on scroll
     */
    function updateCurrentPosition() {
        const scrollPos = window.scrollY + 300;

        // Find current chapter
        elements.chapters.forEach(chapter => {
            const rect = chapter.getBoundingClientRect();
            const top = rect.top + window.scrollY;
            const bottom = top + rect.height;

            if (scrollPos >= top && scrollPos < bottom) {
                const chapterNum = parseInt(chapter.id.replace('chapter-', ''));
                if (chapterNum !== state.currentChapter) {
                    state.currentChapter = chapterNum;
                    updateProgressDisplay();
                    updateTocHighlight();
                }
            }
        });

        // Find current paragraph
        elements.paragraphs.forEach(para => {
            const rect = para.getBoundingClientRect();
            const top = rect.top + window.scrollY;
            const bottom = top + rect.height;

            if (scrollPos >= top && scrollPos < bottom) {
                const match = para.id.match(/^c(\d+)p(\d+)$/);
                if (match) {
                    state.currentParagraph = parseInt(match[2]);
                    updateProgressDisplay();
                }
            }
        });
    }

    /**
     * Update progress display UI
     */
    function updateProgressDisplay() {
        if (elements.chapterProgress) {
            elements.chapterProgress.textContent = `Chapter ${state.currentChapter}`;
        }

        if (elements.paragraphProgress) {
            const chapter = document.getElementById(`chapter-${state.currentChapter}`);
            const totalInChapter = chapter ?
                chapter.querySelectorAll('.library-book__paragraph').length : 0;
            elements.paragraphProgress.textContent = `${state.currentParagraph}/${totalInChapter}`;
        }

        if (elements.currentChapterDisplay) {
            elements.currentChapterDisplay.textContent =
                `Chapter ${state.currentChapter} of ${state.totalChapters}`;
        }
    }

    /**
     * Update ToC highlight
     */
    function updateTocHighlight() {
        elements.tocItems.forEach(item => {
            const itemChapter = parseInt(item.dataset.chapter);
            item.classList.toggle('library-book__toc-item--active',
                itemChapter === state.currentChapter);
        });
    }

    /**
     * Get current reference ID
     */
    function getCurrentRef() {
        return `${state.bookCode}-${state.currentChapter}:${state.currentParagraph}`;
    }

    /**
     * Display title for the current book, falling back to the slug.
     */
    function getBookTitle() {
        const el = document.querySelector('.library-book__title');
        const fromDom = (el?.textContent || '').trim();
        return fromDom || elements.container?.dataset.bookTitle || state.bookSlug;
    }

    /**
     * Schedule progress save (debounced)
     */
    function scheduleProgressSave() {
        if (!window.LibraryStorage) return;

        clearTimeout(state.progressSaveTimeout);
        state.progressSaveTimeout = setTimeout(() => {
            // The mobile note editor pins the book body; window.scrollY is
            // temporarily zero and must not overwrite the reading position.
            if (document.body.classList.contains('study-note-open')) return;
            const prefs = window.LibraryStorage.getPreferences();
            if (prefs.autoSaveProgress) {
                const ref = getCurrentRef();
                const title = getBookTitle();
                window.LibraryStorage.updateProgress(state.bookSlug, {
                    chapter: state.currentChapter,
                    paragraph: state.currentParagraph,
                    refId: ref,
                    scrollPosition: window.scrollY,
                    // Carried so surfaces outside the library bundle (the
                    // Continue panel) can label and localize the entry
                    // without loading the book page first.
                    bookTitle: title,
                    lang: document.documentElement.lang || 'en'
                });
                // Keep history's lastRefId in step with where the reader
                // actually is; it was previously frozen at the load-time
                // position, which is always chapter 1, paragraph 1.
                window.LibraryStorage.addToHistory(state.bookSlug, title, ref);
            }
        }, CONFIG.progressSaveInterval);
    }

    /**
     * Restore reading progress
     */
    function restoreProgress() {
        if (!window.LibraryStorage) return;

        const progress = window.LibraryStorage.getProgress(state.bookSlug);
        if (progress && progress.chapter && progress.paragraph && !window.location.hash) {
            resumeReadingPosition(progress);
        }
    }

    /**
     * Resume reading without a blocking prompt: jump straight to the saved
     * paragraph and select/highlight it. The "start over" affordance is the
     * existing to-top control — on desktop the to-top button appears once
     * we're scrolled down; on mobile the search FAB briefly morphs into a
     * to-top caret (flashSearchFabToTop) before fading back to search.
     */
    function resumeReadingPosition(progress) {
        const para = paragraphFor(`c${progress.chapter}p${progress.paragraph}`);
        if (!para) return;
        const paraId = para.id;

        // Instant jump — not a long smooth-scroll from the top on load.
        para.scrollIntoView({ block: 'center' });
        selectParagraph(paraId);
        flashSearchFabToTop();
    }

    // ── Transient "back to top" flash on the mobile search FAB ──────────
    let searchFabFlashing = false;
    let searchFabFlashTimer = null;
    let searchFabPrevLabel = null;

    function flashSearchFabToTop() {
        const fab = document.querySelector('.search-fab');
        if (!fab) return;
        searchFabFlashing = true;
        fab.setAttribute('data-flash', 'to-top');
        // Borrow the localized "back to top" label from the to-top button.
        const topBtn = document.getElementById('toTopBtn');
        searchFabPrevLabel = fab.getAttribute('aria-label');
        fab.setAttribute(
            'aria-label',
            (topBtn && topBtn.getAttribute('aria-label')) || 'Back to top'
        );
        clearTimeout(searchFabFlashTimer);
        // Long enough to notice after the page settles into the resumed spot.
        searchFabFlashTimer = setTimeout(endSearchFabFlash, 4500);
    }

    function endSearchFabFlash() {
        searchFabFlashing = false;
        clearTimeout(searchFabFlashTimer);
        const fab = document.querySelector('.search-fab');
        if (!fab) return;
        fab.removeAttribute('data-flash');
        if (searchFabPrevLabel !== null) {
            fab.setAttribute('aria-label', searchFabPrevLabel);
            searchFabPrevLabel = null;
        }
    }

    // Capture-phase guard: while the search FAB shows the "back to top"
    // caret, a tap scrolls up instead of opening search. Capture beats the
    // button's own (bubble) search-focus handler wired in navbar.html.
    function installSearchFabFlashGuard() {
        document.addEventListener('click', (e) => {
            if (!searchFabFlashing) return;
            const fab = e.target.closest && e.target.closest('.search-fab');
            if (!fab) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            endSearchFabFlash();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }, true);
    }

    /**
     * Handle deep linking (hash URLs)
     */
    function handleDeepLink() {
        const hash = window.location.hash.substring(1);
        if (!hash) return;

        // Canonical reference format: TBWTT-1:5 or direct ID: c1p5
        if (hash.includes('-') && hash.includes(':')) {
            // Canonical format
            const match = hash.match(/^(\w+)-(\d+):(\d+)$/);
            if (match) {
                const [, code, chapter, para] = match;
                const paraId = `c${chapter}p${para}`;
                setTimeout(() => {
                    const element = paragraphFor(paraId);
                    if (element) {
                        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        selectParagraph(element.id);
                    }
                }, 300);
            }
        } else if (hash.match(/^c\d+p[0-9A-Za-z-]+$/)) {
            // Direct paragraph ID
            setTimeout(() => {
                const element = paragraphFor(hash);
                if (element) {
                    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    selectParagraph(element.id);
                }
            }, 300);
        } else if (hash.startsWith('chapter-')) {
            // Chapter anchor
            const chapterNum = parseInt(hash.replace('chapter-', ''));
            setTimeout(() => scrollToChapter(chapterNum), 300);
        }
    }

    /**
     * Toggle bookmark for current paragraph
     */
    function toggleCurrentBookmark() {
        if (!window.LibraryStorage) return;

        const selected = document.querySelector('.library-book__paragraph--selected');
        if (!selected) return;

        const refId = getCurrentRef();
        if (window.LibraryStorage.isBookmarked(state.bookSlug, refId)) {
            window.LibraryStorage.removeBookmark(state.bookSlug, refId);
            selected.classList.remove('library-book__paragraph--bookmarked');
            showToast('Bookmark removed');
        } else {
            window.LibraryStorage.addBookmark(state.bookSlug, refId);
            selected.classList.add('library-book__paragraph--bookmarked');
            showToast('Bookmark added');
        }
    }

    /**
     * Toggle between translation-only and interlinear (translation +
     * original stacked). Replaces the old toggleOriginal /
     * toggleSideBySide pair.
     */
    function toggleInterlinear() {
        if (typeof window.toggleInterlinear === 'function') window.toggleInterlinear();
    }

    /**
     * Focus search input
     */
    function focusSearch() {
        const search = document.getElementById('library-search') ||
                       document.getElementById('book-search');
        if (search) {
            search.focus();
        }
    }

    /**
     * Close all open panels
     */
    function closeAllPanels() {
        // Close settings panel
        if (elements.settingsPanel) {
            elements.settingsPanel.classList.add('hidden');
        }

        // Deselect paragraph
        elements.paragraphs.forEach(p => p.classList.remove('library-book__paragraph--selected'));
    }

    /**
     * Toggle settings panel
     */
    function toggleSettingsPanel() {
        if (elements.settingsPanel) {
            elements.settingsPanel.classList.toggle('hidden');
        }
    }

    /**
     * Show keyboard shortcuts modal
     */
    function showKeyboardShortcuts() {
        const modal = document.createElement('div');
        modal.className = 'library-reader__shortcuts-modal';
        modal.innerHTML = `
            <div class="library-reader__shortcuts-content">
                <h3>Keyboard Shortcuts</h3>
                <ul>
                    <li><kbd>j</kbd> / <kbd>k</kbd> - Next / Previous paragraph</li>
                    <li><kbd>n</kbd> / <kbd>p</kbd> - Next / Previous chapter</li>
                    <li><kbd>b</kbd> - Toggle bookmark</li>
                    <li><kbd>o</kbd> - Toggle original text</li>
                    <li><kbd>s</kbd> - Toggle side-by-side view</li>
                    <li><kbd>/</kbd> - Focus search</li>
                    <li><kbd>Esc</kbd> - Close panels</li>
                    <li><kbd>?</kbd> - Show this help</li>
                </ul>
                <button class="library-reader__shortcuts-close">Close</button>
            </div>
        `;

        modal.addEventListener('click', (e) => {
            if (e.target === modal || e.target.matches('.library-reader__shortcuts-close')) {
                modal.remove();
            }
        });

        document.body.appendChild(modal);
    }

    /**
     * Show toast notification
     */
    function showToast(message, duration = 2000) {
        const existing = document.querySelector('.library-reader__toast');
        if (existing) existing.remove();

        const toast = document.createElement('div');
        toast.className = 'library-reader__toast';
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => toast.classList.add('library-reader__toast--visible'), 10);
        setTimeout(() => {
            toast.classList.remove('library-reader__toast--visible');
            setTimeout(() => toast.remove(), 300);
        }, duration);
    }

    // Public API
    return {
        init,
        setFontSize,
        setReaderTheme,
        setViewMode,
        cycleViewMode,
        selectParagraph,
        scrollToChapter,
        toggleCurrentBookmark,
        showToast,
        getCurrentRef,
        getState: () => ({ ...state })
    };
})();

// Auto-initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    LibraryReader.init();
});

// Make available globally
window.LibraryReader = LibraryReader;
