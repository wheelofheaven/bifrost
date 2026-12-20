/**
 * FAQ tools: search the questions, open or close all answers, and open the
 * answer a link points at (/faq/#what-is-the-working-hypothesis landed on a
 * closed question).
 */
(() => {
    const tools = document.querySelector("[data-faq-tools]");
    if (!tools) return;

    const items = Array.from(document.querySelectorAll(".faq__item"));
    const groups = Array.from(document.querySelectorAll(".faq__group"));
    const contents = document.querySelector(".faq__toc");
    const input = tools.querySelector("[data-faq-search]");
    const all = tools.querySelector("[data-faq-all]");
    const none = document.querySelector("[data-faq-none]");
    const openLabel = all.textContent.trim();

    const fold = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const index = items.map((item) => ({
        question: fold(item.querySelector(".faq__question").textContent),
        text: fold(item.textContent),
    }));

    function syncAll() {
        const shown = items.filter((item) => !item.hidden);
        const allOpen = shown.length > 0 && shown.every((item) => item.open);
        all.textContent = allOpen ? all.dataset.labelClose : openLabel;
        all.dataset.open = String(allOpen);
        all.hidden = shown.length === 0;
    }

    function search() {
        const words = fold(input.value).split(/\s+/).filter(Boolean);
        let hits = 0;
        items.forEach((item, i) => {
            const hit = words.every((word) => index[i].text.includes(word));
            item.hidden = !hit;
            if (hit) hits += 1;
        });
        groups.forEach((group) => {
            group.hidden = !group.querySelector(".faq__item:not([hidden])");
        });
        if (contents) contents.hidden = words.length > 0;
        none.hidden = hits > 0;
        syncAll();
    }

    function openTarget() {
        const id = decodeURIComponent(location.hash.slice(1));
        const target = id && document.getElementById(id);
        const item = target && target.closest(".faq__item");
        if (!item) return;
        if (item.hidden) {
            input.value = "";
            search();
        }
        item.open = true;
        item.scrollIntoView({ block: "start" });
    }

    input.addEventListener("input", search);
    input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !input.value) return;
        event.preventDefault();
        input.value = "";
        search();
    });
    all.addEventListener("click", () => {
        const open = all.dataset.open !== "true";
        items.forEach((item) => { if (!item.hidden) item.open = open; });
        syncAll();
    });
    items.forEach((item) => item.addEventListener("toggle", syncAll));
    window.addEventListener("hashchange", openTarget);

    tools.hidden = false;
    syncAll();
    openTarget();
})();
