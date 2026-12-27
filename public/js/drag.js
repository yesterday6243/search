// iOS-style pointer drags: tags (FLIP reflow, clip-aware) and whole category rows.
// Classic script sharing the page's global scope; load order is defined in index.html.

// Tags and rows use pointer-driven drags; block the browser's native link/image dragging.
function handleTagDragStart(event) {
  if (event.target instanceof Element && event.target.closest(".tag-card, [data-category-drag-handle]")) {
    event.preventDefault();
  }
}

function handleTagPointerDown(event) {
  if (event.button !== 0 || tagPointerDrag.card || tagPointerDrag.settling) {
    return;
  }
  const card = event.target instanceof Element ? event.target.closest(".tag-card") : null;
  if (!card?.dataset.linkId || !card.dataset.categoryId) {
    return;
  }

  Object.assign(tagPointerDrag, {
    pointerId: event.pointerId,
    pointerType: event.pointerType || "mouse",
    card,
    active: false,
    startX: event.clientX,
    startY: event.clientY,
    pointerX: event.clientX,
    pointerY: event.clientY,
  });
  if (tagPointerDrag.pointerType !== "mouse") {
    // Touch waits for a long press (like iOS) so a normal swipe still scrolls the page.
    tagPointerDrag.holdTimer = window.setTimeout(startTagPointerDrag, TAG_DRAG_TOUCH_HOLD_MS);
  }
  window.addEventListener("pointermove", handleTagPointerMove);
  window.addEventListener("pointerup", handleTagPointerUp);
  window.addEventListener("pointercancel", handleTagPointerCancel);
  window.addEventListener("keydown", handleTagDragKeydown);
}

function handleTagPointerMove(event) {
  if (event.pointerId !== tagPointerDrag.pointerId) {
    return;
  }
  tagPointerDrag.pointerX = event.clientX;
  tagPointerDrag.pointerY = event.clientY;
  const distance = Math.hypot(event.clientX - tagPointerDrag.startX, event.clientY - tagPointerDrag.startY);

  if (!tagPointerDrag.active) {
    if (tagPointerDrag.pointerType === "mouse") {
      if (distance >= TAG_DRAG_START_DISTANCE) {
        startTagPointerDrag();
      }
    } else if (distance > TAG_DRAG_TOUCH_SLOP) {
      resetTagPointerDrag();
    }
    return;
  }

  event.preventDefault();
  scheduleTagDragFrame();
}

function handleTagPointerUp(event) {
  if (event.pointerId !== tagPointerDrag.pointerId) {
    return;
  }
  if (!tagPointerDrag.active) {
    resetTagPointerDrag();
    return;
  }
  tagPointerDrag.suppressClick = true;
  window.setTimeout(() => {
    tagPointerDrag.suppressClick = false;
  }, 0);
  if (tagPointerDrag.frame || event.clientX !== tagPointerDrag.pointerX || event.clientY !== tagPointerDrag.pointerY) {
    positionDraggedTag(event.clientX, event.clientY);
  }
  finishTagPointerDrag(true);
}

function handleTagPointerCancel(event) {
  if (event.pointerId !== tagPointerDrag.pointerId) {
    return;
  }
  if (tagPointerDrag.active) {
    finishTagPointerDrag(false);
  } else {
    resetTagPointerDrag();
  }
}

function handleTagDragKeydown(event) {
  if (event.key === "Escape" && tagPointerDrag.active) {
    event.preventDefault();
    finishTagPointerDrag(false);
  }
}

