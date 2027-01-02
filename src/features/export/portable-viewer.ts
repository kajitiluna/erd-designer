import { t } from "@lingui/core/macro";
import PortableDialog from "~/features/export/portable-dialog";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";

/**
 * Browser-side behaviour shared by the exported HTML and SVG files: the theme switch, selection of tables
 * and relations by click, the relation summary card, the table tooltip, and the view-only dialogs opened by
 * double-click.
 *
 * Both files host it the same way: embed `runtimeScript()` and `css()`, put `themeSelectHtml()` in the
 * toolbar, then call `erdInitTheme(root, select)` and `erdInitSelection(env)` from the file's own script.
 * `env` adapts the file's coordinate system and element layout:
 *
 * - `data`: the `PortableDocument` JSON
 * - `root`: element containing the diagram, searched for `[data-model-id]` and `[data-erd-relation-id]`
 * - `layer`: HTML element in client coordinates (px from the window's top-left) that receives the popups
 * - `scale()`: current zoom ratio, 1 = 100%
 * - `toWorld(clientX, clientY)` / `toClient(point)`: conversion between client and diagram coordinates
 * - `isVisible(element)`: false for models hidden by the perspective
 * - `dialogs`: what `erdInitDialogs` returned
 * - `topInset`: height in px of the toolbar the popups must not cover
 */
type PortableViewer = {
    runtimeScript: () => string,
    /** JSON literal safe to embed in a `<script>` element and in an SVG CDATA section. */
    scriptJson: (value: unknown) => string,
    css: () => string,
    themeSelectHtml: () => string
};

