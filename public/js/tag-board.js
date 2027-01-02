// Homepage tag board: rendering, collapse/expand, label fitting, tag search, scroll fade fallback.
// Classic script sharing the page's global scope; load order is defined in index.html.

let lastTagBoardRenderKey = "";
const visibleFadeTargets = new Set();
let fadeObserver;

function renderTagBoardIfChanged() {
  if (getTagBoardRenderKey() !== lastTagBoardRenderKey) {
    renderTagBoard();
  }
}

function getTagBoardRenderKey(categories = appState?.categories || []) {
  return `${homeTagSearchQuery}|${JSON.stringify(categories)}`;
}

function renderTagBoard() {
  stopTagWheel();
  fadeObserver?.disconnect();
  visibleFadeTargets.clear();
  lastTagBoardRenderKey = getTagBoardRenderKey();
  if (!appState.categories.length) {
    tagBoard.innerHTML = '<div class="empty-state">当前还没有标签分类，去右上角设置里添加即可。</div>';
    return;
  }

  const query = homeTagSearchQuery;
  const visibleCategories = appState.categories
    .map((category) => ({
      category,
      links: query ? category.links.filter((link) => matchesTagSearch(link.label, query)) : category.links,
    }))
    .filter(({ links }) => !query || links.length);

  if (!visibleCategories.length) {
    tagBoard.innerHTML = '<div class="empty-state">没有匹配的自定义标签。</div>';
    return;
  }

  tagBoard.innerHTML = visibleCategories
    .map(({ category, links }) => {
      const isExpanded = expandedCategoryIds.has(category.id) || Boolean(query);
      const addCard = query
        ? ""
        : `<button class="tag-add-card" type="button" data-quick-add="${escapeAttribute(category.id)}" aria-label="添加标签到 ${escapeAttribute(category.name)}" title="添加标签">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z" /></svg>
          </button>`;
      const content = links.length || addCard
        ? `<div class="tag-grid">
            ${links
              .map((link) => {
                const iconUrl = getFaviconUrl(link.url);
                return `
                  <a
                    class="tag-card"
                    href="${escapeAttribute(link.url)}"
                    target="_blank"
                    rel="noreferrer"
                    title="${escapeAttribute(link.label)}"
                    draggable="false"
                    data-category-id="${escapeAttribute(category.id)}"
                    data-link-id="${escapeAttribute(link.id)}"
                  >
                    ${buildIconMarkup(iconUrl, link.label, "tile-icon")}
                    <span class="tile-label">${escapeHtml(link.label)}</span>
                  </a>
                `;
              })
              .join("")}
            ${addCard}
          </div>`
        : '<div class="empty-state">这个分类还没有标签，去设置里添加吧。</div>';
      const tail = `
          <button
            class="category-expand-btn ${isExpanded ? "is-expanded" : ""} ${query ? "is-search-filtering" : ""}"
            type="button"
            data-toggle-category="${escapeAttribute(category.id)}"
            ${query ? "disabled" : ""}
            aria-expanded="${isExpanded ? "true" : "false"}"
            aria-label="${isExpanded ? "收起分类标签" : "展开更多标签"}"
            title="${isExpanded ? "收起分类标签" : "展开更多标签"}"
          >
            <svg class="category-expand-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 9.5 12 15l5.5-5.5" /></svg>
          </button>
        `;
      const rowClassNames = [
        "category-row",
        isExpanded ? "is-expanded" : "",
      ]
        .filter(Boolean)
        .join(" ");

      return `
        <section class="${rowClassNames}" data-category-id="${escapeAttribute(category.id)}" style="--category-rows:1;">
          <div
            class="category-head"
            draggable="false"
            data-category-drag-handle="true"
            data-category-id="${escapeAttribute(category.id)}"
            title="拖动调整分类顺序"
          >
            <div class="category-name">${escapeHtml(category.name)}</div>
          </div>
          <div class="category-middle">
            <div class="category-mobile-title">${escapeHtml(category.name)}</div>
            <div class="category-links">${content}</div>
          </div>
          <div class="category-tail">
            ${tail}
          </div>
        </section>
      `;
    })
    .join("");
  queueTagOverflowLayoutUpdate();
  queueTagLabelFit();
  if (!SUPPORTS_SCROLL_DRIVEN_FADE) observeTagFadeTargets();
  queueTagViewportFadeUpdate();
  queueIconReadyStateCheck();
}

