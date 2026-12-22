#!/usr/bin/env node
/**
 * Bundle JS files using esbuild
 *
 * Creates optimized bundles for different page types:
 * - core.bundle.js: Common scripts for all pages
 * - library.bundle.js: Library-specific scripts
 *
 * Vendor files (already minified) are concatenated separately to avoid
 * esbuild's module detection interfering with their UMD patterns.
 */

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const { buildSectionIcons } = require('./section-icons');

const JS_DIR = path.join(__dirname, '../static/js');
const OUT_DIR = path.join(__dirname, '../static/js/dist');

// Bundle configurations
// Files prefixed with 'vendor/' are treated specially - concatenated without module wrapping
const bundles = {
  // Loaded on every page (deferred). Tiny stub for search loads the
  // real search bundle on first interaction — see search-loader.js.
  'core.bundle.js': [
    // Generated from data/icons.json — see scripts/section-icons.js. Must
    // precede reading-list.js/continue-reading.js, which read the map it
    // puts on the window when they render a section chip.
    'section-icons.js',
    'navbar.js',
    'navbar-mobile-toggle.js',
    'search-loader.js',
    'reading-list.js',
    // page-progress records where the reader got to on long-form pages;
    // continue-reading reads what it writes. Order between them is not
    // load-bearing (they share only localStorage and a document event),
    // but reading them in write-then-read order matches the data flow.
    'page-progress.js',
    // continue-reading must follow reading-list: it mounts its groups
    // into the panel that reading-list.js builds.
    'continue-reading.js',
    // notification-stack must precede pwa.js so the controller is on
    // the window before pwa.js wires its install/update card actions.
    'notification-stack.js',
    'pwa.js',
    'toc-scroll-spy.js',
    'to-top.js',
    // Hides the floating buttons while the page scrolls down.
    'fab-tuck.js',
    'print.js',
    'reader-fab.js',
    'back-fab.js',
    'prefetch.js',
    'listen-button.js',
    'category-rail.js',
    'cite-copy.js',
    // One shared note for the inline {% claim %} markers.
    'claim-notes.js',
    // Footnotes and citations shown beside their markers.
    'note-peek.js',
    // Wide tables and code blocks that scroll get a place in the tab order.
    'scroll-regions.js',
    'toc-compact.js',
    // Long article and dispatch summaries open folded.
    'summary-fold.js',
    // Question search, open/close all and deep links on /faq/.
    'faq.js',
    // Places the labels of the small graphs so that none overlap.
    'graph-labels.js',
    // The footer's rainbow strip as a WebGL aurora; builds nothing until
    // the footer nears the viewport.
    'footer-aurora.js',
    // Folds the footer's link lists under their headings on phones.
    'footer-fold.js',
    // Tiny stub: injects webmcp.bundle.js only when a model context exists.
    'webmcp-loader.js',
  ],
  // Lazy-loaded by search-loader.js on first focus/click/⌘+/ chord.
  'search.bundle.js': [
    'search.js',
  ],
  // Loaded by webmcp-loader.js only in agentic browsers (and readiness
  // scanners) — registers the site's tools with document.modelContext.
  'webmcp.bundle.js': [
    'webmcp.js',
  ],
  // Genesis four-lens reader (/genesis/N/) only — loaded by
  // templates/genesis-chapter.html.
  'genesis.bundle.js': [
    'genesis-lens.js',
  ],
  'library.bundle.js': [
    'library-labels.js',
    'library-storage.js',
    'library-reader.js',
    'library-search.js',
    'library-study-tools.js',
    // Passage addresses + the connections panel (scripts/build_connections.py).
    'passage-refs.js',
    'library-connections.js',
  ],
  // The /ref/ passage page — templates/ref-page.html.
  'passage.bundle.js': [
    'passage-refs.js',
    'ref-page.js',
  ],
};