const initRuntimeScript = (): string => {
    return `
// 制御文字は XML で表現できず、SVG 文書では断片の解析が例外になるため取り除く
function erdEscape(text) {
  return String(text).replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function erdInitTheme(root, select) {
  var media = (window.matchMedia != null) ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    var mode = select.value;
    var dark = (mode === 'dark') || ((mode === 'default') && (media != null) && media.matches);
    root.classList.toggle('dark', dark);
    root.classList.toggle('light', dark === false);
  }
  select.addEventListener('change', applyTheme);
  if (media != null) { media.addEventListener('change', applyTheme); }
  applyTheme();
}

var ERD_TEXTS = ${toScriptJson(initRuntimeTexts())};

var ERD_ICON_PATHS = {
  key: '${KEY_ICON_PATH}',
  update: '${SYNC_ICON_PATH}',
  delete: '${DELETE_ICON_PATH}'
};

function erdIcon(name, className) {
  return '<svg xmlns="http://www.w3.org/2000/svg" class="erd-icon ' + className + '" viewBox="0 0 24 24" aria-hidden="true">'
    + '<path d="' + ERD_ICON_PATHS[name] + '"/></svg>';
}

function erdColorVariables(slot, color) {
  return '--erd-' + slot + '-light:' + color.light + ';--erd-' + slot + '-dark:' + color.dark;
}

function erdBuildTableTooltip(table, withName) {
  var namePanel = withName
    ? '<div class="erd-tooltip-name erd-themed" style="' + erdColorVariables('bg', table.background) + ';'
      + erdColorVariables('fg', table.foreground) + '">' + erdEscape(table.name) + '</div>'
    : '';
  var rows = table.rows.map(function(row) {
    var keyIcons = (((row.keyKind === 'primary') || (row.keyKind === 'primaryForeign')) ? erdIcon('key', 'erd-key-primary') : '')
      + (((row.keyKind === 'foreign') || (row.keyKind === 'primaryForeign')) ? erdIcon('key', 'erd-key-foreign') : '');
    var indent = 'margin-left:' + row.indentWidth + 'px';
    var description = (row.description !== '') ? ' title="' + erdEscape(row.description) + '"' : '';
    return '<tr class="erd-row-key-' + row.keyKind + '">'
      + '<td class="erd-tooltip-keys">' + keyIcons + '</td>'
      + '<td' + description + '><span style="' + indent + '">' + erdEscape(row.name) + '</span></td>'
      + '<td class="erd-tooltip-attribute"><span style="' + indent + '">' + erdEscape(row.columnType) + '</span></td>'
      + '<td class="erd-tooltip-attribute">' + erdEscape(row.option) + '</td>'
      + erdBuildMarkers(row.uniqueKeys, '+') + erdBuildMarkers(row.indexes, '*')
      + '</tr>';
  }).join('');
  var rowTable = (rows !== '') ? '<table class="erd-tooltip-rows">' + rows + '</table>' : '';
  return '<div class="erd-popup erd-table-tooltip">' + namePanel + rowTable + '</div>';
}

function erdBuildMarkers(memberships, symbol) {
  if (memberships.length === 0) { return ''; }
  var markers = memberships.map(function(membership) {
    return (membership != null)
      ? '<span class="erd-marker" title="' + erdEscape(membership.keyName) + '">' + symbol
        + '<span class="erd-marker-number">' + membership.order + '</span></span>'
      : '<span class="erd-marker"></span>';
  }).join('');
  return '<td class="erd-tooltip-markers">' + markers + '</td>';
}

function erdBuildRelationCard(relation) {
  var summary = relation.summary;
  var title = (summary.relationName !== '')
    ? '<div class="erd-card-title">' + erdEscape(summary.relationName) + '</div><hr class="erd-card-divider"/>'
    : '';
  var arrowRowSpan = summary.columnNamePairs.length + 1;
  var shaftClass = (summary.relationType === 'virtual') ? 'erd-card-shaft erd-card-shaft-virtual' : 'erd-card-shaft';
  var arrow = '<div class="erd-card-arrow" style="grid-row: 2 / span ' + arrowRowSpan + '">'
    + '<div class="erd-card-reference">' + erdEscape(ERD_TEXTS.references) + '</div>'
    + '<div class="erd-card-line"><div class="erd-card-head"></div><div class="' + shaftClass + '"></div></div></div>';
  var pairs = summary.columnNamePairs.map(function(pair, index) {
    var rowIndex = index + 3;
    return '<div style="grid-column: 1; grid-row: ' + rowIndex + '">' + erdEscape(pair.parentColumnName) + '</div>'
      + '<div style="grid-column: 3; grid-row: ' + rowIndex + '; text-align: right">'
      + erdEscape(pair.childColumnName) + '</div>';
  }).join('');
  var grid = '<div class="erd-card-grid">'
    + '<div class="erd-card-role" style="grid-column: 1; grid-row: 1">' + erdEscape(ERD_TEXTS.parent) + ' (' + erdEscape(summary.parentCardinality) + ')</div>'
    + '<div class="erd-card-role" style="grid-column: 3; grid-row: 1; text-align: right">' + erdEscape(ERD_TEXTS.child) + ' ('
    + erdEscape(summary.childCardinality) + ')</div>'
    + '<div class="erd-card-table" style="grid-column: 1; grid-row: 2">' + erdEscape(summary.parentTableName) + '</div>'
    + '<div class="erd-card-table" style="grid-column: 3; grid-row: 2; text-align: right">'
    + erdEscape(summary.childTableName) + '</div>' + arrow + pairs + '</div>';
  var actions = (summary.relationType === 'virtual')
    ? '<div class="erd-card-actions"><span>' + erdEscape(ERD_TEXTS.virtualRelation) + '</span></div>'
    : '<div class="erd-card-actions">'
    + '<span title="ON UPDATE ' + erdEscape(summary.onUpdateAction) + '">' + erdIcon('update', '')
    + erdEscape(summary.onUpdateAction) + '</span>'
    + '<span title="ON DELETE ' + erdEscape(summary.onDeleteAction) + '">' + erdIcon('delete', '')
    + erdEscape(summary.onDeleteAction) + '</span></div>';
  return '<div class="erd-popup erd-relation-card erd-themed" style="' + erdColorVariables('line', relation.line) + '">'
    + title + grid + actions + '</div>';
}

function erdInitSelection(env) {
  var tables = {};
  var relations = {};
  env.data.tables.forEach(function(table) { tables[table.id] = table; });
  env.data.relations.forEach(function(relation) { relations[relation.id] = relation; });

  var selection = { kind: 'none' };
  var popup = null;
  var popupKey = '';

  function findModelElement(id) {
    return env.root.querySelector('[data-model-id="' + id + '"]');
  }

  function findRelationElement(id) {
    return env.root.querySelector('[data-erd-relation-id="' + id + '"]');
  }

  function relatedRowElements(relation) {
    var columnIds = {};
    relation.columnIds.forEach(function(columnId) { columnIds[columnId] = true; });
    return env.data.tables.flatMap(function(table) {
      var tableElement = findModelElement(table.id);
      if (tableElement == null) { return []; }
      return table.rows.filter(function(row) { return columnIds[row.columnModelId] === true; })
        .map(function(row) { return tableElement.querySelector('[data-column-id="' + row.rowId + '"]'); })
        .filter(function(rowElement) { return rowElement != null; });
    });
  }

  function markSelection(marked) {
    if (selection.kind === 'table') {
      var tableElement = findModelElement(selection.id);
      if (tableElement != null) { tableElement.classList.toggle('erd-selected-box', marked); }
    }
    if (selection.kind === 'relation') {
      var relationElement = findRelationElement(selection.id);
      if (relationElement != null) { relationElement.classList.toggle('erd-selected-line', marked); }
      relatedRowElements(relations[selection.id]).forEach(function(rowElement) {
        rowElement.classList.toggle('erd-selected-row', marked);
      });
    }
  }

  function select(next) {
    markSelection(false);
    selection = next;
    markSelection(true);
    refresh();
  }

  function clear() {
    select({ kind: 'none' });
  }

  function nextPopup() {
    if (selection.kind === 'relation') {
      return { key: 'relation:' + selection.id, html: function() { return erdBuildRelationCard(relations[selection.id]); } };
    }
    if (selection.kind === 'table') {
      var zoomedOut = env.scale() < 0.5;
      if ((zoomedOut === false) && (env.data.tooltipAlways === false)) { return null; }
      var table = tables[selection.id];
      if ((table.rows.length === 0) && (zoomedOut === false)) { return null; }
      return { key: 'table:' + selection.id + ':' + zoomedOut, html: function() { return erdBuildTableTooltip(table, zoomedOut); } };
    }
    return null;
  }

  // 選択や表示内容が変わったときだけ作り直し、パン・ズームでは位置だけを更新する
  function refresh() {
    var next = nextPopup();
    var nextKey = (next != null) ? next.key : '';
    if (nextKey !== popupKey) {
      if (popup != null) { popup.remove(); popup = null; }
      popupKey = nextKey;
      if (next != null) {
        // SVG 文書でも HTML として解釈させるため、名前空間を明示して作る (断片は XML としても整形式に保つ)
        var holder = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        holder.innerHTML = next.html();
        popup = holder.firstChild;
        env.layer.appendChild(popup);
        ignorePointerBriefly(popup);
      }
    }
    if (popup != null) { placePopup(); }
  }

  // カーソルの下に出たポップアップがダブルクリックの 2 回目を奪わないよう、出した直後は素通しにする
  function ignorePointerBriefly(element) {
    element.style.pointerEvents = 'none';
    window.setTimeout(function() { element.style.pointerEvents = ''; }, 500);
  }

  function placePopup() {
    var width = popup.offsetWidth;
    var height = popup.offsetHeight;
    var position = (selection.kind === 'relation') ? relationCardPosition(width, height) : tableTooltipPosition(width, height);
    var maxLeft = window.innerWidth - width - 8;
    var maxTop = window.innerHeight - height - 8;
    popup.style.left = Math.max(8, Math.min(position.left, maxLeft)) + 'px';
    popup.style.top = Math.max(env.topInset + 8, Math.min(position.top, maxTop)) + 'px';
  }

  function relationCardPosition(width, height) {
    var anchor = env.toClient(selection.anchor);
    return { left: anchor.x - width / 2, top: anchor.y - height - 16 };
  }

  function tableTooltipPosition(width, height) {
    var rect = findModelElement(selection.id).getBoundingClientRect();
    var top = rect.top + rect.height / 2 - height / 2;
    var fitsRight = rect.right + 12 + width <= window.innerWidth;
    return { left: fitsRight ? (rect.right + 12) : (rect.left - 12 - width), top: top };
  }

  function handleClick(target, clientX, clientY) {
    var found = findTarget(target);
    if (found.kind === 'relation') {
      select({ kind: 'relation', id: found.id, anchor: env.toWorld(clientX, clientY) });
      return;
    }
    select(found);
  }

  function handleDoubleClick(target) {
    var found = findTarget(target);
    if (found.kind === 'relation') { env.dialogs.openRelation(found.id); }
    if (found.kind === 'table') { env.dialogs.openTable(found.id); }
  }

  function findTarget(target) {
    var relationElement = (target.closest != null) ? target.closest('[data-erd-relation-id]') : null;
    if ((relationElement != null) && env.isVisible(relationElement)) {
      var relationId = relationElement.getAttribute('data-erd-relation-id');
      if (relations[relationId] != null) { return { kind: 'relation', id: relationId }; }
    }
    var modelElement = (target.closest != null) ? target.closest('[data-model-id]') : null;
    if ((modelElement != null) && env.isVisible(modelElement)) {
      var tableId = modelElement.getAttribute('data-model-id');
      if (tables[tableId] != null) { return { kind: 'table', id: tableId }; }
    }
    return { kind: 'none' };
  }

  return { handleClick: handleClick, handleDoubleClick: handleDoubleClick, refresh: refresh, clear: clear };
}
${PortableDialog.runtimeScript()}`;
};