function handleTagDragClickGuard(event) {
  if (tagPointerDrag.suppressClick || tagPointerDrag.active) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function handleTagDragContextMenu(event) {
  if (tagPointerDrag.card || rowPointerDrag.row) {
    event.preventDefault();
  }
}

function handleTagDragTouchMove(event) {
  if (tagPointerDrag.active || rowPointerDrag.active) {
    event.preventDefault();
  }
}

function startTagPointerDrag() {
  const { card } = tagPointerDrag;
  window.clearTimeout(tagPointerDrag.holdTimer);
  tagPointerDrag.holdTimer = 0;
  if (!card?.isConnected || tagPointerDrag.active) {
    return;
  }

  const rect = card.getBoundingClientRect();
  const ghost = card.cloneNode(true);
  ghost.classList.add("tag-drag-ghost");
  ghost.removeAttribute("href");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.opacity = "";
  ghost.style.pointerEvents = "";
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  // Outside .category-row the proportional geometry needs the tile size explicitly.
  ghost.style.setProperty("--tile-size", `${rect.width}px`);
  // Keep the visual center fixed through the lift animation.
  ghost.style.transformOrigin = "center";
  ghost.style.transform = "none";
  ghost.style.translate = `${rect.left}px ${rect.top}px`;
  document.body.appendChild(ghost);

  Object.assign(tagPointerDrag, {
    active: true,
    ghost,
    offsetX: tagPointerDrag.startX - rect.left,
    offsetY: tagPointerDrag.startY - rect.top,
    halfWidth: rect.width / 2,
    halfHeight: rect.height / 2,
    originParent: card.parentElement,
    originNext: card.nextElementSibling,
    originCategoryId: card.dataset.categoryId,
    deferred: appState.categories.reduce((sum, category) => sum + category.links.length, 0) >= 50,
    dropTarget: null,
    lastTargetCard: null,
  });
  card.classList.add("is-drag-placeholder");
  tagBoard.classList.add("is-tag-pointer-dragging");
  const actions = document.querySelector(".tag-drop-actions");
  actions.style.setProperty("--drop-accent", getComputedStyle(quickAddModal).getPropertyValue("--theme-accent"));
  actions.classList.add("is-visible");
  document.body.classList.add("is-tag-dragging");
  if (tagPointerDrag.deferred) {
    tagPointerDrag.originIndex = Array.prototype.indexOf.call(card.parentElement.children, card);
    tagPointerDrag.previewCards = new Map();
    tagPointerDrag.slots = collectDragSlots();
    window.addEventListener("resize", invalidateDragSlots);
  }
  window.requestAnimationFrame(() => ghost.classList.add("is-lifted"));
  if (tagPointerDrag.pointerType !== "mouse") {
    navigator.vibrate?.(8);
  }
  scheduleTagDragFrame();
}

function positionDraggedTag(pointerX, pointerY) {
  const { ghost, offsetX, offsetY, halfWidth, halfHeight } = tagPointerDrag;
  const left = pointerX - offsetX;
  const top = pointerY - offsetY;
  const centerY = top + halfHeight;
  const centerX = left + halfWidth;
  const hit = document.elementFromPoint(centerX, centerY);
  const zone = hit?.closest("[data-tag-action]");
  if (zone !== tagPointerDrag.zone) {
    tagPointerDrag.zone?.classList.remove("is-target");
    zone?.classList.add("is-target");
    ghost.classList.toggle("is-over-action", Boolean(zone));
    tagPointerDrag.zone = zone;
  }
  if (!zone) updateTagDragPlaceholder(centerX, centerY, hit);
  ghost.style.translate = `${left}px ${top}px`;
  return centerY;
}

function scheduleTagDragFrame() {
  if (tagPointerDrag.frame) {
    return;
  }
  tagPointerDrag.frame = window.requestAnimationFrame(() => {
    tagPointerDrag.frame = 0;
    if (!tagPointerDrag.active) {
      return;
    }
    const centerY = positionDraggedTag(tagPointerDrag.pointerX, tagPointerDrag.pointerY);
    if (!tagPointerDrag.zone && autoScrollDuringTagDrag(centerY)) {
      scheduleTagDragFrame();
    }
  });
}

function updateTagDragPlaceholder(pointerX, pointerY, hit) {
  const placeholder = tagPointerDrag.card;
  if (tagPointerDrag.deferred) {
    previewTagDrop(pointerX, pointerY);
    return;
  }
  const targetCard = hit?.closest(".tag-card");

  if (targetCard && targetCard !== placeholder && tagBoard.contains(targetCard)) {
    if (targetCard === tagPointerDrag.lastTargetCard) {
      return;
    }
    const hitRect = targetCard.getBoundingClientRect();
    const insetX = hitRect.width * TAG_SWAP_INSET;
    const insetY = hitRect.height * TAG_SWAP_INSET;
    if (
      pointerX < hitRect.left + insetX ||
      pointerX > hitRect.right - insetX ||
      pointerY < hitRect.top + insetY ||
      pointerY > hitRect.bottom - insetY
    ) {
      return;
    }
    const grid = targetCard.parentElement;
    let insertBefore = targetCard;
    if (grid === placeholder.parentElement) {
      // Same grid: take the target's slot, like iOS home screen icons.
      if (placeholder.compareDocumentPosition(targetCard) & Node.DOCUMENT_POSITION_FOLLOWING) {
        insertBefore = targetCard.nextElementSibling;
      }
    } else {
      if (pointerX > hitRect.left + hitRect.width / 2) {
        insertBefore = targetCard.nextElementSibling;
      }
    }
    tagPointerDrag.lastTargetCard = targetCard;
    animateTagReflow(() => grid.insertBefore(placeholder, insertBefore), grid);
    return;
  }

  if (targetCard !== placeholder) {
    tagPointerDrag.lastTargetCard = null;
  }
  const links = hit?.closest(".category-links");
  if (!links || !tagBoard.contains(links) || links.contains(placeholder)) {
    return;
  }

  // Hovering an empty area of another category: append at its end.
  let grid = links.querySelector(".tag-grid");
  if (!grid) {
    links.querySelector(".empty-state")?.classList.add("hidden");
    grid = document.createElement("div");
    grid.className = "tag-grid";
    links.appendChild(grid);
  }
  const row = grid.closest(".category-row");
  const firstHiddenCard = row.classList.contains("has-overflow") && !row.classList.contains("is-expanded")
    ? grid.children[getGridColumnCount(grid) * getCollapsedRowCount(row)]
    : null;
  animateTagReflow(() => grid.insertBefore(placeholder, firstHiddenCard || grid.querySelector(".tag-add-card")), grid);
}

// Hit testing uses the original slots even when the cards are mid-transition.
function invalidateDragSlots() {
  tagPointerDrag.slots = null;
}

function collectDragSlots() {
  const slots = [];
  const scrollTop = tagStage.scrollTop;
  for (const grid of tagBoard.querySelectorAll(".tag-grid")) {
    const first = grid.firstElementChild;
    if (!first) continue;
    const links = grid.closest(".category-links");
    const bounds = links.getBoundingClientRect();
    const rect = grid.getBoundingClientRect();
    const style = getComputedStyle(grid);
    const columns = getGridColumnCount(grid);
    const gap = parseFloat(style.columnGap) || 0;
    const width = parseFloat(style.gridTemplateColumns) || first.offsetWidth;
    const left = rect.left + (rect.width - columns * width - (columns - 1) * gap) / 2;
    const row = grid.closest(".category-row");
    const clipped = row.classList.contains("has-overflow") && !row.classList.contains("is-expanded");
    slots.push({
      grid, bounds, columns, left, top: rect.top + scrollTop, width,
      pitchX: width + gap, pitchY: width + (parseFloat(style.rowGap) || 0),
      bottom: bounds.bottom + scrollTop,
      limit: clipped ? columns * getCollapsedRowCount(row) : grid.childElementCount,
      clipped,
    });
  }
  return slots;
}

function previewTagDrop(x, y) {
  const drag = tagPointerDrag;
  if (!drag.slots) {
    drag.slots = collectDragSlots();
    drag.dropTarget = null;
  }
  if (y < tagStage.offsetTop) return;
  const pageY = y + tagStage.scrollTop;
  const slot = drag.slots.find(s => pageY >= s.top && pageY < s.bottom && x >= s.bounds.left && x <= s.bounds.right);
  if (!slot) return;
  const { grid, columns, left, top, width, pitchX, pitchY, limit, clipped } = slot;
  const col = Math.floor((x - left) / pitchX);
  const line = Math.floor((pageY - top) / pitchY);
  const index = line * columns + col;
  const dx = (x - left - col * pitchX) / width;
  const dy = (pageY - top - line * pitchY) / width;
  if (dy > 1 || (col >= 0 && col < columns && dx > 1)) return;
  const cell = col >= 0 && col < columns && index < limit ? grid.children[index] : null;
  const target = cell?.classList.contains("tag-card") ? cell : null;
  let before = target;
  let destination = index;
  if (target === drag.card) {
    before = drag.card;
  } else if (target) {
    if (Math.min(dx, dy, 1 - dx, 1 - dy) < TAG_SWAP_INSET) {
      return;
    }
    const after = grid === drag.originParent
      ? drag.card.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING
      : dx > 0.5 && (!clipped || index < limit - 1);
    if (after) {
      before = target.nextElementSibling;
      if (grid !== drag.originParent) destination++;
    }
  } else {
    if (!cell && grid === drag.originParent) return;
    before = clipped
      ? grid.children[limit - 1]
      : grid.querySelector(".tag-add-card");
    destination = clipped ? limit - 1 : limit - Number(Boolean(before));
    if (grid === drag.originParent) destination--;
  }
  if (drag.dropTarget?.grid === grid && drag.dropTarget.destination === destination) return;
  drag.dropTarget = { grid, before, destination };
  const shifted = new Map();
  for (const layout of drag.slots) {
    const source = layout.grid === drag.originParent;
    const receiving = layout.grid === grid;
    if (!source && !receiving) continue;
    const start = source ? drag.originIndex : layout.limit;
    const end = receiving ? destination : layout.limit;
    const step = start < end ? -1 : 1;
    const lower = step < 0 ? start + 1 : end;
    const upper = step < 0 ? end : start - 1;
    const count = layout.columns;
    const children = layout.grid.children;
    for (let i = lower; i <= upper && i < children.length; i++) {
      const node = children[i];
      const columnDelta = ((i + step) % count) - (i % count);
      const rowDelta = Math.floor((i + step) / count) - Math.floor(i / count);
      const offset = `${columnDelta * layout.pitchX}px ${rowDelta * layout.pitchY}px`;
      if (drag.previewCards.get(node) !== offset) {
        if (rowDelta && columnDelta) {
          previewRowWrap(node, offset, step);
        } else {
          node.classList.add("is-sliding-slot");
          node.style.translate = offset;
        }
      }
      shifted.set(node, offset);
    }
  }
  for (const [node, offset] of drag.previewCards) {
    if (shifted.has(node)) continue;
    if (node.classList.contains("is-wrapping-slot")) {
      previewRowWrap(node, offset, Math.sign(parseFloat(offset)), true);
    } else {
      node.style.translate = "";
    }
  }
  drag.previewCards = shifted;
}

// FLIP reflow that respects collapsed category rows (which clip overflowing cards):
// cards visible before and after slide to their new slot, cards entering the visible
// row pop in, and cards pushed into the clipped area shrink out where they were.
const tagReflowAnimations = new WeakMap();

// Equal offsets switch edges while invisible, so no frame crosses the middle of the grid.
function animateRowWrap(card, fromX, fromY, toX, toY, direction) {
  const distance = direction * 16;
  const point = (x, y, opacity, offset) => ({
    translate: `${x}px ${y}px`, opacity, offset,
  });
  tagReflowAnimations.get(card)?.cancel();
  runTagReflowAnimation(card, [
    point(fromX, fromY, 1, 0),
    point(fromX + distance, fromY, 0, 0.5),
    point(toX - distance, toY, 0, 0.5),
    point(toX, toY, 1, 1),
  ], 210, "ease-in-out");
}

function previewRowWrap(card, offset, direction, returning = false) {
  const [x, y] = offset.split(" ").map(parseFloat);
  const current = tagReflowAnimations.get(card);
  card.classList.add("is-wrapping-slot");
  card.style.translate = returning ? "" : offset;
  if (current?.playState === "running" && current.id === "slot-wrap") {
    current.reverse();
    return;
  }
  if (returning) {
    animateRowWrap(card, x, y, 0, 0, direction);
  } else {
    animateRowWrap(card, 0, 0, x, y, direction);
  }
  tagReflowAnimations.get(card).id = "slot-wrap";
}

function animateTagReflow(mutate, destinationGrid) {
  const sourceGrid = tagPointerDrag.card.parentElement;
  const grids = sourceGrid === destinationGrid ? [sourceGrid] : [sourceGrid, destinationGrid];
  const before = measureTagReflow(grids);
  for (const card of before.keys()) {
    tagReflowAnimations.get(card)?.cancel();
  }
  mutate();
  if (grids.length > 1) {
    syncTagRowOverflowDuringDrag(grids);
  }
  const after = measureTagReflow(grids);

  for (const card of new Set([...before.keys(), ...after.keys()])) {
    const first = before.get(card);
    const last = after.get(card);
    if (first && last) {
      const deltaX = first.left - last.left;
      const deltaY = first.top - last.top;
      if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) {
        continue;
      }
      if (Math.abs(deltaY) > last.height / 2 && Math.abs(deltaX) > last.width / 2) {
        animateRowWrap(card, deltaX, deltaY, 0, 0, Math.sign(deltaX));
        continue;
      }
      runTagReflowAnimation(
        card,
        [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: "translate(0, 0)" }],
        TAG_REFLOW_DURATION_MS,
        TAG_REFLOW_EASING
      );
    } else if (last) {
      runTagReflowAnimation(
        card,
        [{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "scale(1)" }],
        TAG_POP_DURATION_MS,
        "cubic-bezier(0.2, 0.9, 0.3, 1.2)"
      );
    } else {
      shrinkOutTagCardCopy(card, first);
    }
  }
}