async function bundle() {
  // Refresh the generated section-icon map before anything reads it.
  buildSectionIcons();

  // Ensure output directory exists
  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }

  const isWatch = process.argv.includes('--watch');
  const results = [];

  for (const [outputFile, inputFiles] of Object.entries(bundles)) {
    // Separate vendor files from regular files
    const vendorFiles = inputFiles.filter(f => f.startsWith('vendor/'));
    const regularFiles = inputFiles.filter(f => !f.startsWith('vendor/'));

    // Read vendor files as-is (already minified, keep UMD pattern intact)
    const vendorContents = vendorFiles
      .map(file => {
        const filePath = path.join(JS_DIR, file);
        if (!fs.existsSync(filePath)) {
          console.warn(`Warning: ${file} not found, skipping`);
          return '';
        }
        return fs.readFileSync(filePath, 'utf8');
      })
      .filter(Boolean)
      .join('\n');

    // Read and concatenate regular files for esbuild processing
    const regularContents = regularFiles
      .map(file => {
        const filePath = path.join(JS_DIR, file);
        if (!fs.existsSync(filePath)) {
          console.warn(`Warning: ${file} not found, skipping`);
          return '';
        }
        return fs.readFileSync(filePath, 'utf8');
      })
      .filter(Boolean)
      .join('\n\n');

    let minifiedRegular = '';

    if (regularContents) {
      // Write temporary entry file for regular scripts
      const entryFile = path.join(OUT_DIR, `_entry_${outputFile}`);
      fs.writeFileSync(entryFile, regularContents);

      try {
        const result = await esbuild.build({
          entryPoints: [entryFile],
          bundle: false,
          minify: true,
          sourcemap: false,
          write: false,  // Don't write to file, we'll handle that
          target: ['es2020'],
          format: 'iife',
        });

        minifiedRegular = result.outputFiles[0].text;

        // Clean up temp file
        fs.unlinkSync(entryFile);

      } catch (error) {
        console.error(`Failed to bundle ${outputFile}:`, error);
        process.exit(1);
      }
    }

    // Combine vendor (as-is) + minified regular scripts
    const finalContent = [vendorContents, minifiedRegular]
      .filter(Boolean)
      .join('\n');

    // Write final bundle
    const outputPath = path.join(OUT_DIR, outputFile);
    fs.writeFileSync(outputPath, finalContent);

    // Calculate stats
    const stats = fs.statSync(outputPath);
    const originalSize = inputFiles.reduce((sum, file) => {
      const filePath = path.join(JS_DIR, file);
      return sum + (fs.existsSync(filePath) ? fs.statSync(filePath).size : 0);
    }, 0);

    results.push({
      name: outputFile,
      files: inputFiles.length,
      original: originalSize,
      minified: stats.size,
      reduction: Math.round((1 - stats.size / originalSize) * 100),
    });
  }

  // Print summary
  console.log('\n📦 Bundle Summary\n');
  console.log('Bundle                  Files   Original    Minified    Reduction');
  console.log('─'.repeat(70));

  let totalOriginal = 0;
  let totalMinified = 0;

  for (const r of results) {
    totalOriginal += r.original;
    totalMinified += r.minified;
    console.log(
      `${r.name.padEnd(22)} ${String(r.files).padStart(5)}   ` +
      `${(r.original / 1024).toFixed(1).padStart(8)} KB  ` +
      `${(r.minified / 1024).toFixed(1).padStart(8)} KB  ` +
      `${String(r.reduction).padStart(8)}%`
    );
  }

  console.log('─'.repeat(70));
  console.log(
    `${'Total'.padEnd(22)} ${String(results.reduce((s, r) => s + r.files, 0)).padStart(5)}   ` +
    `${(totalOriginal / 1024).toFixed(1).padStart(8)} KB  ` +
    `${(totalMinified / 1024).toFixed(1).padStart(8)} KB  ` +
    `${String(Math.round((1 - totalMinified / totalOriginal) * 100)).padStart(8)}%`
  );
  console.log('\n✅ Bundles written to static/js/dist/\n');

  if (isWatch) {
    console.log('Watching for changes...');
  }
}

bundle().catch(console.error);