// 山括弧を JSON のエスケープ表記にすると、"</script>" で HTML のスクリプトが閉じられず、
// "]]>" も現れないため SVG の CDATA も壊れない。値としては同じ文字列に復元される。
const toScriptJson = (value: unknown): string => {
    return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
};

// 出力先のスクリプトには翻訳の仕組みがないため、表示文言は出力時の言語で確定させて値として渡す。
const initRuntimeTexts = () => {
    return {
        references: t`references`,
        parent: t`PARENT`,
        child: t`CHILD`,
        virtualRelation: t`Virtual (no FK constraint)`,
        dialog: PortableDialog.texts()
    };
};

const KEY_ICON_PATH = "M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2";
const SYNC_ICON_PATH = "M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8m0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4z";
const DELETE_ICON_PATH = "M16 9v10H8V9zm-1.5-6h-5l-1 1H5v2h14V4h-3.5zM18 7H6v12c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2z";

const initCss = (): string => {
    return `
.erd-selected-box { filter: drop-shadow(0 0 7px var(--mui-palette-erd-selection)); }
.erd-selected-line { filter: drop-shadow(0 0 5px var(--mui-palette-erd-selection)) drop-shadow(0 0 5px var(--mui-palette-erd-selection)); }
tr.erd-selected-row, tr.erd-selected-row > td { background-color: var(--mui-palette-erd-selectionRow) !important; }
.erd-selected-row > .erd-row-background { fill: var(--mui-palette-erd-selectionRow); }
[data-erd-relation-id] path { pointer-events: stroke; cursor: pointer; }
.erd-popup {
  position: absolute; pointer-events: auto; white-space: nowrap; box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 11px; line-height: 1.43; color: var(--mui-palette-erd-tableText);
  background-color: var(--mui-palette-erd-tableBody); border: 1px solid var(--mui-palette-erd-floatingBorder);
  border-radius: 10px; box-shadow: 0 8px 24px var(--mui-palette-erd-floatingShadow);
}
.erd-icon { width: 1em; height: 1em; fill: currentColor; vertical-align: -0.125em; }
.erd-relation-card { padding: 8px 12px; }
.erd-card-title { text-align: center; font-size: 14px; font-weight: 500; margin-bottom: 4px; }
.erd-card-divider { border: none; border-top: 1px solid var(--mui-palette-erd-cellBorder); margin: 0 0 8px 0; }
.erd-card-grid { display: grid; grid-template-columns: auto auto auto; justify-content: center; column-gap: 16px; row-gap: 2px; }
.erd-card-table { font-weight: 700; }
.erd-card-arrow { min-width: 64px; display: flex; flex-direction: column; justify-content: center; grid-column: 2; }
.erd-card-reference { text-align: center; font-size: 9.6px; font-style: italic; line-height: 1.2; color: var(--erd-line); }
.erd-card-line { display: flex; align-items: center; }
.erd-card-role { font-size: 8.8px; letter-spacing: 0.08em; color: var(--mui-palette-erd-textMuted); }
.erd-card-shaft { flex: 1; height: 0; border-top: 2px solid var(--erd-line); }
.erd-card-shaft-virtual { border-top-style: dashed; }
.erd-card-head { width: 0; height: 0; border-top: 5px solid transparent; border-bottom: 5px solid transparent; border-right: 8px solid var(--erd-line); }
.erd-card-actions { display: flex; justify-content: center; gap: 12px; margin-top: 4px; font-size: 9.6px; line-height: 1.2; color: var(--mui-palette-erd-textMuted); }
.erd-card-actions > span { display: inline-flex; align-items: center; gap: 2px; }
.erd-table-tooltip { overflow: hidden; }
.erd-tooltip-name { padding: 6px 8px; font-size: 12px; background-color: var(--erd-bg); color: var(--erd-fg); }
.erd-tooltip-rows { border-collapse: collapse; font-size: 11px; }
.erd-tooltip-rows td { font-size: inherit; padding: 4px 6px; border-bottom: 1px solid var(--mui-palette-erd-cellBorder); color: var(--mui-palette-erd-tableText); }
.erd-tooltip-rows tr:last-child td { border-bottom: none; }
.erd-tooltip-rows tr.erd-row-key-primary td { color: var(--mui-palette-erd-keyPrimary); }
.erd-tooltip-rows tr.erd-row-key-foreign td { color: var(--mui-palette-erd-keyForeign); }
.erd-tooltip-rows tr.erd-row-key-primaryForeign td { color: var(--mui-palette-erd-keyPrimaryForeign); }
.erd-tooltip-rows td.erd-tooltip-keys { padding-left: 10px; }
.erd-tooltip-rows td.erd-tooltip-attribute { font-size: 10px; }
.erd-key-primary { color: var(--mui-palette-erd-keyPrimary); transform: scaleX(-1) rotate(45deg); }
.erd-key-foreign { color: var(--mui-palette-erd-keyForeign); transform: scaleX(-1) rotate(45deg); }
.erd-marker { display: inline-block; min-width: 2.5ch; padding: 0 2px; text-align: center; }
.erd-marker-number { font-size: ${DisplayMarkerStyle.NUMBER_SCALE}em; }
${PortableDialog.css()}`;
};

const initThemeSelectHtml = (): string => {
    return `<select id="theme-select" title="${escapeMarkup(t`Theme`)}">`
        + `<option value="default" selected="selected">${escapeMarkup(t`Theme: Default`)}</option>`
        + `<option value="light">${escapeMarkup(t`Theme: Light`)}</option>`
        + `<option value="dark">${escapeMarkup(t`Theme: Dark`)}</option>`
        + `</select>`;
};

const escapeMarkup = (text: string): string => {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
};

const PortableViewer: PortableViewer = {
    runtimeScript: initRuntimeScript,
    scriptJson: toScriptJson,
    css: initCss,
    themeSelectHtml: initThemeSelectHtml
} as const;

export default PortableViewer;