function measureTagReflow(grids) {
  const positions = new Map();
  for (const grid of grids) {
    const cards = grid.children;
    if (!cards.length) {
      continue;
    }
    const clip = getTagClipRect(grid);
    const top = Math.max(0, clip?.top ?? 0);
    const bottom = Math.min(window.innerHeight, clip?.bottom ?? window.innerHeight);
    if (bottom <= top) {
      continue;
    }

    // Fixed-size tracks let us jump directly to the visible rows, even deep in a large category.
    const style = window.getComputedStyle(grid);
    const cardHeight = cards[0].offsetHeight;
    const pitch = cardHeight + (Number.parseFloat(style.rowGap) || 0);
    if (pitch <= 0) {
      continue;
    }
    const columns = getGridColumnCount(grid);
    const gridTop = grid.getBoundingClientRect().top;
    const start = Math.max(0, Math.floor((top - gridTop) / pitch) - 1) * columns;
    const row = grid.closest(".category-row");
    const collapsedLimit = clip && row.classList.contains("has-overflow") && !row.classList.contains("is-expanded")
      ? columns * getCollapsedRowCount(row)
      : cards.length;
    const end = Math.min(cards.length, collapsedLimit, (Math.ceil((bottom - gridTop) / pitch) + 1) * columns);
    for (let index = start; index < end; index++) {
      const card = cards[index];
      if (card === tagPointerDrag.card) {
        continue;
      }
      const rect = card.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight && isRectVisibleIn(rect, clip)) {
        positions.set(card, rect);
      }
    }
  }
  return positions;
}