function loadLazyIcons(root) {
  root?.querySelectorAll('img.mx-icon-image[loading="lazy"]').forEach((image) => {
    image.loading = "eager";
  });
}

function queueTagLabelFit() {
  if (tagLabelFitFrame) {
    return;
  }
  tagLabelFitFrame = window.requestAnimationFrame(() => {
    tagLabelFitFrame = 0;
    fitTagLabelText();
  });
}

function queueTagOverflowLayoutUpdate() {
  if (tagOverflowLayoutFrame) {
    return;
  }
  tagOverflowLayoutFrame = window.requestAnimationFrame(() => {
    tagOverflowLayoutFrame = 0;
    updateTagOverflowLayout();
  });
}

function getGridColumnCount(gridNode) {
  if (!(gridNode instanceof HTMLElement)) {
    return MAX_TAGS_PER_ROW;
  }

  const template = window.getComputedStyle(gridNode).gridTemplateColumns || "";
  const columns = template
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .length;

  return Math.max(1, columns || MAX_TAGS_PER_ROW);
}

// Rows a collapsed category shows; set per breakpoint in CSS via --collapsed-rows.
function getCollapsedRowCount(rowNode) {
  const value = Number.parseInt(window.getComputedStyle(rowNode).getPropertyValue("--collapsed-rows"), 10);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function updateCategoryExpandButtonState(buttonNode, hasOverflow, isExpanded) {
  if (!(buttonNode instanceof HTMLButtonElement)) {
    return;
  }

  buttonNode.disabled = !hasOverflow;
  buttonNode.classList.toggle("is-disabled", !hasOverflow);
  buttonNode.classList.toggle("is-expanded", hasOverflow && isExpanded);
  buttonNode.setAttribute("aria-disabled", hasOverflow ? "false" : "true");

  if (!hasOverflow) {
    buttonNode.setAttribute("aria-expanded", "false");
    buttonNode.setAttribute("aria-label", "当前分类已全部显示");
    buttonNode.title = "当前分类已全部显示";
    return;
  }

  buttonNode.setAttribute("aria-expanded", isExpanded ? "true" : "false");
  buttonNode.setAttribute("aria-label", isExpanded ? "收起分类标签" : "展开更多标签");
  buttonNode.title = isExpanded ? "收起分类标签" : "展开更多标签";
}

function updateTagOverflowLayout() {
  const isFilteringTags = Boolean(homeTagSearchQuery);
  const layouts = Array.from(tagBoard.querySelectorAll(".category-row"), (rowNode) => {
    const categoryId = rowNode.dataset.categoryId || "";
    const gridNode = rowNode.querySelector(".tag-grid");
    const buttonNode = rowNode.querySelector("[data-toggle-category]");
    const linkCount = gridNode?.childElementCount || 0;
    const columns = getGridColumnCount(gridNode);
    const rowCount = Math.max(1, Math.ceil(linkCount / columns));
    const hasOverflow = !isFilteringTags && linkCount > columns * getCollapsedRowCount(rowNode);
    return { rowNode, categoryId, buttonNode, rowCount, hasOverflow };
  });

  layouts.forEach(({ rowNode, categoryId, buttonNode, rowCount, hasOverflow }) => {
    rowNode.style.setProperty("--category-rows", String(rowCount));
    if (isFilteringTags) {
      rowNode.classList.add("is-expanded");
      rowNode.classList.remove("has-overflow");
      if (buttonNode instanceof HTMLButtonElement) {
        buttonNode.disabled = true;
        buttonNode.classList.add("is-search-filtering");
        buttonNode.setAttribute("aria-hidden", "true");
      }
      return;
    }

    const isExpanded = hasOverflow && expandedCategoryIds.has(categoryId);

    rowNode.classList.toggle("has-overflow", hasOverflow);
    rowNode.classList.toggle("is-expanded", isExpanded);

    if (!hasOverflow && categoryId) {
      expandedCategoryIds.delete(categoryId);
    }

    updateCategoryExpandButtonState(buttonNode, hasOverflow, isExpanded);
  });
}

function matchesTagSearch(label, query) {
  if (!query) {
    return true;
  }

  return getTagSearchTerms(label).some((term) => term.includes(query));
}

function getTagSearchTerms(label) {
  const normalizedLabel = String(label || "").trim().toLocaleLowerCase();
  if (!normalizedLabel) {
    return [];
  }

  const cachedTerms = tagSearchTermsCache.get(normalizedLabel);
  if (cachedTerms) {
    return cachedTerms;
  }

  const terms = new Set([normalizedLabel]);
  const convertToPinyin = window.pinyinPro?.pinyin;
  if (typeof convertToPinyin === "function") {
    const syllables = convertToPinyin(normalizedLabel, {
      toneType: "none",
      type: "array",
      nonZh: "consecutive",
    })
      .map((value) => String(value || "").toLocaleLowerCase())
      .filter(Boolean);

    if (syllables.length) {
      terms.add(syllables.join(""));
      terms.add(syllables.map((value) => value[0] || "").join(""));
    }
  }

  const resolvedTerms = Array.from(terms);
  tagSearchTermsCache.set(normalizedLabel, resolvedTerms);
  return resolvedTerms;
}

// Batched: reset all, measure all in one layout pass, then write the fitted sizes. Text width scales
// linearly with font size, so the fitted size is computed directly instead of shrinking 1px per reflow.
function fitTagLabelText() {
  const minSize = 9;
  const labels = Array.from(tagBoard.querySelectorAll(".tile-label, .category-name")).filter(
    (node) => node instanceof HTMLElement
  );
  labels.forEach((labelNode) => {
    labelNode.style.fontSize = "";
    labelNode.style.lineHeight = "";
  });
  const measurements = labels.map((labelNode) => ({
    labelNode,
    scrollWidth: labelNode.scrollWidth,
    clientWidth: labelNode.clientWidth,
    fontSize: Number.parseFloat(window.getComputedStyle(labelNode).fontSize) || 15,
  }));
  const shrink = (items) =>
    items.forEach(({ labelNode, scrollWidth, clientWidth, fontSize }) => {
      const fitted = Math.max(minSize, Math.floor(((fontSize * clientWidth) / scrollWidth) * 4) / 4 - 0.25);
      labelNode.style.fontSize = `${fitted}px`;
      labelNode.style.lineHeight = "1.2";
    });
  const overflowing = (items) =>
    items.filter(({ scrollWidth, clientWidth }) => clientWidth && scrollWidth > clientWidth + 0.5);

  const firstPass = overflowing(measurements);
  shrink(firstPass);
  // Glyph rounding can leave a few labels a hair too wide: one more batched pass fixes those.
  const secondPass = overflowing(
    firstPass.map(({ labelNode }) => ({
      labelNode,
      scrollWidth: labelNode.scrollWidth,
      clientWidth: labelNode.clientWidth,
      fontSize: Number.parseFloat(labelNode.style.fontSize) || minSize,
    }))
  ).filter(({ fontSize }) => fontSize > minSize);
  shrink(secondPass);
}

function toggleCategoryExpanded(categoryId) {
  const row = Array.from(tagBoard.querySelectorAll(".category-row")).find(
    (item) => item.dataset.categoryId === categoryId
  );
  if (!row || !row.classList.contains("has-overflow")) {
    return;
  }

  const expandButton = row.querySelector("[data-toggle-category]");
  if (!expandButton || expandButton.disabled) {
    return;
  }

  const nextExpanded = !expandedCategoryIds.has(categoryId);
  if (nextExpanded) {
    expandedCategoryIds.add(categoryId);
  } else {
    expandedCategoryIds.delete(categoryId);
  }

  // FLIP: measure, change the layout once, then animate with transforms/opacity only. Animating the
  // height instead made the browser re-layout and repaint every row below on every frame, so expanding
  // a category near the top of a long board dropped frames.
  const links = row.querySelector(".category-links");
  loadLazyIcons(links);
  if (!nextExpanded) {
    reserveScrollSpaceForCollapse(links);
  }
  const rowsBelow = Array.from(tagBoard.querySelectorAll(".category-row")).filter(
    (item) => row.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING
  );
  const topsBefore = rowsBelow.map((item) => item.getBoundingClientRect().top);
  const clipBottomBefore = links?.getBoundingClientRect().bottom ?? 0;

  row.classList.toggle("is-expanded", nextExpanded);
  expandButton.classList.toggle("is-expanded", nextExpanded);
  expandButton.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
  expandButton.setAttribute("aria-label", nextExpanded ? "收起分类标签" : "展开更多标签");
  expandButton.title = nextExpanded ? "收起分类标签" : "展开更多标签";

  if (!links || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  animateCategoryExpand(links, nextExpanded, clipBottomBefore, rowsBelow, topsBefore);
}

// ---- Scroll reserve -------------------------------------------------------------------------
// Collapsing a row near the bottom makes the page shorter than the current scroll position allows, so
// the browser clamps scrollTop and everything on screen (the clicked row included) jumps. Instead we
// keep an invisible spacer below the board that holds the page height, and give it back as the user
// scrolls up — the spacer is always below the viewport, so nothing visible ever moves.
let scrollReserveNode = null;

function getScrollReserveNode() {
  if (!scrollReserveNode) {
    scrollReserveNode = document.createElement("div");
    scrollReserveNode.className = "scroll-reserve";
    scrollReserveNode.setAttribute("aria-hidden", "true");
    tagBoard.after(scrollReserveNode);
    tagStage.addEventListener("scroll", releaseScrollReserve, { passive: true });
    window.addEventListener("resize", releaseScrollReserve, { passive: true });
  }
  return scrollReserveNode;
}

function reserveScrollSpaceForCollapse(links) {
  if (!links) {
    return;
  }
  const node = getScrollReserveNode();
  const current = node.offsetHeight;
  // Upper bound of the height the collapse can remove; trimmed to the exact need after layout.
  node.style.height = `${current + links.getBoundingClientRect().height}px`;
  window.requestAnimationFrame(releaseScrollReserve);
}

function releaseScrollReserve() {
  const node = scrollReserveNode;
  if (!node || !node.offsetHeight) {
    return;
  }
  const scroller = tagStage;
  const reserve = node.offsetHeight;
  const contentHeight = scroller.scrollHeight - reserve;
  const needed = Math.max(0, Math.ceil(scroller.scrollTop + scroller.clientHeight - contentHeight));
  if (needed < reserve) {
    node.style.height = needed ? `${needed}px` : "";
  }
}

const CATEGORY_EXPAND_DURATION_MS = 360;
const CATEGORY_EXPAND_EASING = "cubic-bezier(0.2, 0.9, 0.25, 1)";

// Drawer-style: tiles stay fully opaque; the row's clip edge and the rows below move together.
// Expanding reveals the extra tiles in place, collapsing covers them — nothing fades or is delayed.
function animateCategoryExpand(links, expanded, clipBottomBefore, rowsBelow, topsBefore) {
  const timing = { duration: CATEGORY_EXPAND_DURATION_MS, easing: CATEGORY_EXPAND_EASING };
  rowsBelow.forEach((item, index) => {
    const deltaY = topsBefore[index] - item.getBoundingClientRect().top;
    if (Math.abs(deltaY) < 0.5) {
      return;
    }
    item.getAnimations().forEach((animation) => animation.id === "category-expand" && animation.cancel());
    const animation = item.animate([{ transform: `translateY(${deltaY}px)` }, { transform: "translateY(0)" }], timing);
    animation.id = "category-expand";
  });

  const clipBottomAfter = links.getBoundingClientRect().bottom;
  const travel = Math.abs(clipBottomAfter - clipBottomBefore);
  if (travel < 0.5) {
    return;
  }
  links.getAnimations().forEach((animation) => animation.id === "category-clip" && animation.cancel());
  if (expanded) {
    // Box is already full height: start clipped at the old edge and open to the full height.
    const clip = links.animate([{ clipPath: `inset(0 0 ${travel}px 0)` }, { clipPath: "inset(0 0 0 0)" }], timing);
    clip.id = "category-clip";
    return;
  }
  // Box is already collapsed: keep the overflow painted, clip from the old (expanded) edge down to the new one.
  links.classList.add("is-collapsing");
  // fill: forwards keeps the clip applied until cleanup, so there is no frame where the tiles show.
  const clip = links.animate([{ clipPath: `inset(0 0 -${travel}px 0)` }, { clipPath: "inset(0 0 0 0)" }], {
    ...timing,
    fill: "forwards",
  });
  clip.id = "category-clip";
  let done = false;
  const finish = () => {
    if (done) {
      return;
    }
    done = true;
    links.classList.remove("is-collapsing");
    clip.cancel();
  };
  clip.finished.then(finish, finish);
  window.setTimeout(finish, CATEGORY_EXPAND_DURATION_MS + 80);
}

function toggleHomeTagSearch() {
  if (!homeTagSearch || !homeTagSearchInput) {
    return;
  }

  const willOpen = !homeTagSearch.classList.contains("is-open");
  if (willOpen) {
    homeTagSearch.classList.add("is-open");
    homeTagSearch.setAttribute("aria-hidden", "false");
    homeTagSearchButton?.classList.add("is-active");
    homeTagSearchInput.focus();
    return;
  }

  closeHomeTagSearch();
}

function closeHomeTagSearch() {
  if (!homeTagSearch || !homeTagSearchInput || !homeTagSearch.classList.contains("is-open")) {
    return;
  }

  homeTagSearch.classList.remove("is-open");
  homeTagSearch.setAttribute("aria-hidden", "true");
  homeTagSearchButton?.classList.remove("is-active");
  homeTagSearchQuery = "";
  homeTagSearchInput.value = "";
  renderTagBoardIfChanged();
}

function handleHomeTagSearchInput(event) {
  const query = String(event.target?.value || "").trim().toLocaleLowerCase();
  if (homeTagSearchQuery === query) {
    return;
  }
  homeTagSearchQuery = query;
  renderTagBoard();
}

const reducedScrollMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const WHEEL_EASE_MS = 150;
const wheelSteps = [];
let wheelFrame = 0;
let wheelTarget = 0;
let nativeWheelUntil = 0;

function stopTagWheel() {
  if (wheelFrame) window.cancelAnimationFrame(wheelFrame);
  wheelFrame = 0;
  wheelSteps.length = 0;
}

// WheelEvent has no device type. Leave fine deltas and the rest of their gesture native.
function isSteppedWheel(event) {
  const amount = Math.abs(event.deltaY);
  const ticks = Math.abs(event.wheelDeltaY || 0) / 120;
  const stepped = event.deltaMode === WheelEvent.DOM_DELTA_LINE ||
    (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && amount >= 48 &&
      (amount % 100 === 0 || amount % 120 === 0 || (ticks > 0 && Number.isInteger(ticks))));
  if (event.deltaX || !stepped) {
    nativeWheelUntil = event.timeStamp + 160;
    return false;
  }
  return event.timeStamp >= nativeWheelUntil;
}

function advanceTagWheel(now) {
  wheelFrame = 0;
  if (document.body.classList.contains("drawer-open") || isPointerDragActive()) return stopTagWheel();

  // Each notch accelerates from rest, peaks at 1/3 and glides to zero.
  // Overlap active notches rather than restarting the previous one's easing.
  let remaining = 0;
  while (wheelSteps.length && now - wheelSteps[0].start >= WHEEL_EASE_MS) wheelSteps.shift();
  for (const step of wheelSteps) {
    const t = Math.max(0, now - step.start) / WHEEL_EASE_MS;
    remaining += step.distance * (1 - t) ** 3 * (1 + 3 * t);
  }
  if (Math.abs(remaining) < 0.5 || reducedScrollMotion.matches) {
    tagStage.scrollTop = wheelTarget;
    return stopTagWheel();
  }
  tagStage.scrollTop = wheelTarget - remaining;
  wheelFrame = window.requestAnimationFrame(advanceTagWheel);
}

function handleTagWheel(event) {
  const overList = tagStage.contains(event.target);
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey ||
      document.body.classList.contains("drawer-open") || isPointerDragActive()) {
    stopTagWheel();
    return;
  }
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? tagStage.clientHeight : 1;
  const delta = event.deltaY * unit;
  if (!isSteppedWheel(event) || reducedScrollMotion.matches || (overList && !event.cancelable)) {
    stopTagWheel();
    if (!overList) tagStage.scrollTop += delta;
    return;
  }
  if (overList) event.preventDefault();
  const max = tagStage.scrollHeight - tagStage.clientHeight;
  const current = tagStage.scrollTop;
  if (!wheelFrame || (wheelTarget - current) * delta <= 0) {
    stopTagWheel();
    wheelTarget = current;
  }
  const next = Math.min(max, Math.max(0, wheelTarget + delta));
  if (next === wheelTarget) return;
  wheelSteps.push({ start: performance.now(), distance: next - wheelTarget });
  wheelTarget = next;
  if (!wheelFrame) wheelFrame = window.requestAnimationFrame(advanceTagWheel);
}

// The header is outside the scrollport. Never intercept the menus' own scroll.
function scrollTagsFromHeader(event) {
  if (!tagStage.contains(event.target) && !event.target.closest(".dropdown-panel")) handleTagWheel(event);
}

function scrollTagsFromKeyboard(event) {
  if (event.target !== document.body || event.defaultPrevented || event.ctrlKey || event.altKey ||
      event.metaKey || document.body.classList.contains("drawer-open")) return;
  const page = tagStage.clientHeight * 0.9;
  switch (event.key) {
    case "PageDown": tagStage.scrollBy(0, page); break;
    case "PageUp": tagStage.scrollBy(0, -page); break;
    case " ": tagStage.scrollBy(0, event.shiftKey ? -page : page); break;
    case "ArrowDown": tagStage.scrollBy(0, 40); break;
    case "ArrowUp": tagStage.scrollBy(0, -40); break;
    case "Home": tagStage.scrollTop = 0; break;
    case "End": tagStage.scrollTop = tagStage.scrollHeight; break;
    default: return;
  }
  event.preventDefault();
}

// Opacity-only fades leave hit testing enabled. Check just the pressed tile, never all tiles on scroll.
function blockFadedTagInteraction(event) {
  const target = event.target.closest(".tag-card, .tag-add-card, .category-expand-btn, .category-head");
  if (!target) return;
  const surface = target.querySelector(".category-name") || target;
  if (Number(getComputedStyle(surface).opacity) < 0.02) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

// Only browsers without view timelines need JS measurements. Track visible tiles once per render.
function observeTagFadeTargets() {
  if (!fadeObserver && typeof IntersectionObserver !== "undefined") {
    fadeObserver = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          visibleFadeTargets.add(target);
        } else if (visibleFadeTargets.delete(target)) {
          target.style.opacity = "";
          target.style.pointerEvents = "";
        }
      }
      queueTagViewportFadeUpdate();
    }, { root: tagStage });
  }
  for (const target of tagBoard.querySelectorAll(".tag-card, .tag-add-card, .category-name, .category-expand-btn")) {
    if (fadeObserver) fadeObserver.observe(target);
    else visibleFadeTargets.add(target);
  }
}

