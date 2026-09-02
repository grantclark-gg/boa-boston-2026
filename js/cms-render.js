// Renders the Webflow CMS collections exported to data/cms/*.json into the
// static markup, replacing the dead w-dyn-list templates left by the
// Webflow export. Must finish before the swiper/filter init scripts run,
// so it exposes window.__cmsReady for them to await.
window.__cmsReady = (async function renderCms() {
  const DATA_BASE = "data/cms";

  async function loadJson(file) {
    const res = await fetch(`${DATA_BASE}/${file}`);
    if (!res.ok) throw new Error(`Failed to load ${file}: ${res.status}`);
    return res.json();
  }

  function img(field) {
    return field && field.url ? field.url : null;
  }

  function setImg(el, field, fallbackAlt) {
    if (!el) return;
    const url = img(field);
    if (url) el.src = url;
    el.alt = (field && field.alt) || fallbackAlt || "";
    el.classList.remove("w-dyn-bind-empty");
  }

  function setText(el, value) {
    if (!el) return;
    el.textContent = value || "";
    el.classList.remove("w-dyn-bind-empty");
  }

  function setHtml(el, value) {
    if (!el) return;
    el.innerHTML = value || "";
    el.classList.remove("w-dyn-bind-empty");
  }

  function hideEmptyState(listEl) {
    const empty = listEl.querySelector(":scope > .w-dyn-empty");
    if (empty) empty.style.display = "none";
  }

  function formatMoney(amount, currency) {
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency || "USD",
        maximumFractionDigits: 0,
      }).format(amount);
    } catch {
      return `${currency || ""} ${Math.round(amount)}`.trim();
    }
  }

  // Replaces the embedded GivenGain donation-progress iframe with real
  // fetched totals (data/cms/givengain-totals.json). Falls back to leaving
  // the iframe untouched if no total was fetched for this project.
  function renderProgress(container, projectId, totalsByProjectId, name) {
    const embedWrap = container && container.querySelector(".w-embed.w-iframe");
    const total = projectId && totalsByProjectId.get(String(projectId));
    if (!embedWrap || !total) return;

    const pct = total.target > 0 ? Math.min(100, (total.amountRaised / total.target) * 100) : 0;

    const wrap = document.createElement("div");
    wrap.className = "gg-progress";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", `Donation progress for ${name || ""}`);
    wrap.style.cssText = "margin: 8px 0;";

    const bar = document.createElement("div");
    bar.style.cssText = "background: rgba(0,0,0,0.08); border-radius: 999px; height: 8px; overflow: hidden;";
    const fill = document.createElement("div");
    fill.style.cssText = `background: currentColor; height: 100%; width: ${pct}%;`;
    bar.appendChild(fill);

    const text = document.createElement("div");
    text.style.cssText = "font-size: 0.85em; margin-top: 6px;";
    text.textContent = `${formatMoney(total.amountRaised, total.currency)} raised of ${formatMoney(total.target, total.currency)} goal`;

    wrap.appendChild(bar);
    wrap.appendChild(text);
    embedWrap.replaceWith(wrap);
  }

  // ---- Donations carousel -------------------------------------------------
  function renderDonations(items, totalsByProjectId) {
    const list = document.querySelector(".donation_block_wrapper .w-dyn-list");
    const itemsWrap = list && list.querySelector(".w-dyn-items");
    const template = itemsWrap && itemsWrap.querySelector(".donation-collection-item");
    if (!list || !itemsWrap || !template || !items.length) return;

    const built = items.map((item) => {
      const f = item.fieldData;
      const node = template.cloneNode(true);

      const videoIframe = node.querySelector(".video_embed iframe");
      if (videoIframe && f["vimeo-id"]) {
        videoIframe.src = `https://player.vimeo.com/video/${f["vimeo-id"]}?h=${f["vimeo-player-id"] || ""}&badge=0&autopause=0&player_id=0&app_id=58479`;
      }

      const slideImgs = node.querySelectorAll(".swiper-img");
      setImg(slideImgs[0], f["slider-slot-1---image"], f["slider-1-alt-text"]);
      setImg(slideImgs[1], f["slider-slot-2---image"], f["slider-2-alt-text"]);
      setImg(slideImgs[2], f["slider-slot-3---image"], f["slider-3-alt-text"]);
      setImg(slideImgs[3], f["slider-slot-4---image"], f["slider-4-alt-text"]);

      const quoteEls = node.querySelectorAll(".slider-quote-wrapper > div.w-dyn-bind-empty");
      setText(quoteEls[0], f["slider---quote"]);
      setText(quoteEls[1], f["slider---quote-author"]);
      setText(quoteEls[2], f["slider---quote-organisation"]);

      const prevBtn = node.querySelector(".swiper-arrow.is-prev");
      const nextBtn = node.querySelector(".swiper-arrow.is-next");
      if (prevBtn && f["slider-arrow-id-left"]) prevBtn.id = f["slider-arrow-id-left"];
      if (nextBtn && f["slider-arrow-id-right"]) nextBtn.id = f["slider-arrow-id-right"];

      const leadIn = node.querySelector(".donation_profile_block .u-text-lead-in");
      const heading = node.querySelector(".donation_profile_block h2");
      const paragraph = node.querySelector(".donation_profile_block .u-text-reg");
      setText(leadIn, f.foundation);
      setText(heading, f.name);
      setText(paragraph, f.paragraph);

      const progressIframe = node.querySelector(".donation_profile_block iframe");
      if (progressIframe && f["project-id"]) {
        progressIframe.src = `https://www.givengain.com/widgets/project/raised?id=${f["project-id"]}&style=boa`;
        progressIframe.title = `Donation progress for ${f.name || ""}`;
      }
      renderProgress(node.querySelector(".donation_profile_block"), f["project-id"], totalsByProjectId, f.name);

      const cta = node.querySelector(".donation_profile_block .button_cta");
      if (cta) {
        cta.textContent = f["cta-text"] || "";
        cta.href = f["donation-button"] || "#";
        cta.setAttribute("aria-label", f["cta-aria-label"] || "");
        if (f["cta-id"]) cta.id = f["cta-id"];
      }

      return node;
    });

    itemsWrap.innerHTML = "";
    built.forEach((node) => itemsWrap.appendChild(node));
    hideEmptyState(list);
  }

  // ---- Filter category dropdown -------------------------------------------
  function renderFilterOptions(items) {
    const listbox = document.getElementById("cause-listbox");
    const list = listbox && listbox.querySelector(".w-dyn-list");
    const itemsWrap = list && list.querySelector(".w-dyn-items");
    const template = itemsWrap && itemsWrap.querySelector('[role="listitem"]');
    if (!listbox || !itemsWrap || !template || !items.length) return;

    const built = items.map((item) => {
      const f = item.fieldData;
      const node = template.cloneNode(true);
      const option = node.querySelector('[role="option"]');
      const label = node.querySelector(".w-dyn-bind-empty");
      if (option) option.setAttribute("data-filter-value", f.slug || "");
      setText(label, f.name);
      return node;
    });

    itemsWrap.innerHTML = "";
    built.forEach((node) => itemsWrap.appendChild(node));
    hideEmptyState(list);
  }

  // ---- Runner cards + modals ----------------------------------------------
  function renderRunners(items, categoryById, totalsByProjectId) {
    const list = document.querySelector(".runner_collection-list-wrapper");
    const itemsWrap = list && list.querySelector(".runner_collection-list");
    const template = itemsWrap && itemsWrap.querySelector(".runner_collection-item");
    if (!list || !itemsWrap || !template || !items.length) return;

    const sorted = items
      .slice()
      .sort((a, b) => (a.fieldData["order-number"] || 0) - (b.fieldData["order-number"] || 0));

    const built = sorted.map((item) => {
      const f = item.fieldData;
      const node = template.cloneNode(true);

      const openBtn = node.querySelector(".modal_open");
      const modalWrapper = node.querySelector(".modal-wrapper");
      if (openBtn) {
        openBtn.setAttribute("aria-label", f["modal-aria-label"] || "");
        if (f["modal-id"]) {
          openBtn.id = `${f["modal-id"]}-trigger`;
          openBtn.setAttribute("aria-controls", f["modal-id"]);
        }
      }
      if (modalWrapper && f["modal-id"]) modalWrapper.id = f["modal-id"];

      setImg(node.querySelector(".runner_image"), f["thumnail-image"], f["image-alt-text"]);
      setText(node.querySelector(".runner_text-wrapper .u-text-lead-in"), f["foundation-name"]);
      setText(node.querySelector(".runner_text-wrapper .u-text-h2"), f.name);

      const progressIframe = node.querySelector(".runner_text-wrapper iframe");
      if (progressIframe && f["project-id"]) {
        progressIframe.src = `https://www.givengain.com/widgets/project/raised?id=${f["project-id"]}&style=boa&runner=secondary`;
        progressIframe.title = `Donation progress for ${f.name || ""}`;
      }
      renderProgress(node.querySelector(".runner_text-wrapper"), f["project-id"], totalsByProjectId, f.name);

      const categoryWrap = node.querySelector(".hide.w-dyn-list");
      const categoryItemsWrap = categoryWrap && categoryWrap.querySelector(".w-dyn-items");
      const categoryTemplate = categoryItemsWrap && categoryItemsWrap.querySelector("[data-category-slug]");
      if (categoryItemsWrap && categoryTemplate) {
        const cats = (f["filter-categories"] || []).map((id) => categoryById.get(id)).filter(Boolean);
        categoryItemsWrap.innerHTML = "";
        cats.forEach((cat) => {
          const catNode = categoryTemplate.cloneNode(true);
          catNode.setAttribute("data-category-slug", cat.slug || "");
          catNode.textContent = cat.name || "";
          catNode.classList.remove("w-dyn-bind-empty");
          categoryItemsWrap.appendChild(catNode);
        });
      }

      setImg(node.querySelector(".modal-image"), f["modal-runner-image"], f["image-alt-text"]);
      setText(node.querySelector(".modal_intro-text-wrapper .u-text-lead-in"), f["foundation-name"]);
      setText(node.querySelector(".modal_intro-text-wrapper .u-text-h1"), f.name);

      const modalCta = node.querySelector(".modal_intro-text-wrapper .button_cta");
      if (modalCta) {
        modalCta.textContent = f["button-text"] || "";
        modalCta.href = f["slider-button"] || "#";
        modalCta.setAttribute("aria-label", f["cta-aria-label"] || "");
      }

      setHtml(node.querySelector(".modal-rte"), f["modal-paragraph"]);

      const contentImgs = node.querySelectorAll(".modal_content-image");
      setImg(contentImgs[0], f["modal-image-1"], f["image-alt-text"]);
      setImg(contentImgs[1], f["modal-image-2"], f["image-alt-text"]);

      return node;
    });

    itemsWrap.innerHTML = "";
    built.forEach((node) => itemsWrap.appendChild(node));
    hideEmptyState(list);
  }

  try {
    const [donations, runners, filterCategories, givengainTotals] = await Promise.all([
      loadJson("donations.json"),
      loadJson("runner.json"),
      loadJson("filter-categories.json"),
      loadJson("givengain-totals.json").catch(() => ({ totals: {} })),
    ]);

    const categoryById = new Map(
      filterCategories.items.map((item) => [item.id, item.fieldData])
    );
    const totalsByProjectId = new Map(Object.entries(givengainTotals.totals || {}));

    renderFilterOptions(filterCategories.items);
    renderDonations(donations.items, totalsByProjectId);
    renderRunners(runners.items, categoryById, totalsByProjectId);
  } catch (err) {
    console.error("CMS render failed:", err);
  }
})();