// Keeps each row's collapsed clipping in step with its live card count while dragging,
// without touching the saved expanded state (a full render follows the drop).
function syncTagRowOverflowDuringDrag(grids) {
  const layouts = grids.map((grid) => {
    const row = grid.closest(".category-row");
    const columns = getGridColumnCount(grid);
    const count = grid.childElementCount;
    const hasOverflow = count > columns * getCollapsedRowCount(row);
    return { row, hasOverflow, rowCount: Math.max(1, Math.ceil(count / columns)) };
  });
  layouts.forEach(({ row, hasOverflow, rowCount }) => {
    row.classList.toggle("has-overflow", hasOverflow);
    row.classList.toggle("is-expanded", hasOverflow && expandedCategoryIds.has(row.dataset.categoryId));
    row.style.setProperty("--category-rows", String(rowCount));
  });
}

function runTagReflowAnimation(card, keyframes, duration, easing) {
  const animation = card.animate(keyframes, { duration, easing });
  tagReflowAnimations.set(card, animation);
}

function shrinkOutTagCardCopy(card, rect) {
  const copy = card.cloneNode(true);
  copy.classList.add("tag-reflow-copy");
  copy.removeAttribute("href");
  copy.setAttribute("aria-hidden", "true");
  copy.style.width = `${rect.width}px`;
  copy.style.height = `${rect.height}px`;
  copy.style.setProperty("--tile-size", `${rect.width}px`);
  copy.style.left = `${rect.left}px`;
  copy.style.top = `${rect.top}px`;
  document.body.appendChild(copy);
  copy.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.6)" }], {
    duration: TAG_POP_DURATION_MS,
    easing: "ease-in",
    fill: "forwards",
  });
  window.setTimeout(() => copy.remove(), TAG_POP_DURATION_MS + 40);
}

