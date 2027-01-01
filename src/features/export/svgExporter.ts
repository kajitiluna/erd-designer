import { t } from "@lingui/core/macro";
import { expandColumnRows, isColumnRowVisible } from "~/models/column-row-expansion";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";
import ErdDocument from "~/models/ErdDocument";
import MemoViewModel from "~/models/MemoViewModel";
import TableViewModel from "~/models/TableViewModel";
import download from "~/components/file-downloader";
import { serializePerspective } from "~/features/export/support";
import PortableData, { PortableColumnRow, PortableDocument, PortableKeyMembership, PortableRelation, PortableTable } from "~/features/export/portable-data";
import PortableTheme from "~/features/export/portable-theme";
import PortableViewer from "~/features/export/portable-viewer";

export const downloadSvg = (erdDocument: ErdDocument, erdCanvas: HTMLElement) => {
  const svgContent = initPortableSvg(erdDocument, erdCanvas);

  const blob = new Blob([svgContent], { type: "image/svg+xml" });
  const fileName = `${erdDocument.documentName}.svg`;

  download(fileName, blob);
};

const initPortableSvg = (erdDocument: ErdDocument, erdCanvas: HTMLElement) => {
  const portableDocument = PortableData.of(erdDocument);
  const { svgTables, location: tableLocation } = initTableSvg(erdDocument, portableDocument);
  const { svgMemos, location: memoLocation } = initMemoSvg(erdDocument, portableDocument);
  const { svgRelationLines, edgeDefinition } = initRelationLineSvg(erdCanvas, portableDocument);
  const svgRelationLabels = initRelationLabelSvg(erdCanvas, portableDocument);

  const viewBox = calculateViewBox(tableLocation, memoLocation, 100);

  const perspectives = erdDocument.erdSettingModel.getPerspectiveModels();
  const perspectiveOptions = perspectives.map(perspective => {
    return `<option value="${escapeSvg(perspective.perspectiveId)}">${escapeSvg(perspective.perspectiveName)}</option>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}"
      preserveAspectRatio="none" style="width:100vw;height:100vh;display:block">
    <defs>
    ${edgeDefinition}
    <pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse">
      <rect class="erd-grid-line" width="1.25" height="25"/>
      <rect class="erd-grid-line" width="25" height="1.25"/>
    </pattern>
    <style><![CDATA[${initSvgCss()}]]></style>
    </defs>
    <rect class="erd-canvas-background" x="-50000" y="-50000" width="150000" height="150000"/>
    <rect x="-50000" y="-50000" width="150000" height="150000" fill="url(#grid)"/>
    <g id="erd-content">
      <g id="memo-layer">${svgMemos.join("\n")}</g>
      <g id="connection-layer">${svgRelationLines.join("")}</g>
      <g id="label-layer">${svgRelationLabels.join("")}</g>
      <g id="table-layer">${svgTables.join("\n")}</g>
    </g>
    <foreignObject id="popup-overlay" x="0" y="0" width="100%" height="100%">
      <div xmlns="http://www.w3.org/1999/xhtml" id="popup-layer"></div>
    </foreignObject>
    <foreignObject id="ui-overlay" x="0" y="0" width="100%" height="50">
      <div xmlns="http://www.w3.org/1999/xhtml" id="toolbar">
        <span class="erd-toolbar-title">${escapeSvg(erdDocument.documentName)}</span>
        <span class="erd-toolbar-label">${escapeSvg(t`Perspective`)}:</span>
        <select id="perspective-select">
          <option value="all" selected="selected">${escapeSvg(t`All`)}</option>
          ${perspectiveOptions}
        </select>
        <input id="search-box" type="text" placeholder="${escapeSvg(t`Search tables...`)}"/>
        ${PortableViewer.themeSelectHtml()}
        <span style="flex:1"></span>
        <span class="erd-toolbar-zoom">
          <button id="zoom-out-btn">−</button>
          <span id="zoom-display">100%</span>
          <button id="zoom-in-btn">+</button>
          <button id="zoom-fit-btn">${escapeSvg(t`Fit`)}</button>
        </span>
      </div>
    </foreignObject>
    <foreignObject id="dialog-overlay" x="0" y="0" width="100%" height="100%">
      <div xmlns="http://www.w3.org/1999/xhtml" id="dialog-layer"></div>
    </foreignObject>
    <script type="text/ecmascript"><![CDATA[${PortableViewer.runtimeScript()}
(${initPortableFunction(erdDocument, viewBox, portableDocument)})();]]></script>
  </svg>`;
};

// 色はクラスと CSS 変数で指定し、ルート要素の dark クラスだけでテーマを切り替えられるようにする
const initSvgCss = (): string => {
  return `
${PortableTheme.css()}
${PortableViewer.css()}
svg { background: var(--erd-viewer-canvasBackground); }
.erd-canvas-background { fill: var(--erd-viewer-canvasBackground); }
.erd-grid-line { fill: var(--erd-viewer-gridLine); }
.erd-table-body { fill: var(--mui-palette-erd-tableBody); }
.erd-table-border { fill: none; stroke: var(--mui-palette-erd-tableBorder); }
.erd-header-background { fill: var(--erd-bg); }
.erd-header-text { fill: var(--erd-fg); }
.erd-header-line { stroke: var(--mui-palette-erd-tableBorder); }
.erd-row-line { stroke: var(--mui-palette-erd-cellBorder); }
.erd-row-background { fill: transparent; }
.erd-key-text-none { fill: var(--mui-palette-erd-tableText); }
.erd-key-text-primary { fill: var(--mui-palette-erd-keyPrimary); }
.erd-key-text-foreign { fill: var(--mui-palette-erd-keyForeign); }
.erd-key-text-primaryForeign { fill: var(--mui-palette-erd-keyPrimaryForeign); }
.erd-memo-background { fill: var(--erd-bg); }
.erd-memo-text { fill: var(--erd-fg); }
.erd-label-text { fill: var(--erd-fg); }
.search-highlight > .erd-table-border { stroke: var(--erd-viewer-searchHighlight) !important; stroke-width: 3 !important; }
#popup-overlay, #dialog-overlay { pointer-events: none; overflow: visible; }
#popup-layer, #dialog-layer { position: relative; pointer-events: none; }
#toolbar {
  display: flex; align-items: center; gap: 12px; padding: 8px 16px; box-sizing: border-box; overflow: hidden;
  background: var(--erd-viewer-toolbarBackground); border-bottom: 1px solid var(--erd-viewer-toolbarBorder);
  font-family: sans-serif; font-size: 13px; color: var(--erd-viewer-toolbarText);
}
.erd-toolbar-title {
  font-weight: 700; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  min-width: 0; flex-shrink: 1;
}
.erd-toolbar-label { font-weight: 600; white-space: nowrap; flex-shrink: 0; }
.erd-toolbar-zoom { display: flex; align-items: center; gap: 4px; flex-shrink: 0; white-space: nowrap; }
#toolbar select, #toolbar input, #toolbar button {
  padding: 4px 8px; border-radius: 4px; border: 1px solid var(--erd-viewer-controlBorder); font-size: 13px;
  background: var(--erd-viewer-controlBackground); color: var(--erd-viewer-toolbarText);
}
#toolbar select { max-width: 340px; flex-shrink: 0; }
#toolbar input { width: 180px; flex-shrink: 1; min-width: 80px; }
#toolbar button { padding: 4px 10px; cursor: pointer; }
#toolbar button:hover { background: var(--erd-viewer-controlHover); }
#toolbar button:active { background: var(--erd-viewer-controlActive); }
#toolbar select:focus, #toolbar input:focus { outline: 1px solid var(--erd-viewer-controlBorder); }
#zoom-display { min-width: 40px; text-align: center; }
`;
};

const COL_PAD = 8;
const BORDER_RADIUS = 10;
const FALLBACK_HEADER_H = 28;
const FALLBACK_ROW_H = 24;

const initTableSvg = (erdDocument: ErdDocument, portableDocument: PortableDocument) => {
  const portableTables = new Map(portableDocument.tables.map(table => [table.id, table]));
  const tableElements = erdDocument.getTableViewModels().map(tableView => {
    const tableDom = document.getElementById(tableView.tableId);
    const portableTable = portableTables.get(tableView.tableId);
    if ((tableDom == null) || (portableTable == null)) {
      return null;
    }

    return initOneTableSvg(erdDocument, tableView, portableTable, tableDom);
  }).filter(item => item != null);

  return tableElements.reduce((acc, { svgTable, tableLocation }) => {
    const nextLocation = {
      minX: Math.min(acc.location.minX, tableLocation.minX),
      minY: Math.min(acc.location.minY, tableLocation.minY),
      maxX: Math.max(acc.location.maxX, tableLocation.maxX),
      maxY: Math.max(acc.location.maxY, tableLocation.maxY)
    };

    return { svgTables: [...acc.svgTables, svgTable], location: nextLocation };
  }, { svgTables: [] as string[], location: INIT_LOCATION });
};

const initOneTableSvg = (
  erdDocument: ErdDocument, tableView: TableViewModel, portableTable: PortableTable, tableDom: HTMLElement
) => {
  const tableModel = tableView.tableModel;
  const tableX = tableView.corner.left;
  const tableY = tableView.corner.top;
  const tableWidth = tableDom.offsetWidth;
  const tableHeight = tableDom.offsetHeight;
  const tableLocation = { minX: tableX, minY: tableY, maxX: tableX + tableWidth, maxY: tableY + tableHeight };

  const layout = measureTableLayout(tableDom, tableModel.uniqueKeysModels.length > 0);

  const displayStyle = erdDocument.getDisplayColumnStyle();
  const allColumns = displayStyle.equals(DisplayColumnStyle.NONE) ? [] : erdDocument.toAllColumnsWithStruct(tableModel);
  const columnRows = expandColumnRows(erdDocument, allColumns)
    .filter(row => isColumnRowVisible(erdDocument, tableModel, row))
    .map(row => PortableData.columnRow(erdDocument, tableModel, row))
    .filter(row => row != null);

  const markerStyle = erdDocument.getDisplayMarkerStyle();
  const { svgText: svgColumns } = columnRows.reduce((acc, columnRow) => {
    const rowBox = layout.rowBoxes.get(columnRow.rowId) ?? { top: acc.nextTop, height: FALLBACK_ROW_H };
    const separator = (acc.svgText === "") ? ""
      : `<line class="erd-row-line" x1="1" y1="${rowBox.top}" x2="${tableWidth - 1}" y2="${rowBox.top}" stroke-width="0.5"/>`;
    const rowSvgText = initColumnSvgRow(columnRow, layout, rowBox, tableWidth, markerStyle);

    return { svgText: acc.svgText + separator + rowSvgText, nextTop: rowBox.top + rowBox.height };
  }, { svgText: "", nextTop: layout.headerHeight });

  const headerHeight = layout.headerHeight;
  const colorStyle = [
    PortableTheme.colorVariables("bg", portableTable.background),
    PortableTheme.colorVariables("fg", portableTable.foreground)
  ].join(";");
  const headerTitle = initSvgTitle(portableTable.description);

  const svgTable = [
    `<g data-model-id="${tableView.tableId}" class="erd-themed" style="${colorStyle}" `,
    `transform="translate(${tableX}, ${tableY})">`,
    `<rect class="erd-table-body" width="${tableWidth}" height="${tableHeight}" rx="${BORDER_RADIUS}"/>`,
    `<clipPath id="clip-hdr-${tableView.tableId}">`,
    `<rect width="${tableWidth}" height="${headerHeight}" rx="${BORDER_RADIUS}"/>`,
    `</clipPath>`,
    `<g>${headerTitle}`,
    `<rect class="erd-header-background" width="${tableWidth}" height="${headerHeight}" `,
    `clip-path="url(#clip-hdr-${tableView.tableId})"/>`,
    `<rect class="erd-header-background" x="0" y="${headerHeight - BORDER_RADIUS}" `,
    `width="${tableWidth}" height="${BORDER_RADIUS}"/>`,
    `<text class="erd-header-text" x="${COL_PAD}" y="${headerHeight * 0.68}" `,
    `font-size="${layout.headerFont.size}" font-weight="${layout.headerFont.weight}" font-family="sans-serif">`,
    `${escapeSvg(portableTable.name)}</text>`,
    `</g>`,
    `<line class="erd-header-line" x1="0" y1="${headerHeight}" x2="${tableWidth}" y2="${headerHeight}" stroke-width="0.5"/>`,
    svgColumns,
    `<rect class="erd-table-border" width="${tableWidth}" height="${tableHeight}" rx="${BORDER_RADIUS}" stroke-width="1.5"/>`,
    `</g>`
  ].join("");

  return { svgTable, tableLocation };
};

type RowBox = { top: number, height: number };

type TableLayout = {
  headerHeight: number,
  headerFont: { size: number, weight: string },
  rowBoxes: Map<string, RowBox>,
  columnFontSize: number,
  attributeFontSize: number,
  primaryCenterX: number,
  foreignCenterX: number,
  nameX: number,
  typeX: number,
  optionCenterX: number,
  uniqueKeyCenterXs: readonly number[],
  indexCenterXs: readonly number[]
};

// 描画済みのキャンバスから位置と文字サイズを測り、書き出し後の見た目をキャンバスに揃える。
// キャンバスはズーム中でも書き出せるため、画面上の寸法はテーブルの論理幅との比で論理座標へ戻す。
const measureTableLayout = (tableDom: HTMLElement, hasUniqueKeys: boolean): TableLayout => {
  const tableRect = tableDom.getBoundingClientRect();
  const ratio = (tableRect.width > 0) ? (tableDom.offsetWidth / tableRect.width) : 1;
  const toLocalX = (screenX: number) => { return (screenX - tableRect.left) * ratio; };
  const toLocalY = (screenY: number) => { return (screenY - tableRect.top) * ratio; };

  const headerDom = tableDom.firstElementChild as HTMLElement | null;
  const headerHeight = (headerDom != null) ? headerDom.offsetHeight : FALLBACK_HEADER_H;
  const headerStyle = (headerDom != null) ? window.getComputedStyle(headerDom) : null;
  const headerFont = {
    size: (headerStyle != null) ? parseFloat(headerStyle.fontSize) : 13,
    weight: (headerStyle != null) ? headerStyle.fontWeight : "400"
  };

  const rowDoms = Array.from(tableDom.querySelectorAll<HTMLTableRowElement>("tr[data-column-id]"));
  const rowBoxEntries = rowDoms.map((rowDom): readonly [string, RowBox] => {
    const rowRect = rowDom.getBoundingClientRect();
    const rowId = rowDom.getAttribute("data-column-id") ?? "";
    return [rowId, { top: toLocalY(rowRect.top), height: rowRect.height * ratio }];
  });

  const cells = (rowDoms.length > 0) ? Array.from(rowDoms[0].cells) : [];
  const cellCenterX = (cell: HTMLElement | undefined, fallback: number) => {
    if (cell == null) {
      return fallback;
    }
    const cellRect = cell.getBoundingClientRect();
    return toLocalX(cellRect.left + cellRect.width / 2);
  };
  const cellContentX = (cell: HTMLElement | undefined, fallback: number) => {
    if (cell == null) {
      return fallback;
    }
    const paddingLeft = parseFloat(window.getComputedStyle(cell).paddingLeft) || 0;
    return toLocalX(cell.getBoundingClientRect().left) + paddingLeft;
  };
  const markerCenterXs = (cell: HTMLElement | undefined) => {
    if (cell == null) {
      return [];
    }
    const markerItems = Array.from(cell.querySelectorAll<HTMLElement>(":scope > div > div"));
    return markerItems.map(markerItem => cellCenterX(markerItem, 0));
  };

  const nameCell = cells[2];
  const typeCell = cells[3];
  const columnFontSize = (nameCell != null) ? parseFloat(window.getComputedStyle(nameCell).fontSize) : 12;
  const attributeFontSize = (typeCell != null) ? parseFloat(window.getComputedStyle(typeCell).fontSize) : 11;

  // マーカー列はユニークキー・インデックスがあるときだけ、この順に並ぶ
  // STRUCT 行のマーカーセルは空なので、キーの並びは単純列の行から測る
  const markerRowDom = rowDoms.find(rowDom => rowDom.querySelector(":scope > td > div > div") != null);
  const markerCells = (markerRowDom != null) ? Array.from(markerRowDom.cells).slice(5) : [];
  const uniqueKeyCell = hasUniqueKeys ? markerCells[0] : undefined;
  const indexCell = hasUniqueKeys ? markerCells[1] : markerCells[0];

  return {
    headerHeight,
    headerFont,
    rowBoxes: new Map(rowBoxEntries),
    columnFontSize,
    attributeFontSize,
    primaryCenterX: cellCenterX(cells[0], COL_PAD + 10),
    foreignCenterX: cellCenterX(cells[1], COL_PAD + 30),
    nameX: cellContentX(nameCell, COL_PAD + 40),
    typeX: cellContentX(typeCell, COL_PAD + 140),
    optionCenterX: cellCenterX(cells[4], COL_PAD + 240),
    uniqueKeyCenterXs: markerCenterXs(uniqueKeyCell),
    indexCenterXs: markerCenterXs(indexCell)
  };
};

const initColumnSvgRow = (
  columnRow: PortableColumnRow, layout: TableLayout, rowBox: RowBox, tableWidth: number,
  markerStyle: DisplayMarkerStyle
) => {
  const textY = rowBox.top + rowBox.height * 0.68;
  const indentWidth = columnRow.indentWidth;
  const textClass = `erd-key-text-${columnRow.keyKind}`;
  const columnFont = `font-size="${layout.columnFontSize}" font-family="sans-serif"`;
  const attributeFont = `font-size="${layout.attributeFontSize}" font-family="sans-serif"`;
  const primaryKey = (columnRow.keyKind === "primary") || (columnRow.keyKind === "primaryForeign");
  const foreignKey = (columnRow.keyKind === "foreign") || (columnRow.keyKind === "primaryForeign");

  const keyMarks = [
    primaryKey ? initKeyMark("PK", layout.primaryCenterX, textY, "erd-key-text-primary") : "",
    foreignKey ? initKeyMark("FK", layout.foreignCenterX, textY, "erd-key-text-foreign") : ""
  ].join("");

  const nameText = `<text class="${textClass}" x="${layout.nameX + indentWidth}" y="${textY}" ${columnFont}>`
    + `${initSvgTitle(columnRow.description)}${escapeSvg(columnRow.name)}</text>`;
  const typeText = `<text class="${textClass}" x="${layout.typeX + indentWidth}" y="${textY}" ${attributeFont}>`
    + `${escapeSvg(columnRow.columnType)}</text>`;
  const optionText = (columnRow.option === "") ? ""
    : `<text class="${textClass}" x="${layout.optionCenterX}" y="${textY}" text-anchor="middle" ${attributeFont}>`
    + `${escapeSvg(columnRow.option)}</text>`;
  const uniqueKeyMarks = initMembershipMarks(
    columnRow.uniqueKeys, layout.uniqueKeyCenterXs, "+", markerStyle, textY, textClass
  );
  const indexMarks = initMembershipMarks(
    columnRow.indexes, layout.indexCenterXs, "*", markerStyle, textY, textClass
  );

  return [
    `<g data-column-id="${escapeSvg(columnRow.rowId)}">`,
    `<rect class="erd-row-background" x="1" y="${rowBox.top}" width="${tableWidth - 2}" height="${rowBox.height}"/>`,
    keyMarks, nameText, typeText, optionText, uniqueKeyMarks, indexMarks,
    `</g>`
  ].join("");
};

const initKeyMark = (label: string, centerX: number, textY: number, textClass: string) => {
  return `<text class="${textClass}" x="${centerX}" y="${textY}" text-anchor="middle" font-size="10" `
    + `font-family="monospace">${label}</text>`;
};

const initMembershipMarks = (
  memberships: readonly (PortableKeyMembership | null)[], centerXs: readonly number[],
  symbol: string, markerStyle: DisplayMarkerStyle, textY: number, textClass: string
) => {
  // マーカー非表示のときはキャンバスにマーカー列がなく centerXs が空になるため、何も描かれない
  return memberships.map((membership, index) => {
    const centerX = (index < centerXs.length) ? centerXs[index] : null;
    if ((membership == null) || (centerX == null)) {
      return "";
    }

    const numberText = markerStyle.numberText(membership.order);
    const numberSpan = (numberText === "") ? ""
      : `<tspan font-size="${MARKER_FONT_SIZE * DisplayMarkerStyle.NUMBER_SCALE}">${numberText}</tspan>`;

    return `<text class="${textClass}" x="${centerX}" y="${textY}" text-anchor="middle" `
      + `font-size="${MARKER_FONT_SIZE}" font-family="sans-serif">`
      + `${initSvgTitle(membership.keyName)}${symbol}${numberSpan}</text>`;
  }).join("");
};

const MARKER_FONT_SIZE = 11;

const initSvgTitle = (description: string) => {
  return (description !== "") ? `<title>${escapeSvg(description)}</title>` : "";
};

const initMemoSvg = (erdDocument: ErdDocument, portableDocument: PortableDocument) => {
  const { frontMemos, backMemos } = erdDocument.getMemoViewModels();
  const memoColors = new Map(portableDocument.memos.map(memo => [memo.id, memo]));

  const memoElements = [...backMemos, ...frontMemos].map(memoView => {
    const rect = memoView.rectangleViewModel;
    const memoX = rect.positionX;
    const memoY = rect.positionY;

    const textElements = initMemoTextSvg(memoView);
    const memoColor = memoColors.get(memoView.memoId);
    const colorStyle = (memoColor == null) ? "" : [
      PortableTheme.colorVariables("bg", memoColor.background),
      PortableTheme.colorVariables("fg", memoColor.foreground)
    ].join(";");

    const memoSvg = [
      `<g data-model-id="${memoView.memoId}" class="erd-themed" style="${colorStyle}" `,
      `transform="translate(${memoX}, ${memoY})">`,
      `<rect class="erd-memo-background" width="${rect.width}" height="${rect.height}" rx="2"/>`,
      textElements.join("\n"),
      `</g>`
    ].join("");

    const memoLocation = {
      minX: memoX, minY: memoY, maxX: memoX + rect.width, maxY: memoY + rect.height
    };

    return { memoSvg, memoLocation };
  });

  return memoElements.reduce((acc, { memoSvg, memoLocation }) => {
    const nextLocation = {
      minX: Math.min(acc.location.minX, memoLocation.minX),
      minY: Math.min(acc.location.minY, memoLocation.minY),
      maxX: Math.max(acc.location.maxX, memoLocation.maxX),
      maxY: Math.max(acc.location.maxY, memoLocation.maxY)
    };

    return { svgMemos: [...acc.svgMemos, memoSvg], location: nextLocation };
  }, { svgMemos: [] as string[], location: INIT_LOCATION });
};

// メモの文字サイズはキャンバスの基準文字サイズに対する相対値 (em) のため、描画済みの行から位置と実寸を測る
const initMemoTextSvg = (memoView: MemoViewModel) => {
  const rect = memoView.rectangleViewModel;
  const horizontalAlign = memoView.horizontalAlign;
  const { textAnchor, textX } = (horizontalAlign === "center") ? { textAnchor: "middle", textX: rect.width / 2 } : (
    (horizontalAlign === "end") ? { textAnchor: "end", textX: rect.width - 10 } : { textAnchor: "start", textX: 10 }
  );

  const memoLines = memoView.memo.split("\n");
  const lineBoxes = measureMemoLines(memoView);

  return memoLines.map((memoLine, index) => {
    const lineBox = (index < lineBoxes.length) ? lineBoxes[index] : fallbackMemoLine(memoView, memoLines.length, index);
    const attributes = [
      `class="erd-memo-text"`,
      `x="${textX}"`,
      `y="${lineBox.baseline}"`,
      `font-size="${lineBox.fontSize}"`,
      `font-family="sans-serif"`,
      `text-anchor="${textAnchor}"`
    ];

    return `<text ${attributes.join(" ")}>${escapeSvg(memoLine)}</text>`;
  });
};

type MemoLineBox = { baseline: number, fontSize: number };

const measureMemoLines = (memoView: MemoViewModel): MemoLineBox[] => {
  const memoDom = document.getElementById(memoView.memoId);
  if (memoDom == null) {
    return [];
  }

  const memoRect = memoDom.getBoundingClientRect();
  const ratio = (memoRect.width > 0) ? (memoView.rectangleViewModel.width / memoRect.width) : 1;
  const lineDoms = Array.from(memoDom.querySelectorAll<HTMLElement>("span"));

  return lineDoms.map(lineDom => {
    const fontSize = parseFloat(window.getComputedStyle(lineDom).fontSize);
    const lineTop = (lineDom.getBoundingClientRect().top - memoRect.top) * ratio;
    return { baseline: lineTop + fontSize * MEMO_BASELINE_RATIO, fontSize };
  });
};

// 行高 1.0 で描画されるため、行の上端から文字サイズの約 8 割下がベースラインになる
const MEMO_BASELINE_RATIO = 0.82;

const fallbackMemoLine = (memoView: MemoViewModel, lineCount: number, index: number): MemoLineBox => {
  const rect = memoView.rectangleViewModel;
  const fontSize = memoView.fontSize * 1.6;
  const totalTextH = lineCount * fontSize;
  const verticalAlign = memoView.verticalAlign;
  const startY = (verticalAlign === "center") ? ((rect.height - totalTextH) / 2) : (
    (verticalAlign === "start") ? 10 : (rect.height - totalTextH - 10)
  );

  return { baseline: startY + index * fontSize + fontSize * MEMO_BASELINE_RATIO, fontSize };
};

const INIT_LOCATION = {
  minX: Number.MAX_SAFE_INTEGER, minY: Number.MAX_SAFE_INTEGER,
  maxX: Number.MIN_SAFE_INTEGER, maxY: Number.MIN_SAFE_INTEGER
};

type ViewBoxLocation = typeof INIT_LOCATION;

const calculateViewBox = (tableLocation: ViewBoxLocation, memoLocation: ViewBoxLocation, padding: number) => {
  const minX = Math.min(tableLocation.minX, memoLocation.minX);
  const minY = Math.min(tableLocation.minY, memoLocation.minY);
  const maxX = Math.max(tableLocation.maxX, memoLocation.maxX);
  const maxY = Math.max(tableLocation.maxY, memoLocation.maxY);

  if ((minX > maxX) || (minY > maxY)) {
    return { x: 0, y: 0, width: padding * 2, height: padding * 2 };
  }

  return { x: minX - padding, y: minY - padding, width: maxX - minX + padding * 2, height: maxY - minY + padding * 2 };
};

const initRelationLineSvg = (erdCanvas: HTMLElement, portableDocument: PortableDocument) => {
  const renderedSvg = erdCanvas.querySelector("svg");
  if (renderedSvg == null) {
    return { svgRelationLines: [], edgeDefinition: "" };
  }

  const definitions = renderedSvg.querySelector("defs")?.cloneNode(true) as Element | undefined;
  if (definitions != null) {
    PortableTheme.themeMarkerDefinitions(definitions);
  }
  const edgeDefinition = (definitions != null) ? definitions.innerHTML : "";

  const relations = new Map(portableDocument.relations.map(relation => [relation.id, relation]));
  const relationElements = Array.from(renderedSvg.querySelectorAll("g[data-erd-relation-id]"));
  const svgRelationLines = relationElements.map(element => {
    const clonedElement = element.cloneNode(true) as SVGElement;
    const relation = relations.get(clonedElement.getAttribute("data-erd-relation-id") ?? "");
    if (relation != null) {
      PortableTheme.themeRelationGroup(clonedElement, relation);
    }

    return clonedElement.outerHTML + "\n";
  });

  return { svgRelationLines, edgeDefinition };
};

const initRelationLabelSvg = (erdCanvas: HTMLElement, portableDocument: PortableDocument) => {
  const relations = new Map(portableDocument.relations.map(relation => [relation.id, relation]));
  const labelElements = Array.from(
    erdCanvas.querySelectorAll<HTMLElement>("div[data-erd-relation-parent-table-id][data-entity-id]")
  );

  return labelElements.map(labelElement => {
    const relation = relations.get(labelElement.getAttribute("data-entity-id") ?? "");
    const text = labelElement.textContent;
    if ((relation == null) || (text === "")) {
      return "";
    }

    return initOneLabelSvg(labelElement, relation, text);
  });
};

const initOneLabelSvg = (labelElement: HTMLElement, relation: PortableRelation, text: string) => {
  const style = labelElement.style;
  const labelX = parseFloat(style.left) || 0;
  const labelY = parseFloat(style.top) || 0;
  const fontSize = parseFloat(window.getComputedStyle(labelElement).fontSize) || 13;
  const fontWeight = style.fontWeight || "400";
  const fontStyle = (style.fontStyle === "italic") ? "italic" : "normal";
  const decoration = style.textDecoration.includes("line-through") ? "line-through" : "none";
  const parent = labelElement.getAttribute("data-erd-relation-parent-table-id") ?? "";
  const child = labelElement.getAttribute("data-erd-relation-child-table-id") ?? "";

  const attributes = [
    `class="erd-label-text erd-themed"`,
    `style="${PortableTheme.colorVariables("fg", relation.label)}"`,
    `data-erd-relation-parent-table-id="${escapeSvg(parent)}"`,
    `data-erd-relation-child-table-id="${escapeSvg(child)}"`,
    `x="${labelX}"`,
    `y="${labelY + fontSize}"`,
    `font-size="${fontSize}"`,
    `font-weight="${fontWeight}"`,
    `font-style="${fontStyle}"`,
    `font-family="sans-serif"`,
    `text-decoration="${decoration}"`
  ];

  return `<text ${attributes.join(" ")}>${escapeSvg(text)}</text>`;
};

const initPortableFunction = (
  erdDocument: ErdDocument, viewBox: { x: number, y: number, width: number, height: number },
  portableDocument: PortableDocument
) => {

  const serializedPerspectives = serializePerspective(erdDocument);

  return `
  function() {
    var svg = document.documentElement;
    var content = document.getElementById('erd-content');
    var overlay = document.getElementById('ui-overlay');
    var popupLayer = document.getElementById('popup-layer');
    var dialogLayer = document.getElementById('dialog-layer');
    var perspectiveSelect = document.getElementById('perspective-select');
    var zoomDisp = document.getElementById('zoom-display');
    var PERSPECTIVES = ${PortableViewer.scriptJson(serializedPerspectives)};
    var DOCUMENT = ${PortableViewer.scriptJson(portableDocument)};
    var CLICK_TOLERANCE = 4;
    var TOOLBAR_HEIGHT = 50;

    var vbX = ${viewBox.x}, vbY = ${viewBox.y}, vbW = ${viewBox.width}, vbH = ${viewBox.height};
    var curVbX = vbX, curVbY = vbY, curVbW = vbW, curVbH = vbH;
    var selection = null;

    erdInitTheme(svg, document.getElementById('theme-select'));

    var idSets = {};
    PERSPECTIVES.forEach(function(p) {
      var s = {}; p.ids.forEach(function(id) { s[id] = true; }); idSets[p.id] = s;
    });

    function currentScale() {
      return (window.innerWidth || 800) / curVbW;
    }

    function updateViewBox() {
      svg.setAttribute('viewBox', curVbX + ' ' + curVbY + ' ' + curVbW + ' ' + curVbH);
      zoomDisp.textContent = Math.round(currentScale() * 100) + '%';
      positionOverlay();
      if (selection != null) { selection.refresh(); }
    }

    function matchAspect() {
      var sw = window.innerWidth || 800;
      var sh = window.innerHeight || 600;
      var viewportRatio = sw / sh;
      var vbRatio = curVbW / curVbH;
      if (viewportRatio > vbRatio) {
        var newW = curVbH * viewportRatio;
        curVbX -= (newW - curVbW) / 2;
        curVbW = newW;
      } else {
        var newH = curVbW / viewportRatio;
        curVbY -= (newH - curVbH) / 2;
        curVbH = newH;
      }
    }

    // ツールバーとポップアップは画面座標で描くため、viewBox の変化を打ち消すよう拡大して重ねる
    function positionOverlay() {
      var sw = window.innerWidth || 800;
      var sh = window.innerHeight || 600;
      var s = curVbW / sw;
      overlay.setAttribute('x', curVbX);
      overlay.setAttribute('y', curVbY);
      overlay.setAttribute('width', curVbW);
      overlay.setAttribute('height', TOOLBAR_HEIGHT * s);
      var tb = document.getElementById('toolbar');
      if (tb) {
        tb.style.transform = 'scale(' + s + ')';
        tb.style.transformOrigin = 'top left';
        tb.style.width = sw + 'px';
      }
      [popupLayer, dialogLayer].forEach(function(layer) {
        var layerOverlay = layer.parentNode;
        layerOverlay.setAttribute('x', curVbX);
        layerOverlay.setAttribute('y', curVbY);
        layerOverlay.setAttribute('width', curVbW);
        layerOverlay.setAttribute('height', curVbH);
        layer.style.transform = 'scale(' + s + ')';
        layer.style.transformOrigin = 'top left';
        layer.style.width = sw + 'px';
        layer.style.height = sh + 'px';
      });
    }
    window.addEventListener('resize', function() { matchAspect(); updateViewBox(); });

    function visibleBBox() {
      var models = content.querySelectorAll('[data-model-id]');
      var mnX = Infinity, mnY = Infinity, mxX = -Infinity, mxY = -Infinity;
      for (var i = 0; i < models.length; i++) {
        if (models[i].getAttribute('visibility') === 'hidden') continue;
        var tr = models[i].getAttribute('transform') || '';
        var m = tr.match(/translate\\(([\\d.\\-]+),\\s*([\\d.\\-]+)\\)/);
        if (!m) continue;
        var tx = parseFloat(m[1]), ty = parseFloat(m[2]);
        try { var b = models[i].getBBox(); } catch(e) { continue; }
        if (b.width === 0 && b.height === 0) continue;
        mnX = Math.min(mnX, tx + b.x); mnY = Math.min(mnY, ty + b.y);
        mxX = Math.max(mxX, tx + b.x + b.width); mxY = Math.max(mxY, ty + b.y + b.height);
      }
      if (mnX === Infinity) return { x: vbX, y: vbY, w: vbW, h: vbH };
      var pad = 100;
      return { x: mnX - pad, y: mnY - pad, w: mxX - mnX + pad * 2, h: mxY - mnY + pad * 2 };
    }

    function fitAll() {
      var bb = visibleBBox();
      curVbW = bb.w / 0.95; curVbH = bb.h / 0.95;
      curVbX = bb.x - (curVbW - bb.w) / 2;
      curVbY = bb.y - (curVbH - bb.h) / 2;
      matchAspect();
      var tbH = 42 * (curVbW / (window.innerWidth || 800));
      curVbY -= tbH / 2;
      updateViewBox();
    }

    fitAll();

    function toWorld(clientX, clientY) {
      var pt = svg.createSVGPoint();
      pt.x = clientX; pt.y = clientY;
      var world = pt.matrixTransform(svg.getScreenCTM().inverse());
      return { x: world.x, y: world.y };
    }

    function toClient(point) {
      var pt = svg.createSVGPoint();
      pt.x = point.x; pt.y = point.y;
      var client = pt.matrixTransform(svg.getScreenCTM());
      return { x: client.x, y: client.y };
    }

    var dialogs = erdInitDialogs({ data: DOCUMENT, layer: dialogLayer });

    selection = erdInitSelection({
      data: DOCUMENT,
      root: content,
      layer: popupLayer,
      scale: currentScale,
      toWorld: toWorld,
      toClient: toClient,
      isVisible: function(element) { return element.getAttribute('visibility') !== 'hidden'; },
      dialogs: dialogs,
      topInset: TOOLBAR_HEIGHT
    });

    var isPanning = false, panClientX, panClientY, panVbX, panVbY, downTarget = null;

    svg.addEventListener('mousedown', function(e) {
      if (dialogs.isOpen()) return;
      if (e.target.closest('#ui-overlay') || e.target.closest('.erd-popup')) return;
      if (e.button !== 0) return;
      e.preventDefault();
      isPanning = true;
      panClientX = e.clientX; panClientY = e.clientY;
      panVbX = curVbX; panVbY = curVbY; downTarget = e.target;
      svg.style.cursor = 'grabbing';
    });

    svg.addEventListener('mousemove', function(e) {
      if (!isPanning) return;
      e.preventDefault();
      var svgRect = svg.getBoundingClientRect();
      var scaleX = curVbW / svgRect.width;
      var scaleY = curVbH / svgRect.height;
      curVbX = panVbX - (e.clientX - panClientX) * scaleX;
      curVbY = panVbY - (e.clientY - panClientY) * scaleY;
      updateViewBox();
    });

    svg.addEventListener('mouseup', function(e) {
      if (isPanning && (Math.hypot(e.clientX - panClientX, e.clientY - panClientY) <= CLICK_TOLERANCE)) {
        selection.handleClick(downTarget, e.clientX, e.clientY);
      }
      isPanning = false; downTarget = null; svg.style.cursor = 'default';
    });
    svg.addEventListener('mouseleave', function() { isPanning = false; downTarget = null; svg.style.cursor = 'default'; });

    svg.addEventListener('dblclick', function(e) {
      if (dialogs.isOpen() || e.target.closest('#ui-overlay')) return;
      selection.handleDoubleClick(e.target);
    });

    svg.addEventListener('wheel', function(e) {
      if (dialogs.isOpen()) return;
      e.preventDefault();
      var svgPt = toWorld(e.clientX, e.clientY);
      var factor = e.deltaY > 0 ? 1.1 : 0.9;
      var sw = window.innerWidth || 800;
      var minVbW = sw / 50;
      var newW = Math.max(minVbW, curVbW * factor);
      factor = newW / curVbW;
      var newH = curVbH * factor;
      curVbX = svgPt.x - (svgPt.x - curVbX) * factor;
      curVbY = svgPt.y - (svgPt.y - curVbY) * factor;
      curVbW = newW; curVbH = newH;
      updateViewBox();
    }, {passive: false});

    function zoom(factor) {
      var sw = window.innerWidth || 800;
      var minVbW = sw / 50;
      var cx = curVbX + curVbW / 2, cy = curVbY + curVbH / 2;
      curVbW = Math.max(minVbW, curVbW * factor);
      curVbH = Math.max(minVbW, curVbH * factor);
      curVbX = cx - curVbW / 2; curVbY = cy - curVbH / 2;
      updateViewBox();
    }

    document.getElementById('zoom-in-btn').addEventListener('click', function() { zoom(0.8); });
    document.getElementById('zoom-out-btn').addEventListener('click', function() { zoom(1.25); });
    document.getElementById('zoom-fit-btn').addEventListener('click', fitAll);

    function applyPerspective(pid) {
      var ids = pid === 'all' ? null : idSets[pid];
      var models = content.querySelectorAll('[data-model-id]');
      var relations = content.querySelectorAll('[data-erd-relation-parent-table-id]');
      for (var i = 0; i < models.length; i++) {
        var mid = models[i].getAttribute('data-model-id');
        var show = !ids || ids[mid] === true;
        models[i].setAttribute('visibility', show ? 'visible' : 'hidden');
      }
      for (var j = 0; j < relations.length; j++) {
        var p = relations[j].getAttribute('data-erd-relation-parent-table-id');
        var c = relations[j].getAttribute('data-erd-relation-child-table-id');
        var showR = !ids || (ids[p] && ids[c]);
        relations[j].setAttribute('visibility', showR ? 'visible' : 'hidden');
      }
    }

    perspectiveSelect.addEventListener('change', function() {
      selection.clear(); applyPerspective(perspectiveSelect.value); fitAll();
    });

    function perspectiveStep(delta) {
      var idx = perspectiveSelect.selectedIndex + delta;
      if (idx < 0 || idx >= perspectiveSelect.options.length) return;
      perspectiveSelect.selectedIndex = idx;
      selection.clear();
      applyPerspective(perspectiveSelect.value);
      fitAll();
    }

    var searchBox = document.getElementById('search-box');
    searchBox.addEventListener('input', function() {
      var q = searchBox.value.toLowerCase().trim();
      var tables = document.getElementById('table-layer').querySelectorAll('[data-model-id]');
      for (var i = 0; i < tables.length; i++) {
        tables[i].classList.remove('search-highlight');
      }
      if (!q) return;
      for (var j = 0; j < tables.length; j++) {
        var hdr = tables[j].querySelector('.erd-header-text');
        if (hdr && hdr.textContent.toLowerCase().indexOf(q) >= 0) {
          tables[j].classList.add('search-highlight');
        }
      }
    });

    document.addEventListener('keydown', function(e) {
      if (dialogs.isOpen()) { dialogs.handleKeydown(e); return; }
      var active = document.activeElement;
      var inControl = (active === perspectiveSelect) || (active === searchBox) || ((active != null) && (active.id === 'theme-select'));
      if (e.key === '0' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); fitAll(); }
      if (e.key === '=' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); zoom(0.8); }
      if (e.key === '-' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); zoom(1.25); }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); searchBox.focus(); }
      if (e.key === 'Escape') {
        selection.clear();
        searchBox.blur(); searchBox.value = ''; searchBox.dispatchEvent(new Event('input'));
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        if (inControl) return;
        e.preventDefault(); perspectiveStep(1);
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        if (inControl) return;
        e.preventDefault(); perspectiveStep(-1);
      }
    });
  }`;
};

// 制御文字は XML で表現できず、1 文字でも残るとファイル全体が開けなくなるため取り除く
const escapeSvg = (text: string) => {
  // oxlint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
};
