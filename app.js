(() => {
  "use strict";

  const DATA = window.BOOK_DATA;
  if (!DATA) {
    document.getElementById("app").innerHTML =
      '<div style="padding:48px;text-align:center;">Не найден файл book-data.js. Запустите <code>python build_site.py</code>.</div>';
    return;
  }

  const STORAGE_KEY = "pepel_reader_state_v1";
  const DEFAULT_STATE = {
    theme: "paper",
    fontSize: 19,
    lineHeight: 1.68,
    align: "justify",
    lastChapter: null,
    read: {},
    scroll: {},
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...parsed,
        read: parsed.read && typeof parsed.read === "object" ? parsed.read : {},
        scroll: parsed.scroll && typeof parsed.scroll === "object" ? parsed.scroll : {},
      };
    } catch {
      return { ...DEFAULT_STATE };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }

  const state = loadState();

  // Optional query param ?theme=paper|sepia|ash (handy for sharing/testing)
  const params = new URLSearchParams(window.location.search);
  const queryTheme = params.get("theme");
  if (queryTheme && ["paper", "sepia", "ash"].includes(queryTheme)) {
    state.theme = queryTheme;
  }

  // DOM refs
  const htmlEl = document.documentElement;
  const appEl = document.getElementById("app");
  const headerEl = document.getElementById("siteHeader");
  const headerSep = document.getElementById("headerSep");
  const headerCurrent = document.getElementById("headerCurrent");
  const progressBar = document.getElementById("progressBar");
  const btnGallery = document.getElementById("btnGallery");

  const btnToc = document.getElementById("btnToc");
  const btnCloseDrawer = document.getElementById("btnCloseDrawer");
  const tocDrawer = document.getElementById("tocDrawer");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const drawerList = document.getElementById("drawerList");

  const btnSettings = document.getElementById("btnSettings");
  const settingsPopover = document.getElementById("settingsPopover");
  const fontDec = document.getElementById("fontDec");
  const fontInc = document.getElementById("fontInc");
  const fontVal = document.getElementById("fontVal");
  const btnResetProgress = document.getElementById("btnResetProgress");

  const lightbox = document.getElementById("lightbox");
  const lbImg = document.getElementById("lbImg");
  const lbCounter = document.getElementById("lbCounter");
  const lbText = document.getElementById("lbText");
  const lbChapterLink = document.getElementById("lbChapterLink");
  const lbClose = document.getElementById("lbClose");
  const lbPrev = document.getElementById("lbPrev");
  const lbNext = document.getElementById("lbNext");

  let activeView = "cover";
  let activeChapterIdx = -1;
  let activeGalleryIdx = 0;
  let lastScrollY = 0;
  let scrollSaveTimer = null;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applyAppearance() {
    htmlEl.setAttribute("data-theme", state.theme);
    htmlEl.style.setProperty("--reader-font-size", `${state.fontSize}px`);
    htmlEl.style.setProperty("--reader-line-height", String(state.lineHeight));
    htmlEl.style.setProperty("--reader-align", state.align);
    fontVal.textContent = `${state.fontSize} px`;

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.setTheme === state.theme);
    });
    document.querySelectorAll("[data-set-lh]").forEach((btn) => {
      btn.classList.toggle("is-active", Math.abs(parseFloat(btn.dataset.setLh) - state.lineHeight) < 0.02);
    });
    document.querySelectorAll("[data-set-align]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.setAlign === state.align);
    });
  }

  function renderDrawer() {
    const items = DATA.chapters.map((ch) => {
      const isCurrent = activeView === "chapter" && ch.index === activeChapterIdx;
      const isRead = !!state.read[ch.id];
      const cls = [
        isCurrent ? "is-current" : "",
        isRead ? "is-read" : "",
      ].filter(Boolean).join(" ");
      return `
        <li class="${cls}">
          <a href="#${ch.id}">
            <span>
              <span class="drawer-ch-kicker">${escapeHtml(ch.kicker)}</span>
              <span class="drawer-ch-title">${escapeHtml(ch.title)}</span>
            </span>
            <span class="drawer-ch-meta">
              ${ch.hasIllustration ? '<span class="toc-art-mark" title="С иллюстрацией">✦</span>' : ""}
              ${isRead ? '<span class="toc-read-mark" title="Прочитано"></span>' : `${ch.readMinutes} мин`}
            </span>
          </a>
        </li>
      `;
    });
    drawerList.innerHTML = items.join("");
  }

  function openDrawer() {
    closeSettings();
    renderDrawer();
    drawerBackdrop.hidden = false;
    tocDrawer.classList.add("is-open");
    tocDrawer.setAttribute("aria-hidden", "false");
    btnToc.setAttribute("aria-expanded", "true");
    const cur = tocDrawer.querySelector(".is-current");
    if (cur) cur.scrollIntoView({ block: "center" });
  }

  function closeDrawer() {
    drawerBackdrop.hidden = true;
    tocDrawer.classList.remove("is-open");
    tocDrawer.setAttribute("aria-hidden", "true");
    btnToc.setAttribute("aria-expanded", "false");
  }

  function toggleSettings() {
    const isHidden = settingsPopover.hidden;
    if (isHidden) {
      closeDrawer();
      settingsPopover.hidden = false;
      btnSettings.setAttribute("aria-expanded", "true");
    } else {
      closeSettings();
    }
  }

  function closeSettings() {
    settingsPopover.hidden = true;
    btnSettings.setAttribute("aria-expanded", "false");
  }

  function openLightbox(idx) {
    if (!DATA.gallery.length) return;
    activeGalleryIdx = (idx + DATA.gallery.length) % DATA.gallery.length;
    const item = DATA.gallery[activeGalleryIdx];
    lbImg.src = item.src;
    lbImg.alt = item.caption;
    lbCounter.textContent = `${activeGalleryIdx + 1} / ${DATA.gallery.length}`;
    lbText.textContent = item.caption;
    lbChapterLink.href = `#${item.chapterId}`;
    lbChapterLink.textContent = item.chapterId === "cover" ? "К обложке" : `Открыть в главе →`;
    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lbImg.src = "";
    document.body.style.overflow = "";
  }

  function renderCover() {
    activeView = "cover";
    activeChapterIdx = -1;
    headerSep.hidden = true;
    headerCurrent.hidden = true;
    headerCurrent.textContent = "";
    btnGallery.classList.remove("is-active");
    headerEl.classList.remove("is-hidden");
    progressBar.style.width = "0%";
    document.title = `${DATA.meta.title} — ${DATA.meta.volume}`;

    const lastCh = state.lastChapter
      ? DATA.chapters.find((c) => c.id === state.lastChapter)
      : null;

    const primaryHref = lastCh ? `#${lastCh.id}` : `#${DATA.chapters[0].id}`;
    const primaryLabel = lastCh
      ? `Продолжить: ${lastCh.title}`
      : "Начать чтение";

    const readCount = Object.keys(state.read).filter((id) => state.read[id]).length;
    const readNote = readCount > 0 ? ` · прочитано ${readCount} из ${DATA.chapters.length}` : "";

    const tocHtml = DATA.chapters.map((ch) => {
      const isRead = !!state.read[ch.id];
      return `
        <li class="toc-item ${isRead ? "is-read" : ""}">
          <a href="#${ch.id}">
            <span>
              <span class="toc-item-kicker">${escapeHtml(ch.kicker)}</span>
              <span class="toc-item-title">${escapeHtml(ch.title)}</span>
            </span>
            <span class="toc-item-meta">
              ${ch.hasIllustration ? '<span class="toc-art-mark" title="В главе есть иллюстрация">✦</span>' : ""}
              ${isRead ? '<span class="toc-read-mark" title="Прочитано"></span>' : ""}
              <span>${ch.readMinutes} мин</span>
            </span>
          </a>
        </li>
      `;
    }).join("");

    appEl.innerHTML = `
      <div class="cover-wrap">
        <section class="cover-spread" aria-label="Титульный разворот">
          <div class="cover-book-frame" data-gallery-idx="0" role="button" tabindex="0" aria-label="Увеличить обложку">
            <img src="${escapeHtml(DATA.meta.cover)}" alt="Обложка: ${escapeHtml(DATA.meta.title)}" />
          </div>
          <div class="cover-editorial">
            <div class="cover-series">${escapeHtml(DATA.meta.series)} · ${escapeHtml(DATA.meta.volume)}</div>
            <h1 class="cover-title">${escapeHtml(DATA.meta.title)}</h1>
            <p class="cover-edition">${escapeHtml(DATA.meta.edition)}</p>
            <div class="cover-rule" aria-hidden="true"></div>
            <blockquote class="cover-epigraph">«${escapeHtml(DATA.meta.epigraph)}»</blockquote>
            <div class="cover-actions">
              <a href="${primaryHref}" class="btn-primary">${escapeHtml(primaryLabel)}</a>
              <a href="#toc" id="scrollToToc" class="text-link">Оглавление</a>
              <a href="#gallery" class="text-link">Иллюстрации (${DATA.meta.totalIllustrations})</a>
            </div>
            <p class="cover-colophon-note">
              ${escapeHtml(DATA.meta.styleCredit)}. Главы с отметкой <span class="toc-art-mark">✦</span> содержат цветные вклейки.${escapeHtml(readNote)}
            </p>
          </div>
        </section>

        <section class="toc-section" id="toc" aria-labelledby="tocHeading">
          <div class="toc-header">
            <h2 class="toc-heading" id="tocHeading">Содержание</h2>
            <div class="toc-meta">${DATA.meta.totalChapters} разделов · ~${Math.round(DATA.meta.totalWords / 1000)} тыс. слов · ${DATA.meta.totalIllustrations} иллюстраций</div>
          </div>
          <ol class="toc-grid">${tocHtml}</ol>
        </section>
      </div>
    `;

    const scrollToToc = document.getElementById("scrollToToc");
    if (scrollToToc) {
      scrollToToc.addEventListener("click", (e) => {
        e.preventDefault();
        const target = document.getElementById("toc");
        if (target) target.scrollIntoView({ behavior: "smooth" });
      });
    }

    bindPlateTriggers();
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function renderChapter(chIdx) {
    const ch = DATA.chapters[chIdx];
    if (!ch) {
      renderCover();
      return;
    }

    activeView = "chapter";
    activeChapterIdx = chIdx;
    state.lastChapter = ch.id;
    saveState();

    headerSep.hidden = false;
    headerCurrent.hidden = false;
    headerCurrent.textContent = `${ch.kicker} — ${ch.title}`;
    btnGallery.classList.remove("is-active");
    headerEl.classList.remove("is-hidden");
    document.title = `${ch.title} — ${DATA.meta.title}`;

    const prev = chIdx > 0 ? DATA.chapters[chIdx - 1] : null;
    const next = chIdx < DATA.chapters.length - 1 ? DATA.chapters[chIdx + 1] : null;

    const prevHtml = prev
      ? `<a href="#${prev.id}" class="pager-link"><span class="pager-dir">← Предыдущая</span><span class="pager-title">${escapeHtml(prev.title)}</span></a>`
      : `<div class="pager-spacer"></div>`;

    const nextHtml = next
      ? `<a href="#${next.id}" class="pager-link is-next"><span class="pager-dir">Следующая →</span><span class="pager-title">${escapeHtml(next.title)}</span></a>`
      : `<a href="#gallery" class="pager-link is-next"><span class="pager-dir">Все иллюстрации →</span><span class="pager-title">Галерея Тома I</span></a>`;

    // Inject quiet byline right after main h1 if present
    const byline = `<div class="chapter-byline">${ch.readMinutes} мин чтения · ${ch.words.toLocaleString("ru-RU")} слов${ch.hasIllustration ? ` · вклейка ×${ch.illustrationCount}` : ""}</div>`;
    const bodyWithMeta = ch.html.replace(
      /(<h1 class="chapter-title">[\s\S]*?<\/h1>)/,
      `$1\n${byline}`
    );

    appEl.innerHTML = `
      <div class="reader-shell">
        <article class="chapter-article" data-chapter-id="${ch.id}">
          ${bodyWithMeta}
        </article>
        <nav class="chapter-pager" aria-label="Переход между главами">
          ${prevHtml}
          ${nextHtml}
        </nav>
      </div>
    `;

    bindPlateTriggers();

    // Restore saved scroll position if user was mid-chapter
    const savedRatio = state.scroll[ch.id] || 0;
    requestAnimationFrame(() => {
      if (savedRatio > 0.04 && savedRatio < 0.96) {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        window.scrollTo({ top: Math.round(maxScroll * savedRatio), behavior: "auto" });
      } else {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
      updateScrollProgress();
    });
  }

  function renderGallery() {
    activeView = "gallery";
    activeChapterIdx = -1;
    headerSep.hidden = false;
    headerCurrent.hidden = false;
    headerCurrent.textContent = "Галерея иллюстраций";
    btnGallery.classList.add("is-active");
    headerEl.classList.remove("is-hidden");
    progressBar.style.width = "0%";
    document.title = `Иллюстрации — ${DATA.meta.title}`;

    const cards = DATA.gallery.map((item) => `
      <figure class="gallery-card">
        <div class="gallery-img-wrap" data-gallery-idx="${item.index}" role="button" tabindex="0" aria-label="Открыть иллюстрацию: ${escapeHtml(item.caption)}">
          <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.caption)}" loading="lazy" />
        </div>
        <figcaption class="gallery-caption">
          <span class="gallery-caption-text">${escapeHtml(item.caption)}</span>
          <a href="#${item.chapterId}" class="gallery-caption-link">
            ${item.chapterId === "cover" ? "Титульный лист →" : `${escapeHtml(item.chapterLabel)} →`}
          </a>
        </figcaption>
      </figure>
    `).join("");

    appEl.innerHTML = `
      <div class="gallery-wrap">
        <div class="gallery-head">
          <div class="gallery-kicker">${escapeHtml(DATA.meta.volume)} · Вклейки</div>
          <h1 class="gallery-title">Галерея иллюстраций</h1>
          <p class="gallery-desc">${escapeHtml(DATA.meta.styleCredit)}. Нажмите на любую иллюстрацию, чтобы открыть её на весь экран и листать стрелками.</p>
        </div>
        <div class="gallery-grid">${cards}</div>
      </div>
    `;

    bindPlateTriggers();
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function bindPlateTriggers() {
    appEl.querySelectorAll("[data-gallery-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = parseInt(el.dataset.galleryIdx, 10);
        if (!Number.isNaN(idx)) openLightbox(idx);
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const idx = parseInt(el.dataset.galleryIdx, 10);
          if (!Number.isNaN(idx)) openLightbox(idx);
        }
      });
    });
  }

  function route() {
    closeDrawer();
    closeSettings();
    if (!lightbox.hidden) closeLightbox();

    const hash = window.location.hash || "#cover";
    if (hash === "#cover" || hash === "#" || hash === "") {
      renderCover();
      return;
    }
    if (hash === "#gallery") {
      renderGallery();
      return;
    }
    const m = hash.match(/^#ch-(\d+)$/);
    if (m) {
      const idx = parseInt(m[1], 10);
      if (idx >= 0 && idx < DATA.chapters.length) {
        renderChapter(idx);
        return;
      }
    }
    renderCover();
  }

  function updateScrollProgress() {
    const y = window.scrollY;
    if (activeView === "chapter") {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, y / maxScroll));
      progressBar.style.width = `${(ratio * 100).toFixed(1)}%`;

      // Autohide minimal header on downward scroll
      if (y > 90 && y > lastScrollY + 6 && settingsPopover.hidden) {
        headerEl.classList.add("is-hidden");
      } else if (y < lastScrollY - 6 || y < 60) {
        headerEl.classList.remove("is-hidden");
      }

      // Save scroll ratio and mark read when >= 86%
      const ch = DATA.chapters[activeChapterIdx];
      if (ch) {
        clearTimeout(scrollSaveTimer);
        scrollSaveTimer = setTimeout(() => {
          state.scroll[ch.id] = ratio >= 0.96 ? 0 : Number(ratio.toFixed(3));
          if (ratio >= 0.86) {
            state.read[ch.id] = true;
          }
          saveState();
        }, 180);
      }
    } else {
      headerEl.classList.remove("is-hidden");
      progressBar.style.width = "0%";
    }
    lastScrollY = y;
  }

  // Event bindings
  window.addEventListener("hashchange", route);
  window.addEventListener("scroll", updateScrollProgress, { passive: true });

  // Reveal header when mouse hovers top edge
  window.addEventListener("mousemove", (e) => {
    if (e.clientY <= 18) headerEl.classList.remove("is-hidden");
  }, { passive: true });

  btnToc.addEventListener("click", () => {
    if (tocDrawer.classList.contains("is-open")) closeDrawer();
    else openDrawer();
  });
  btnCloseDrawer.addEventListener("click", closeDrawer);
  drawerBackdrop.addEventListener("click", closeDrawer);

  btnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSettings();
  });

  document.addEventListener("click", (e) => {
    if (!settingsPopover.hidden && !settingsPopover.contains(e.target) && !btnSettings.contains(e.target)) {
      closeSettings();
    }
  });

  document.querySelectorAll("[data-set-theme]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.theme = btn.dataset.setTheme;
      applyAppearance();
      saveState();
    });
  });

  fontDec.addEventListener("click", () => {
    state.fontSize = Math.max(15, state.fontSize - 1);
    applyAppearance();
    saveState();
  });

  fontInc.addEventListener("click", () => {
    state.fontSize = Math.min(26, state.fontSize + 1);
    applyAppearance();
    saveState();
  });

  document.querySelectorAll("[data-set-lh]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.lineHeight = parseFloat(btn.dataset.setLh);
      applyAppearance();
      saveState();
    });
  });

  document.querySelectorAll("[data-set-align]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.align = btn.dataset.setAlign;
      applyAppearance();
      saveState();
    });
  });

  btnResetProgress.addEventListener("click", () => {
    state.lastChapter = null;
    state.read = {};
    state.scroll = {};
    saveState();
    if (activeView === "cover") renderCover();
    else renderDrawer();
  });

  // Lightbox bindings
  lbClose.addEventListener("click", closeLightbox);
  lbPrev.addEventListener("click", () => openLightbox(activeGalleryIdx - 1));
  lbNext.addEventListener("click", () => openLightbox(activeGalleryIdx + 1));
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  lbChapterLink.addEventListener("click", () => closeLightbox());

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (!lightbox.hidden) {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") openLightbox(activeGalleryIdx - 1);
      else if (e.key === "ArrowRight") openLightbox(activeGalleryIdx + 1);
      return;
    }
    if (e.key === "Escape") {
      closeDrawer();
      closeSettings();
      return;
    }
    if (activeView === "chapter" && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft" && activeChapterIdx > 0) {
        window.location.hash = `#${DATA.chapters[activeChapterIdx - 1].id}`;
      } else if (e.key === "ArrowRight" && activeChapterIdx < DATA.chapters.length - 1) {
        window.location.hash = `#${DATA.chapters[activeChapterIdx + 1].id}`;
      }
    }
  });

  // Init
  applyAppearance();
  route();
})();
