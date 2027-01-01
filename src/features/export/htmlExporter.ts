import { i18n } from "@lingui/core";
import { t } from "@lingui/core/macro";
import download from "~/components/file-downloader";
import ErdDocument from "~/models/ErdDocument";
import { calculateImageArea } from "~/features/canvas/canvasArea";
import { serializePerspective } from "~/features/export/support";
import { ERD_DESCRIPTION_ATTRIBUTE, ERD_TABLE_VIEW_CLASS_NAME } from "~/features/canvas/ErdTableView";
import { ERD_MEMO_VIEW_CLASS_NAME } from "~/features/canvas/StickyMemoView";
import PortableData, { PortableDocument, ThemedColor } from "~/features/export/portable-data";
import PortableTheme from "~/features/export/portable-theme";
import PortableViewer from "~/features/export/portable-viewer";

export const downloadHtml = (erdDocument: ErdDocument, erdCanvas: HTMLElement) => {
  const portableHtml = initPotableHtml(erdDocument, erdCanvas);
  const blob = new Blob([portableHtml], { type: "text/html" });
  const fileName = `${erdDocument.documentName}.html`;

  download(fileName, blob);
};

const initPotableHtml = (erdDocument: ErdDocument, erdCanvas: HTMLElement) => {
  const portableDocument = PortableData.of(erdDocument);
  const clonedCanvas = cloneCanvas(erdCanvas, portableDocument);

  return `<!DOCTYPE html>
<html lang="${i18n.locale}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(erdDocument.documentName)}</title>
<meta name="export-id" content="${crypto.randomUUID()}">
<style>${initPortableCss()}</style>
</head>
<body>
<div id="toolbar">
  <span class="title">${escapeHtml(erdDocument.documentName)}</span>
  <label for="perspective-select">${escapeHtml(t`Perspective`)}:</label>
  <select id="perspective-select">
    <option value="all" selected>${escapeHtml(t`All`)}</option>
  </select>
  <input id="search-box" type="text" placeholder="${escapeHtml(t`Search tables...`)}">
  ${PortableViewer.themeSelectHtml()}
  <div class="zoom-controls">
    <button id="zoom-out">−</button>
    <span id="zoom-display">100%</span>
    <button id="zoom-in">+</button>
    <button id="zoom-fit">${escapeHtml(t`Fit`)}</button>
  </div>
</div>
<div id="viewport"><div id="canvas-wrapper">${clonedCanvas.outerHTML}</div></div>
<div id="popup-layer"></div>
<div id="dialog-layer"></div>
<script>${PortableViewer.runtimeScript()}
(${initPortableFunction(erdDocument, erdCanvas, portableDocument)})();</script>
</body>
</html>`;
};

const cloneCanvas = (erdCanvas: HTMLElement, portableDocument: PortableDocument) => {

  const clonedCanvas = erdCanvas.cloneNode(true) as HTMLElement;

  clonedCanvas.removeAttribute("id");
  clonedCanvas.style.transform = "none";
  clonedCanvas.style.position = "absolute";
  clonedCanvas.style.left = "0";
  clonedCanvas.style.top = "0";

  const removedElements = clonedCanvas.querySelectorAll(
    "[id='toolbar-portal'], [id='relation-toolbar-container'], .MuiPopover-root, .MuiPopper-root"
  );
  removedElements.forEach(element => element.remove());

  const modelElements = clonedCanvas.querySelectorAll<HTMLElement>(
    `.${ERD_TABLE_VIEW_CLASS_NAME}, .${ERD_MEMO_VIEW_CLASS_NAME}`
  );
  modelElements.forEach(modelElement => {
    const wrapper = modelElement.parentElement;
    if (wrapper != null) {
      wrapper.style.opacity = "";
      wrapper.style.pointerEvents = "";
      wrapper.setAttribute("data-model-id", modelElement.id);
    }
  });
  clonedCanvas.querySelectorAll<HTMLElement>(`.${ERD_MEMO_VIEW_CLASS_NAME}`).forEach(memoElement => {
    const wrapper = memoElement.parentElement;
    if (wrapper != null) {
      wrapper.style.zIndex = "0";
    }
  });

  applyThemedColors(clonedCanvas, portableDocument);
  applyDescriptionTitles(clonedCanvas);

  return clonedCanvas;
};

