/**
 * Footer link groups fold on phones.
 *
 * The footer stacks eight link lists under their headings; on a phone that
 * is more than four screens. Up to 768px each heading gets a toggle button and
 * its list starts closed (styled in sass/layout/_footer.scss under
 * .footer--folds). The project description above them is clamped to three
 * lines and opens the same way. Without this script everything stays open.
 */
(() => {
    const footer = document.querySelector(".footer");
    if (!footer) return;
    const titles = [...footer.querySelectorAll(".footer__col-title")].filter(
        (title) => title.nextElementSibling && title.nextElementSibling.tagName === "UL",
    );
    if (!titles.length) return;
    const intro = footer.querySelector(".footer__col--brand .footer__muted");

    const phone = window.matchMedia("(max-width: 768px)");

    // A button inside each heading, not a heading turned into a button: the
    // heading stays a heading for those who move through a page by them.
    function toggle(event) {
        const button = event.currentTarget;
        const open = button.getAttribute("aria-expanded") !== "true";
        button.setAttribute("aria-expanded", String(open));
        button.parentElement.classList.toggle("footer__col-title--open", open);
    }

    function openIntro() {
        intro.classList.toggle("footer__muted--open");
    }

    function apply() {
        footer.classList.toggle("footer--folds", phone.matches);
        // The description gets no role: as a button its spoken name would
        // be the whole paragraph. The clamp is visual only, so assistive
        // technology reads the full text either way.
        if (intro) {
            if (phone.matches) intro.addEventListener("click", openIntro);
            else intro.removeEventListener("click", openIntro);
        }
        titles.forEach((title, index) => {
            const button = title.querySelector(":scope > .footer__fold");
            if (phone.matches && !button) {
                const list = title.nextElementSibling;
                if (!list.id) list.id = "footer-group-" + index;
                const fold = document.createElement("button");
                fold.type = "button";
                fold.className = "footer__fold";
                fold.setAttribute("aria-controls", list.id);
                fold.setAttribute("aria-expanded", String(title.classList.contains("footer__col-title--open")));
                fold.append(...title.childNodes);
                fold.addEventListener("click", toggle);
                title.append(fold);
            } else if (!phone.matches && button) {
                title.append(...button.childNodes);
                button.remove();
            }
        });
    }

    apply();
    phone.addEventListener("change", apply);
})();