function getTagClipRect(node) {
  const links = node.closest(".category-links");
  if (!links || window.getComputedStyle(links).overflowY === "visible") {
    return null;
  }
  return links.getBoundingClientRect();
}

function isRectVisibleIn(rect, clipRect) {
  if (!clipRect) {
    return true;
  }
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  return (
    centerX >= clipRect.left &&
    centerX <= clipRect.right &&
    centerY >= clipRect.top &&
    centerY <= clipRect.bottom
  );
}

function autoScrollDuringTagDrag(pointerY) {
  const bounds = tagStage.getBoundingClientRect();
  let delta = 0;
  if (pointerY < bounds.top + TAG_DRAG_AUTOSCROLL_EDGE) {
    delta = -Math.ceil((bounds.top + TAG_DRAG_AUTOSCROLL_EDGE - pointerY) / 6);
  } else if (pointerY > bounds.bottom - TAG_DRAG_AUTOSCROLL_EDGE) {
    delta = Math.ceil((pointerY - (bounds.bottom - TAG_DRAG_AUTOSCROLL_EDGE)) / 6);
  }
  if (!delta) {
    return false;
  }
  const before = tagStage.scrollTop;
  tagStage.scrollTop += delta;
  return tagStage.scrollTop !== before;
}

async function finishTagPointerDrag(commit) {
  const action = commit && tagPointerDrag.zone?.dataset.tagAction;
  // Action drops roll back both live reordering and deferred previews.
  if (action) commit = false;
  tagPointerDrag.zone?.classList.remove("is-target");
  tagPointerDrag.zone = null;
  document.querySelector(".tag-drop-actions").classList.remove("is-visible");
  const { card, ghost, originParent, originNext, originCategoryId } = tagPointerDrag;
  const linkId = card.dataset.linkId;
  detachTagPointerListeners();
  window.cancelAnimationFrame(tagPointerDrag.frame);
  tagPointerDrag.frame = 0;
  tagPointerDrag.active = false;
  tagPointerDrag.settling = true;

  const { deferred, dropTarget } = tagPointerDrag;
  if (deferred) {
    const grid = commit && dropTarget?.grid.isConnected ? dropTarget.grid : originParent;
    const before = dropTarget?.before;
    const sliding = tagBoard.querySelectorAll(".is-sliding-slot, .is-wrapping-slot");
    if (card.isConnected && grid?.isConnected) {
      animateTagReflow(() => {
        sliding.forEach((node) => {
          tagReflowAnimations.get(node)?.cancel();
          node.classList.remove("is-sliding-slot", "is-wrapping-slot");
          node.style.translate = "";
        });
        if (commit && dropTarget && before !== card && (!before || before.parentElement === grid)) {
          grid.insertBefore(card, before);
        }
      }, grid);
    }
    tagPointerDrag.previewCards = null;
  } else if (!commit && originParent?.isConnected) {
    animateTagReflow(
      () => originParent.insertBefore(card, originNext?.parentElement === originParent ? originNext : null),
      originParent
    );
  }

  if (action) {
    // Keep the source slot invisible while the confirmation is open. Only cancel restores it.
    ghost.remove();
    tagBoard.classList.remove("is-tag-pointer-dragging");
    document.body.classList.remove("is-tag-dragging");
    try {
      if (action === "edit") openQuickAdd(originCategoryId, linkId);
      if (action === "delete") await confirmTagDeletion(originCategoryId, linkId, card);
    } finally {
      card.classList.remove("is-drag-placeholder");
      resetTagPointerDrag();
      if (!deferred && card.isConnected) renderTagBoard();
    }
    return;
  }

  ghost.classList.remove("is-over-action");
  const targetRect = card.getBoundingClientRect();
  ghost.classList.add("is-settling");
  ghost.classList.remove("is-lifted");
  ghost.style.translate = `${targetRect.left}px ${targetRect.top}px`;

  window.setTimeout(() => {
    ghost.remove();
    card.classList.remove("is-drag-placeholder");
    tagBoard.classList.remove("is-tag-pointer-dragging");
    document.body.classList.remove("is-tag-dragging");
    const targetCategoryId = card.closest(".category-row")?.dataset.categoryId || "";
    let nextCard = card.nextElementSibling;
    while (nextCard && !nextCard.classList.contains("tag-card")) {
      nextCard = nextCard.nextElementSibling;
    }
    const beforeLinkId = nextCard?.dataset.linkId || "";
    resetTagPointerDrag();

    const moved = commit && targetCategoryId
      ? moveLinkBefore(originCategoryId, linkId, targetCategoryId, beforeLinkId)
      : null;
    if (!moved) {
      if (deferred) return;
      // Restore any temporary grids / hidden empty states created while hovering.
      renderTagBoard();
      return;
    }
    if (deferred && card.isConnected && !homeTagSearchQuery) {
      card.dataset.categoryId = targetCategoryId;
      lastTagBoardRenderKey = getTagBoardRenderKey(moved);
      if (targetCategoryId !== originCategoryId) queueTagOverflowLayoutUpdate();
    }
    updateState({ categories: moved })
      .then(() => {
        showNotice("标签位置已保存到本地", "success");
      })
      .catch((error) => {
        console.error(error);
        renderTagBoard();
        showNotice("标签位置保存失败，请重试", "error");
      });
  }, TAG_SETTLE_DURATION_MS);
}