function queueTagViewportFadeUpdate() {
  if (SUPPORTS_SEARCH_DOCK && SUPPORTS_SCROLL_DRIVEN_FADE) {
    return;
  }

  if (tagViewportFadeFrame) {
    return;
  }

  tagViewportFadeFrame = window.requestAnimationFrame(() => {
    tagViewportFadeFrame = 0;
    updateTagViewportFade();
  });
}

function updateTagViewportFade() {
  if (!SUPPORTS_SEARCH_DOCK) {
    searchStage.style.setProperty("--tag-scroll-offset", `${Math.max(0, tagStage.scrollTop)}px`);
  }
  if (!visibleFadeTargets.size) return;

  const fadeHiddenLine = tagStage.getBoundingClientRect().top;
  const fadeRange = parseFloat(getComputedStyle(tagStage).getPropertyValue("--tag-fade-distance"));
  const fadeStartLine = fadeHiddenLine + fadeRange;

  const measurements = Array.from(visibleFadeTargets, (target) => {
    const rect = target.getBoundingClientRect();
    let opacity = 1;

    if (rect.top <= fadeHiddenLine) {
      opacity = 0;
    } else if (rect.top < fadeStartLine) {
      const t = (rect.top - fadeHiddenLine) / fadeRange;
      opacity = t * t * (3 - 2 * t);
    }

    return { target, opacity };
  });
  for (const { target, opacity } of measurements) {
    const nextOpacity = opacity === 1 ? "" : String(Math.round(opacity * 1000) / 1000);
    const nextPointerEvents = opacity < 0.02 ? "none" : "";
    if (target.style.opacity !== nextOpacity) {
      target.style.opacity = nextOpacity;
    }
    if (target.style.pointerEvents !== nextPointerEvents) {
      target.style.pointerEvents = nextPointerEvents;
    }
  }
}