// 書き出し時はライト表示で描画しているため、モデル固有色のインライン指定をテーマ別の CSS 変数参照に置き換える
const applyThemedColors = (clonedCanvas: HTMLElement, portableDocument: PortableDocument) => {
  portableDocument.tables.forEach(table => {
    const tableElement = findById(clonedCanvas, table.id);
    if (tableElement != null) {
      setThemedColors(tableElement, table.background, table.foreground);
    }
  });

  portableDocument.memos.forEach(memo => {
    const memoElement = findById(clonedCanvas, memo.id);
    if (memoElement == null) {
      return;
    }

    // 文字色はスタイルクラス側で指定されるため、インライン指定で上書きする
    setThemedColors(memoElement, memo.background, memo.foreground);
    memoElement.querySelectorAll<HTMLElement>("*").forEach(memoChild => {
      memoChild.style.color = "var(--erd-fg)";
    });
  });

  portableDocument.relations.forEach(relation => {
    const relationGroup = clonedCanvas.querySelector<SVGGElement>(`g[data-erd-relation-id="${relation.id}"]`);
    if (relationGroup != null) {
      PortableTheme.themeRelationGroup(relationGroup, relation);
    }

    const labelElement = clonedCanvas.querySelector<HTMLElement>(
      `div[data-erd-relation-parent-table-id][data-entity-id="${relation.id}"]`
    );
    if (labelElement != null) {
      labelElement.classList.add("erd-themed");
      labelElement.style.color = "var(--erd-fg)";
      PortableTheme.applyColorVariables(labelElement, "fg", relation.label);
    }
  });

  clonedCanvas.querySelectorAll("svg defs").forEach(definitions => {
    PortableTheme.themeMarkerDefinitions(definitions);
  });
};

const findById = (root: HTMLElement, id: string): HTMLElement | null => {
  return root.querySelector<HTMLElement>(`[id="${id}"]`);
};

const setThemedColors = (element: HTMLElement, background: ThemedColor, foreground: ThemedColor) => {
  element.classList.add("erd-themed");
  element.style.backgroundColor = "var(--erd-bg)";
  element.style.color = "var(--erd-fg)";
  PortableTheme.applyColorVariables(element, "bg", background);
  PortableTheme.applyColorVariables(element, "fg", foreground);
};

// キャンバスの説明文は MUI のツールチップで表示され DOM に残らないため、ブラウザ標準の title で表示する
const applyDescriptionTitles = (clonedCanvas: HTMLElement) => {
  clonedCanvas.querySelectorAll(`[${ERD_DESCRIPTION_ATTRIBUTE}]`).forEach(describedElement => {
    const description = describedElement.getAttribute(ERD_DESCRIPTION_ATTRIBUTE) ?? "";
    describedElement.setAttribute("title", description);
  });
};

const initPortableCss = () => {
  const sheets = Array.from(document.styleSheets);
  const inlinedCss = sheets.map(sheet => {
    try {
      return Array.from(sheet.cssRules).map(rule => rule.cssText).join("\n");
    } catch {
      /* cross-origin sheets */
      return "";
    }
  }).join("\n");

  return `
    ${inlinedCss}
    ${PortableTheme.css()}
    ${PortableViewer.css()}
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: var(--erd-viewer-pageBackground); }
    #toolbar {
      position: fixed !important; top: 0 !important; left: 0 !important; right: 0 !important; z-index: 10000 !important;
      display: flex !important; align-items: center !important; gap: 12px !important;
      padding: 8px 16px !important; background: var(--erd-viewer-toolbarBackground) !important;
      border-bottom: 1px solid var(--erd-viewer-toolbarBorder) !important;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1) !important; font-size: 13px !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
      color: var(--erd-viewer-toolbarText) !important; visibility: visible !important; opacity: 1 !important;
    }
    #toolbar * { visibility: visible !important; opacity: 1 !important; color: inherit !important; }
    #toolbar label { font-weight: 600 !important; }
    #toolbar select, #search-box {
      padding: 4px 8px !important;
      border-radius: 4px !important;
      border: 1px solid var(--erd-viewer-controlBorder) !important;
      font-size: 13px !important;
      background: var(--erd-viewer-controlBackground) !important;
      color: var(--erd-viewer-toolbarText) !important;
    }
    #toolbar select { max-width: 340px !important; }
    #search-box { width: 180px !important; }
    #toolbar .zoom-controls {
      display: flex !important;
      align-items: center !important;
      gap: 4px !important;
      margin-left: auto !important;
    }
    #toolbar button {
      padding: 4px 10px !important;
      border: 1px solid var(--erd-viewer-controlBorder) !important;
      border-radius: 4px !important;
      background: var(--erd-viewer-controlBackground) !important;
      cursor: pointer !important;
      font-size: 13px !important;
      color: var(--erd-viewer-toolbarText) !important;
    }
    #toolbar button:hover { background: var(--erd-viewer-controlHover) !important; }
    #toolbar button:active { background: var(--erd-viewer-controlActive) !important; }
    #zoom-display { min-width: 44px !important; text-align: center !important; }
    #toolbar .title { font-weight: 700 !important; font-size: 14px !important; }
    #viewport { position: absolute; top: 42px; left: 0; right: 0; bottom: 0; overflow: hidden; cursor: grab; }
    #viewport.grabbing { cursor: grabbing; }
    #canvas-wrapper { position: absolute; transform-origin: 0 0; }
    #popup-layer { position: fixed; inset: 0; pointer-events: none; z-index: 9000; }
    #dialog-layer { position: fixed; inset: 0; pointer-events: none; z-index: 10001; }
    .search-highlight {
      outline: 3px solid var(--erd-viewer-searchHighlight) !important; outline-offset: 2px; z-index: 10000 !important;
    }
    `;
};