async function confirmTagDeletion(categoryId, linkId, card) {
  if (!authState.loggedIn) {
    openAuthModal(authState.userCount === 0 ? AUTH_MODE_REGISTER : AUTH_MODE_LOGIN);
    return;
  }
  const category = appState.categories.find((item) => item.id === categoryId);
  const link = category?.links.find((item) => item.id === linkId);
  if (!link) return;
  const confirmed = await openConfirmDialog({
    title: "删除标签",
    message: `确定从「${category.name}」删除「${link.label}」吗？`,
    confirmText: "删除",
    tone: "danger",
  });
  if (!confirmed || !authState.loggedIn) return;
  const categories = appState.categories.map((item) => item.id === categoryId
    ? { ...item, links: item.links.filter((entry) => entry.id !== linkId) }
    : item);
  try {
    // Keep the existing nodes for the gap-closing animation. Filtered rows may disappear entirely.
    if (card.isConnected && !homeTagSearchQuery) {
      const grid = card.parentElement;
      animateTagReflow(() => card.remove(), grid);
      lastTagBoardRenderKey = getTagBoardRenderKey(categories);
      queueTagOverflowLayoutUpdate();
    }
    await updateState({ categories });
    showNotice(`已删除「${link.label}」`, "deleted");
  } catch (error) {
    console.error(error);
    renderTagBoard();
    showNotice("删除失败，请重试", "error");
  }
}

function detachTagPointerListeners() {
  window.removeEventListener("resize", invalidateDragSlots);
  invalidateDragSlots();
  window.removeEventListener("pointermove", handleTagPointerMove);
  window.removeEventListener("pointerup", handleTagPointerUp);
  window.removeEventListener("pointercancel", handleTagPointerCancel);
  window.removeEventListener("keydown", handleTagDragKeydown);
}

function resetTagPointerDrag() {
  detachTagPointerListeners();
  window.clearTimeout(tagPointerDrag.holdTimer);
  Object.assign(tagPointerDrag, {
    pointerId: null,
    card: null,
    ghost: null,
    active: false,
    settling: false,
    holdTimer: 0,
    originParent: null,
    originNext: null,
    dropTarget: null,
    deferred: false,
    lastTargetCard: null,
  });
}

function moveLinkBefore(fromCategoryId, linkId, toCategoryId, beforeLinkId = "") {
  const categories = appState.categories;
  const fromCategory = categories.find((item) => item.id === fromCategoryId);
  const toCategory = categories.find((item) => item.id === toCategoryId);
  const fromIndex = fromCategory?.links.findIndex((item) => item.id === linkId) ?? -1;
  if (!toCategory || fromIndex < 0) {
    return null;
  }

  const fromLinks = fromCategory.links.slice();
  const [moved] = fromLinks.splice(fromIndex, 1);
  const sameCategory = fromCategory === toCategory;
  const toLinks = sameCategory ? fromLinks : toCategory.links.slice();
  const beforeIndex = beforeLinkId ? toLinks.findIndex((item) => item.id === beforeLinkId) : -1;
  const insertIndex = beforeIndex < 0 ? toLinks.length : beforeIndex;
  if (sameCategory && fromIndex === insertIndex) {
    return null;
  }
  toLinks.splice(insertIndex, 0, moved);
  return categories.map((category) => {
    if (category === toCategory) return { ...category, links: toLinks };
    if (category === fromCategory) return { ...category, links: fromLinks };
    return category;
  });
}

