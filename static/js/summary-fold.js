/**
 * Long page summaries open folded.
 *
 * Articles and dispatches carry summaries of up to 2,500 characters, set as
 * the lede: on a phone two screens of large type before the first sentence.
 * The opening lines show and a button reveals the rest. The full text is in
 * the page either way, and without JavaScript nothing is folded: the clamp
 * hangs on the `summary-fold--on` class set here.
 */
(() => {
    const button = document.querySelector("[data-summary-more]");
    const summary = button && document.getElementById(button.getAttribute("aria-controls"));
    if (!summary) return;

    const more = button.textContent.trim();
    const less = button.dataset.labelLess || more;

    function set(open) {
        summary.classList.toggle("summary-fold--on", !open);
        button.setAttribute("aria-expanded", String(open));
        button.textContent = open ? less : more;
    }

    // On a wide window the text may fit: no button then.
    function fits() {
        const text = summary.querySelector("p") || summary;
        return text.scrollHeight <= text.clientHeight + 4;
    }

    set(false);
    function measure() {
        if (button.getAttribute("aria-expanded") === "true") return;
        button.hidden = fits();
    }
    measure();
    window.addEventListener("resize", measure, { passive: true });

    button.addEventListener("click", () => {
        const open = button.getAttribute("aria-expanded") !== "true";
        set(open);
        if (!open && summary.getBoundingClientRect().top < 0) {
            summary.scrollIntoView({ block: "center" });
        }
    });

    // Find-in-page and text links can land inside the folded part.
    summary.addEventListener("focusin", () => set(true));
})();
