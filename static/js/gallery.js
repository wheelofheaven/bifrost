/*
 * Gallery page — category filter + image viewer.
 * Reads everything from the tile data attributes rendered by gallery.html,
 * so there's no second data source to keep in sync.
 *
 * Address: ?show=<category> for the filter, #<image name> for the image in
 * the viewer, so both can be shared and Back closes the viewer.
 */
(function () {
  "use strict";
  var root = document.querySelector("[data-gallery]");
  if (!root) return;

  // ---- Category filter ----------------------------------------------------
  var chips = Array.prototype.slice.call(root.querySelectorAll(".gallery__chip"));
  var items = Array.prototype.slice.call(root.querySelectorAll(".gallery__item"));

  function applyFilter(cat) {
    items.forEach(function (li) {
      li.hidden = cat !== "all" && li.getAttribute("data-category") !== cat;
    });
    chips.forEach(function (c) {
      var active = c.getAttribute("data-filter") === cat;
      c.classList.toggle("is-active", active);
      c.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      var cat = chip.getAttribute("data-filter");
      applyFilter(cat);
      var url = new URL(location.href);
      if (cat === "all") url.searchParams.delete("show"); else url.searchParams.set("show", cat);
      history.replaceState(history.state, "", url);
    });
  });

  var wanted = new URLSearchParams(location.search).get("show");
  if (chips.some(function (c) { return c.getAttribute("data-filter") === wanted; })) applyFilter(wanted);

  // ---- Viewer -------------------------------------------------------------
  var lb = document.getElementById("galleryLightbox");
  if (!lb) return;
  // Next to the page, not in it: everything else goes inert while it is open.
  document.body.appendChild(lb);
  var lbAvif = document.getElementById("galleryLbAvif");
  var lbWebp = document.getElementById("galleryLbWebp");
  var lbImg = document.getElementById("galleryLbImg");
  var lbCaption = document.getElementById("galleryLbTitle");
  var lbUsed = document.getElementById("galleryLbUsed");
  var lbCount = document.getElementById("galleryLbCount");
  var current = null; // the tile being shown
  var pushed = false; // did opening it add an entry to the history?
  var behind = [];
  var hiding = 0;

  function tiles() {
    return items.filter(function (li) { return !li.hidden; })
      .map(function (li) { return li.querySelector(".gallery__tile"); });
  }

  function named(hash) {
    var name = "";
    try { name = decodeURIComponent(hash.replace(/^#/, "")); } catch (_) {}
    return name && items.map(function (li) { return li.querySelector(".gallery__tile"); })
      .find(function (t) { return t.getAttribute("data-name") === name; }) || null;
  }

  function show(tile) {
    current = tile;
    // Cinematic renders are jpg-only (no avif/webp full), so drop the empty
    // <source>s and let the <img> fallback (data-full-src) carry them.
    var fullAvif = tile.getAttribute("data-full") || "";
    var fullWebp = tile.getAttribute("data-full-webp") || "";
    var fullSrc = tile.getAttribute("data-full-src") || fullWebp;
    lb.classList.add("is-loading");
    if (fullAvif) { lbAvif.setAttribute("srcset", fullAvif); } else { lbAvif.removeAttribute("srcset"); }
    if (fullWebp) { lbWebp.setAttribute("srcset", fullWebp); } else { lbWebp.removeAttribute("srcset"); }
    lbImg.setAttribute("alt", tile.getAttribute("data-alt") || "");
    lbImg.setAttribute("src", fullSrc);
    if (lbImg.complete && lbImg.naturalWidth) lb.classList.remove("is-loading");

    var caption = tile.getAttribute("data-caption") || "";
    lbCaption.textContent = caption || tile.getAttribute("data-alt") || "";
    lbCaption.hidden = !caption;

    // "Appears on" links.
    var used = [];
    try { used = JSON.parse(tile.getAttribute("data-used") || "[]"); } catch (_) {}
    lbUsed.innerHTML = "";
    lbUsed.hidden = !used.length;
    if (used.length) {
      var label = document.createElement("span");
      label.className = "gallery__lightbox-used-label";
      label.textContent = used.length === 1 ? "Appears on" : "Appears on " + used.length + " pages";
      lbUsed.appendChild(label);
      var wrap = document.createElement("span");
      wrap.className = "gallery__lightbox-used-links";
      used.forEach(function (u) {
        var a = document.createElement("a");
        a.href = u.url;
        a.textContent = u.title;
        wrap.appendChild(a);
      });
      lbUsed.appendChild(wrap);
    }

    var all = tiles();
    var at = all.indexOf(tile);
    lbCount.textContent = (at + 1) + " / " + all.length;
    // The neighbours, so that stepping through does not wait.
    [at + 1, at - 1].forEach(function (i) {
      var t = all[(i + all.length) % all.length];
      var src = t && t !== tile && (t.getAttribute("data-full") || t.getAttribute("data-full-src"));
      if (src) new Image().src = src;
    });
  }

  function open(tile) {
    // A shared address may name an image that the filter hides.
    if (tile.closest(".gallery__item").hidden) applyFilter("all");
    show(tile);
    if (!lb.hidden && lb.classList.contains("is-open")) return;
    window.clearTimeout(hiding);
    lb.hidden = false;
    document.body.classList.add("gallery-lightbox-open");
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el !== lb && !el.inert && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName)) { el.inert = true; behind.push(el); }
    });
    lb.querySelector(".gallery__lightbox-close").focus({ preventScroll: true });
    requestAnimationFrame(function () { lb.classList.add("is-open"); });
  }

  function hide() {
    if (lb.hidden || !lb.classList.contains("is-open") && !behind.length) return;
    lb.classList.remove("is-open");
    document.body.classList.remove("gallery-lightbox-open");
    behind.forEach(function (el) { el.inert = false; });
    behind = [];
    hiding = window.setTimeout(function () { lb.hidden = true; }, 200);
    // Back to the image that was shown last, which may be far from the first.
    if (current) {
      current.focus({ preventScroll: true });
      var box = current.getBoundingClientRect();
      if (box.top < 80 || box.bottom > window.innerHeight) current.scrollIntoView({ block: "center" });
    }
  }

  function close() {
    if (pushed) { history.back(); return; } // popstate hides it
    history.replaceState(history.state, "", location.pathname + location.search);
    hide();
  }

  function address(tile) {
    return location.pathname + location.search + "#" + encodeURIComponent(tile.getAttribute("data-name"));
  }

  function step(by) {
    var all = tiles();
    if (all.length < 2) return;
    show(all[(all.indexOf(current) + by + all.length) % all.length]);
    history.replaceState(history.state, "", address(current));
  }

  items.forEach(function (li) {
    var tile = li.querySelector(".gallery__tile");
    tile.addEventListener("click", function () {
      history.pushState({ gallery: true }, "", address(tile));
      pushed = true;
      open(tile);
    });
  });

  window.addEventListener("popstate", function () {
    var tile = named(location.hash);
    pushed = !!(tile && history.state && history.state.gallery);
    if (tile) open(tile); else hide();
  });

  lbImg.addEventListener("load", function () { lb.classList.remove("is-loading"); });
  lbImg.addEventListener("error", function () { lb.classList.remove("is-loading"); });

  lb.addEventListener("click", function (e) {
    if (e.target.closest("[data-lb-close]")) close();
    var arrow = e.target.closest("[data-lb-step]");
    if (arrow) step(Number(arrow.getAttribute("data-lb-step")));
  });

  document.addEventListener("keydown", function (e) {
    if (lb.hidden || !behind.length) return;
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.altKey || e.ctrlKey || e.metaKey) return;
    else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "Tab") {
      var stops = Array.prototype.slice.call(lb.querySelectorAll("button, a[href]"));
      var i = stops.indexOf(document.activeElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    }
  });

  // A sideways swipe steps, a downward one closes. Pinch and a zoomed-in
  // page are left alone.
  var from = null;
  lb.addEventListener("touchstart", function (e) {
    var zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
    from = e.touches.length === 1 && !zoomed ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  lb.addEventListener("touchend", function (e) {
    if (!from || e.touches.length) return;
    var dx = e.changedTouches[0].clientX - from.x;
    var dy = e.changedTouches[0].clientY - from.y;
    from = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
    else if (dy > 90 && dy > 1.5 * Math.abs(dx)) close();
  }, { passive: true });

  var first = named(location.hash);
  if (first) open(first);
})();