// ---- Category row drag (whole row lifts and moves vertically; others slide aside) ----
function handleRowPointerDown(event) {
  if (event.button !== 0 || rowPointerDrag.row || rowPointerDrag.settling || tagPointerDrag.card || homeTagSearchQuery) {
    return;
  }
  const handle = event.target instanceof Element ? event.target.closest("[data-category-drag-handle]") : null;
  const row = handle?.closest(".category-row");
  if (!row || tagBoard.querySelectorAll(".category-row").length < 2) {
    return;
  }

  Object.assign(rowPointerDrag, {
    pointerId: event.pointerId,
    pointerType: event.pointerType || "mouse",
    row,
    active: false,
    startX: event.clientX,
    startY: event.clientY,
    pointerY: event.clientY,
  });
  if (rowPointerDrag.pointerType !== "mouse") {
    rowPointerDrag.holdTimer = window.setTimeout(startRowPointerDrag, ROW_DRAG_TOUCH_HOLD_MS);
  }
  window.addEventListener("pointermove", handleRowPointerMove);
  window.addEventListener("pointerup", handleRowPointerUp);
  window.addEventListener("pointercancel", handleRowPointerCancel);
  window.addEventListener("keydown", handleRowDragKeydown);
}

function handleRowPointerMove(event) {
  if (event.pointerId !== rowPointerDrag.pointerId) {
    return;
  }
  rowPointerDrag.pointerY = event.clientY;
  const distance = Math.hypot(event.clientX - rowPointerDrag.startX, event.clientY - rowPointerDrag.startY);
  if (!rowPointerDrag.active) {
    if (rowPointerDrag.pointerType === "mouse") {
      if (distance >= TAG_DRAG_START_DISTANCE) {
        startRowPointerDrag();
      }
    } else if (distance > TAG_DRAG_TOUCH_SLOP) {
      resetRowPointerDrag();
    }
    return;
  }
  event.preventDefault();
  scheduleRowDragFrame();
}

function handleRowPointerUp(event) {
  if (event.pointerId !== rowPointerDrag.pointerId) {
    return;
  }
  if (rowPointerDrag.active) {
    finishRowPointerDrag(true);
  } else {
    resetRowPointerDrag();
  }
}

function handleRowPointerCancel(event) {
  if (event.pointerId !== rowPointerDrag.pointerId) {
    return;
  }
  if (rowPointerDrag.active) {
    finishRowPointerDrag(false);
  } else {
    resetRowPointerDrag();
  }
}

function handleRowDragKeydown(event) {
  if (event.key === "Escape" && rowPointerDrag.active) {
    event.preventDefault();
    finishRowPointerDrag(false);
  }
}

function startRowPointerDrag() {
  const { row } = rowPointerDrag;
  window.clearTimeout(rowPointerDrag.holdTimer);
  rowPointerDrag.holdTimer = 0;
  if (!row?.isConnected || rowPointerDrag.active) {
    return;
  }

  const rect = row.getBoundingClientRect();
  const ghost = row.cloneNode(true);
  ghost.classList.add("category-row-ghost");
  ghost.setAttribute("aria-hidden", "true");
  ghost.querySelectorAll("a[href]").forEach((link) => link.removeAttribute("href"));
  ghost.style.width = `${rect.width}px`;
  ghost.style.translate = `${rect.left}px ${rect.top}px`;
  ghost.style.transformOrigin = `${rowPointerDrag.startX - rect.left}px ${rowPointerDrag.startY - rect.top}px`;
  document.body.appendChild(ghost);

  Object.assign(rowPointerDrag, {
    active: true,
    ghost,
    offsetY: rowPointerDrag.startY - rect.top,
    ghostLeft: rect.left,
    originNext: row.nextElementSibling,
  });
  row.classList.add("is-row-placeholder");
  tagBoard.classList.add("is-row-dragging");
  document.body.classList.add("is-tag-dragging");
  window.requestAnimationFrame(() => ghost.classList.add("is-lifted"));
  if (rowPointerDrag.pointerType !== "mouse") {
    navigator.vibrate?.(8);
  }
  scheduleRowDragFrame();
}