const initPortableFunction = (erdDocument: ErdDocument, erdCanvas: HTMLElement, portableDocument: PortableDocument) => {
  const { leftEdge, topEdge, rightEdge, bottomEdge } = calculateImageArea(erdCanvas);
  const padding = 100;

  const serializedPerspectives = serializePerspective(erdDocument);

  return `
  (function() {
    const viewport = document.getElementById('viewport');
    const wrapper = document.getElementById('canvas-wrapper');
    const perspectiveSelect = document.getElementById('perspective-select');
    const searchBox = document.getElementById('search-box');
    const zoomDisplay = document.getElementById('zoom-display');
    const cropX = ${leftEdge - padding}, cropY = ${topEdge - padding};
    const contentW = ${rightEdge - leftEdge + padding * 2}, contentH = ${bottomEdge - topEdge + padding * 2};
    const PERSPECTIVES = ${PortableViewer.scriptJson(serializedPerspectives)};
    const DOCUMENT = ${PortableViewer.scriptJson(portableDocument)};
    const CLICK_TOLERANCE = 4;

    erdInitTheme(document.documentElement, document.getElementById('theme-select'));

    PERSPECTIVES.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      perspectiveSelect.appendChild(opt);
    });

    const idSet = new Map();
    PERSPECTIVES.forEach(p => idSet.set(p.id, new Set(p.ids)));

    let scale = 1, panX = 0, panY = 0;
    let isPanning = false, startX = 0, startY = 0, startPanX = 0, startPanY = 0, downTarget = null;
    let selection = null;

    function applyTransform() {
      wrapper.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + scale + ')';
      zoomDisplay.textContent = Math.round(scale * 100) + '%';
      if (selection != null) { selection.refresh(); }
    }

    function visibleBounds() {
      const models = wrapper.querySelectorAll('[data-model-id]');
      let mnX = Infinity, mnY = Infinity, mxX = -Infinity, mxY = -Infinity;
      models.forEach(el => {
        if (el.style.opacity === '0') return;
        const r = el.getBoundingClientRect();
        const wx = (el.offsetLeft !== undefined ? el.offsetLeft : r.left);
        const wy = (el.offsetTop !== undefined ? el.offsetTop : r.top);
        mnX = Math.min(mnX, wx); mnY = Math.min(mnY, wy);
        mxX = Math.max(mxX, wx + r.width / scale); mxY = Math.max(mxY, wy + r.height / scale);
      });
      if (mnX === Infinity) return { cx: cropX, cy: cropY, cw: contentW, ch: contentH };
      const pad = 100;
      return { cx: mnX - pad, cy: mnY - pad, cw: mxX - mnX + pad * 2, ch: mxY - mnY + pad * 2 };
    }

    function fitAll() {
      const vw = viewport.clientWidth, vh = viewport.clientHeight;
      const { cx, cy, cw, ch } = visibleBounds();
      scale = Math.min(vw / cw, vh / ch, 2) * 0.95;
      panX = (vw - cw * scale) / 2 - cx * scale;
      panY = (vh - ch * scale) / 2 - cy * scale;
      applyTransform();
    }

    fitAll();

    function isVisible(element) {
      return (element.style.opacity !== '0') && (element.style.display !== 'none')
        && (element.getAttribute('visibility') !== 'hidden');
    }

    const dialogs = erdInitDialogs({ data: DOCUMENT, layer: document.getElementById('dialog-layer') });

    selection = erdInitSelection({
      data: DOCUMENT,
      root: wrapper,
      layer: document.getElementById('popup-layer'),
      scale: function() { return scale; },
      toWorld: function(clientX, clientY) {
        const rect = viewport.getBoundingClientRect();
        return { x: (clientX - rect.left - panX) / scale, y: (clientY - rect.top - panY) / scale };
      },
      toClient: function(point) {
        const rect = viewport.getBoundingClientRect();
        return { x: rect.left + panX + point.x * scale, y: rect.top + panY + point.y * scale };
      },
      isVisible: isVisible,
      dialogs: dialogs,
      topInset: viewport.getBoundingClientRect().top
    });

    viewport.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      isPanning = true; startX = e.clientX; startY = e.clientY;
      startPanX = panX; startPanY = panY; downTarget = e.target;
      viewport.classList.add('grabbing');
    });
    window.addEventListener('mousemove', e => {
      if (!isPanning) return;
      panX = startPanX + e.clientX - startX;
      panY = startPanY + e.clientY - startY;
      applyTransform();
    });
    window.addEventListener('mouseup', e => {
      if (isPanning && (Math.hypot(e.clientX - startX, e.clientY - startY) <= CLICK_TOLERANCE)) {
        selection.handleClick(downTarget, e.clientX, e.clientY);
      }
      isPanning = false; downTarget = null;
      viewport.classList.remove('grabbing');
    });
    viewport.addEventListener('dblclick', e => { selection.handleDoubleClick(e.target); });
    window.addEventListener('resize', () => { selection.refresh(); });

    viewport.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const wx = (mx - panX) / scale, wy = (my - panY) / scale;
      const d = e.deltaY > 0 ? 0.9 : 1.1;
      scale = Math.max(0.05, Math.min(50, scale * d));
      panX = mx - wx * scale; panY = my - wy * scale;
      applyTransform();
    }, { passive: false });

    document.getElementById('zoom-in').addEventListener('click', () => {
      const rect = viewport.getBoundingClientRect();
      const cx = rect.width/2, cy = rect.height/2;
      const wx = (cx-panX)/scale, wy = (cy-panY)/scale;
      scale = Math.min(50, scale*1.25); panX = cx-wx*scale; panY = cy-wy*scale; applyTransform();
    });
    document.getElementById('zoom-out').addEventListener('click', () => {
      const rect = viewport.getBoundingClientRect();
      const cx = rect.width/2, cy = rect.height/2;
      const wx = (cx-panX)/scale, wy = (cy-panY)/scale;
      scale = Math.max(0.05, scale/1.25); panX = cx-wx*scale; panY = cy-wy*scale; applyTransform();
    });
    document.getElementById('zoom-fit').addEventListener('click', fitAll);

    function applyPerspective(pid) {
      const modelWrappers = wrapper.querySelectorAll('[data-model-id]');
      const relElements = wrapper.querySelectorAll('[data-erd-relation-parent-table-id]');
      const ids = pid === 'all' ? null : idSet.get(pid);
      modelWrappers.forEach(el => {
        const mid = el.getAttribute('data-model-id');
        const show = !ids || ids.has(mid);
        el.style.opacity = show ? '' : '0';
        el.style.pointerEvents = show ? '' : 'none';
      });
      relElements.forEach(el => {
        const p = el.getAttribute('data-erd-relation-parent-table-id');
        const c = el.getAttribute('data-erd-relation-child-table-id');
        const show = !ids || (ids.has(p) && ids.has(c));
        el.style.display = show ? '' : 'none';
        el.setAttribute('visibility', show ? 'visible' : 'hidden');
      });
    }

    perspectiveSelect.addEventListener('change', () => {
      selection.clear(); applyPerspective(perspectiveSelect.value); fitAll();
    });

    searchBox.addEventListener('input', () => {
      const q = searchBox.value.toLowerCase().trim();
      wrapper.querySelectorAll('.search-highlight').forEach(el => el.classList.remove('search-highlight'));
      if (!q) return;
      wrapper.querySelectorAll('.${ERD_TABLE_VIEW_CLASS_NAME}').forEach(el => {
        const header = el.querySelector('[class*="header"], div:first-child');
        if (header && header.textContent.toLowerCase().includes(q)) el.classList.add('search-highlight');
      });
    });

    document.addEventListener('keydown', e => {
      if (dialogs.isOpen()) { dialogs.handleKeydown(e); return; }
      const inControl = (document.activeElement === perspectiveSelect) || (document.activeElement === searchBox)
        || (document.activeElement.id === 'theme-select');
      if (e.key === '0' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); fitAll(); }
      if (e.key === '=' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); document.getElementById('zoom-in').click(); }
      if (e.key === '-' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); document.getElementById('zoom-out').click(); }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); searchBox.focus(); }
      if (e.key === 'Escape') {
        selection.clear();
        searchBox.blur(); searchBox.value = ''; searchBox.dispatchEvent(new Event('input'));
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (inControl === false)) {
        e.preventDefault();
        const opts = perspectiveSelect.options;
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        const next = perspectiveSelect.selectedIndex + dir;
        if (next >= 0 && next < opts.length) { perspectiveSelect.selectedIndex = next; perspectiveSelect.dispatchEvent(new Event('change')); }
      }
    });
  })`;
};

const escapeHtml = (text: string): string => {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
};