function scheduleRowDragFrame() {
  if (rowPointerDrag.frame) {
    return;
  }
  rowPointerDrag.frame = window.requestAnimationFrame(() => {
    rowPointerDrag.frame = 0;
    if (!rowPointerDrag.active) {
      return;
    }
    const { ghost, ghostLeft, pointerY, offsetY } = rowPointerDrag;
    // Locked to the vertical axis, like reordering a list on iOS.
    ghost.style.translate = `${ghostLeft}px ${pointerY - offsetY}px`;
    updateRowDragPlaceholder(pointerY - offsetY + rowPointerDrag.row.offsetHeight / 2);
    if (autoScrollDuringTagDrag(pointerY)) {
      scheduleRowDragFrame();
    }
  });
}

function updateRowDragPlaceholder(ghostCenterY) {
  const placeholder = rowPointerDrag.row;
  const boardTop = tagBoard.getBoundingClientRect().top;
  // Layout positions (offsetTop) ignore the rows' in-flight FLIP transforms, so targets don't jitter.
  const otherRows = Array.from(tagBoard.querySelectorAll(".category-row")).filter((row) => row !== placeholder);
  const beforeRow =
    otherRows.find((row) => ghostCenterY < boardTop + row.offsetTop + row.offsetHeight / 2) || null;

  let currentNext = placeholder.nextElementSibling;
  while (currentNext && !currentNext.classList.contains("category-row")) {
    currentNext = currentNext.nextElementSibling;
  }
  if (beforeRow === currentNext) {
    return;
  }
  animateRowReflow(() => tagBoard.insertBefore(placeholder, beforeRow));
}

function animateRowReflow(mutate) {
  const rows = Array.from(tagBoard.querySelectorAll(".category-row"));
  const firstRects = new Map(rows.map((row) => [row, row.getBoundingClientRect()]));
  rows.forEach((row) => {
    row.getAnimations().forEach((animation) => {
      if (animation.id === "row-reflow") {
        animation.cancel();
      }
    });
  });
  mutate();
  rows.forEach((row) => {
    if (row === rowPointerDrag.row) {
      return;
    }
    const first = firstRects.get(row);
    const deltaY = first.top - row.getBoundingClientRect().top;
    if (Math.abs(deltaY) < 0.5) {
      return;
    }
    const animation = row.animate(
      [{ transform: `translateY(${deltaY}px)` }, { transform: "translateY(0)" }],
      { duration: TAG_REFLOW_DURATION_MS, easing: TAG_REFLOW_EASING }
    );
    animation.id = "row-reflow";
  });
}

function finishRowPointerDrag(commit) {
  const { row, ghost, originNext } = rowPointerDrag;
  detachRowPointerListeners();
  window.cancelAnimationFrame(rowPointerDrag.frame);
  rowPointerDrag.frame = 0;
  rowPointerDrag.active = false;
  rowPointerDrag.settling = true;

  if (!commit) {
    animateRowReflow(() => tagBoard.insertBefore(row, originNext?.parentElement === tagBoard ? originNext : null));
  }

  const target = row.getBoundingClientRect();
  ghost.classList.add("is-settling");
  ghost.classList.remove("is-lifted");
  ghost.style.translate = `${target.left}px ${target.top}px`;

  window.setTimeout(() => {
    ghost.remove();
    row.classList.remove("is-row-placeholder");
    tagBoard.classList.remove("is-row-dragging");
    document.body.classList.remove("is-tag-dragging");
    const order = Array.from(tagBoard.querySelectorAll(".category-row")).map((item) => item.dataset.categoryId);
    resetRowPointerDrag();

    const moved = commit ? reorderCategoriesToMatch(order) : null;
    if (!moved) {
      return;
    }
    updateState({ categories: moved })
      .then(() => {
        showNotice("分类顺序已保存到本地", "success");
      })
      .catch((error) => {
        console.error(error);
        showNotice("分类顺序保存失败，请重试", "error");
      });
  }, TAG_SETTLE_DURATION_MS);
}

function detachRowPointerListeners() {
  window.removeEventListener("pointermove", handleRowPointerMove);
  window.removeEventListener("pointerup", handleRowPointerUp);
  window.removeEventListener("pointercancel", handleRowPointerCancel);
  window.removeEventListener("keydown", handleRowDragKeydown);
}

function resetRowPointerDrag() {
  detachRowPointerListeners();
  window.clearTimeout(rowPointerDrag.holdTimer);
  Object.assign(rowPointerDrag, {
    pointerId: null,
    row: null,
    ghost: null,
    active: false,
    settling: false,
    holdTimer: 0,
    originNext: null,
  });
}

function reorderCategoriesToMatch(categoryIds) {
  const byId = new Map(appState.categories.map((category) => [category.id, category]));
  const ordered = categoryIds.map((id) => byId.get(id)).filter(Boolean);
  // Categories not on the board (none today, but keep them rather than drop them) stay at the end.
  appState.categories.forEach((category) => {
    if (!ordered.includes(category)) {
      ordered.push(category);
    }
  });
  const before = appState.categories.map((category) => category.id).join("|");
  const after = ordered.map((category) => category.id).join("|");
  return before === after ? null : structuredClone(ordered);
}
