import { t } from "@lingui/core/macro";

/**
 * View-only table, column and relation dialogs of the exported HTML and SVG files.
 *
 * The script defines `erdInitDialogs({ data, layer })`, where `layer` is an HTML element that covers the window
 * and does not receive pointer events itself. While `isOpen()` is true the host file must leave wheel, mouse and
 * key events to the dialogs; `handleKeydown(event)` takes the key events.
 * It relies on `ERD_TEXTS`, `erdEscape`, `erdIcon` and `erdColorVariables` of the viewer script.
 */
type PortableDialog = {
    runtimeScript: () => string,
    /** Texts the script reads from `ERD_TEXTS.dialog`, in the language at export time. */
    texts: () => Record<string, string>,
    css: () => string
};

// SVG 文書では innerHTML が XML として解釈されるため、生成する断片は常に整形式に保つ
const initRuntimeScript = (): string => {
    return `
function erdInitDialogs(env) {
  // 重ねて開いた順に並ぶ。末尾が最前面
  var stack = [];

  function isOpen() { return stack.length > 0; }

  function openTable(tableId) {
    var table = env.data.tables.find(function(candidate) { return candidate.id === tableId; });
    if (table != null) { open(erdBuildTableDialog(table), table.detail.columns); }
  }

  function openRelation(relationId) {
    var relation = env.data.relations.find(function(candidate) { return candidate.id === relationId; });
    if (relation != null) { open(erdBuildRelationDialog(relation), []); }
  }

  function openColumn(rowElement) {
    var columns = stack[stack.length - 1].columns;
    var index = Number(rowElement.getAttribute('data-erd-column-index'));
    var members = erdStructMembers(columns, index);
    open(erdBuildColumnDialog(columns[index], members), members);
  }

  function open(html, columns) {
    var holder = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
    holder.innerHTML = html;
    var element = holder.firstChild;
    var previousFocus = document.activeElement;
    env.layer.appendChild(element);
    stack.push({ element: element, columns: columns, previousFocus: previousFocus });
    element.querySelector('.erd-dialog').focus();
  }

  function close() {
    var closed = stack.pop();
    closed.element.remove();
    if ((closed.previousFocus != null) && (closed.previousFocus.focus != null)) { closed.previousFocus.focus(); }
  }

  function selectTab(tabElement) {
    var dialog = tabElement.closest('.erd-dialog');
    var key = tabElement.getAttribute('data-erd-tab');
    dialog.querySelectorAll('[data-erd-tab]').forEach(function(tab) {
      tab.setAttribute('aria-selected', String(tab === tabElement));
    });
    dialog.querySelectorAll('[data-erd-panel]').forEach(function(panel) {
      panel.classList.toggle('erd-dialog-hidden', panel.getAttribute('data-erd-panel') !== key);
    });
  }

  function keepFocusInside(event) {
    var dialog = stack[stack.length - 1].element.querySelector('.erd-dialog');
    var focusable = Array.from(dialog.querySelectorAll('button, [tabindex="0"]'))
      .filter(function(element) { return element.getClientRects().length > 0; });
    var active = document.activeElement;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && ((active === first) || (active === dialog))) { event.preventDefault(); last.focus(); }
    if ((event.shiftKey === false) && (active === last)) { event.preventDefault(); first.focus(); }
  }

  function handleKeydown(event) {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'Tab') { keepFocusInside(event); }
    if ((event.key === 'Enter') && event.target.hasAttribute('data-erd-column-index')) {
      event.preventDefault();
      openColumn(event.target);
    }
  }

  env.layer.addEventListener('click', function(event) {
    var tabElement = event.target.closest('[data-erd-tab]');
    if (tabElement != null) { selectTab(tabElement); }
    if (event.target.closest('.erd-dialog-close') != null) { close(); }
  });
  env.layer.addEventListener('dblclick', function(event) {
    var rowElement = event.target.closest('[data-erd-column-index]');
    if (rowElement != null) { openColumn(rowElement); }
  });

  return { isOpen: isOpen, openTable: openTable, openRelation: openRelation, handleKeydown: handleKeydown };
}

function erdStructMembers(columns, index) {
  var following = columns.slice(index + 1);
  var end = following.findIndex(function(column) { return column.nestCount <= columns[index].nestCount; });
  return (end < 0) ? following : following.slice(0, end);
}

function erdBuildTableDialog(table) {
  var detail = table.detail;
  var schema = (detail.schemaName != null)
    ? erdBuildField(ERD_TEXTS.dialog.schema, (detail.schemaName !== '') ? detail.schemaName : ERD_TEXTS.dialog.defaultOption) : '';
  var names = '<div class="erd-dialog-fields">' + schema + erdBuildNameFields(detail.names) + '</div>';
  var options = '<div class="erd-dialog-fields">' + erdBuildField(ERD_TEXTS.dialog.characterSet, detail.characterSet)
    + erdBuildField(ERD_TEXTS.dialog.collate, detail.collate) + '</div>'
    + erdBuildField(ERD_TEXTS.dialog.otherDefinitionExpression, detail.definitionExpression, 'erd-dialog-multiline erd-dialog-code')
    + erdBuildField(ERD_TEXTS.dialog.otherTableOptionExpression, detail.optionExpression, 'erd-dialog-multiline erd-dialog-code');
  var hasOption = [detail.characterSet, detail.collate, detail.definitionExpression, detail.optionExpression].some(Boolean);
  var tabs = erdBuildTabs([
    { key: 'column', label: ERD_TEXTS.dialog.column, html: erdBuildColumnTable(detail.columns, detail.names.logicalName != null, true) },
    (detail.uniqueKeys != null)
      ? { key: 'unique', label: ERD_TEXTS.dialog.uniqueConstraint + ' (' + detail.uniqueKeys.length + ')', html: erdBuildKeys(detail.uniqueKeys) }
      : null,
    (detail.indexes != null)
      ? { key: 'index', label: ERD_TEXTS.dialog.index + ' (' + detail.indexes.length + ')', html: erdBuildKeys(detail.indexes) } : null,
    erdCheckTab(detail.checkExpression),
    { key: 'option', label: ERD_TEXTS.dialog.otherOption + (hasOption ? ' (+)' : ''), html: options }
  ]);
  return erdBuildDialog({
    title: ERD_TEXTS.dialog.table, wide: true,
    body: names + tabs + erdBuildField(ERD_TEXTS.dialog.description, table.description, 'erd-dialog-multiline'),
    accentStyle: erdColorVariables('bg', table.background)
  });
}

function erdCheckTab(expression) {
  return {
    key: 'check', label: ERD_TEXTS.dialog.check + ((expression !== '') ? ' (+)' : ''),
    html: erdBuildField(ERD_TEXTS.dialog.checkExpression, expression, 'erd-dialog-multiline erd-dialog-code')
  };
}

function erdBuildColumnDialog(column, members) {
  var hasOverride = [column.overrideNames.physicalName, column.overrideNames.logicalName].some(Boolean);
  var heading = erdBuildAttributes(column.attributes)
    + (hasOverride ? '<div class="erd-dialog-fields">' + erdBuildOverrideNameFields(column.overrideNames) + '</div>' : '')
    + '<div class="erd-dialog-fields">' + erdBuildNameFields(column.sharedNames) + '</div>';
  if (column.kind === 'struct') {
    return erdBuildDialog({
      title: ERD_TEXTS.dialog.structColumn, wide: true,
      body: heading + erdBuildColumnTable(members, column.names.logicalName != null, false)
        + erdBuildField(ERD_TEXTS.dialog.description, column.description, 'erd-dialog-multiline')
    });
  }

  var base = '<div class="erd-dialog-type">' + erdBuildField(ERD_TEXTS.dialog.columnType, column.typeName)
    + erdBuildTypeParameter(ERD_TEXTS.dialog.precision, column.precision) + erdBuildTypeParameter(ERD_TEXTS.dialog.scale, column.scale)
    + erdBuildAttributes(column.typeAttributes) + '</div>' + erdBuildField(ERD_TEXTS.dialog.description, column.description, 'erd-dialog-multiline');
  var options = '<div class="erd-dialog-fields">' + erdBuildField(ERD_TEXTS.dialog.characterSet, column.characterSet)
    + erdBuildField(ERD_TEXTS.dialog.collate, column.collate) + '</div>'
    + erdBuildField(ERD_TEXTS.dialog.otherOptionExpression, column.optionExpression, 'erd-dialog-multiline erd-dialog-code');
  var hasOption = [column.characterSet, column.collate, column.optionExpression].some(Boolean);
  var tabs = erdBuildTabs([
    { key: 'base', label: ERD_TEXTS.dialog.base, html: base },
    erdCheckTab(column.checkExpression),
    { key: 'option', label: ERD_TEXTS.dialog.otherOption + (hasOption ? ' (+)' : ''), html: options }
  ]);
  return erdBuildDialog({
    title: ERD_TEXTS.dialog.column, wide: false,
    body: heading + tabs + erdBuildField(ERD_TEXTS.dialog.defaultValue, column.defaultValue, 'erd-dialog-code')
  });
}

function erdBuildRelationDialog(relation) {
  var summary = relation.summary;
  var pairs = summary.columnNamePairs.map(function(pair) {
    return '<tr><td>' + erdEscape(pair.parentColumnName) + '</td><td>' + erdEscape(pair.childColumnName) + '</td></tr>';
  }).join('');
  var isVirtual = summary.relationType === 'virtual';
  var actions = isVirtual ? '' : '<div class="erd-dialog-fields">' + erdBuildField('ON UPDATE', summary.onUpdateAction)
    + erdBuildField('ON DELETE', summary.onDeleteAction) + '</div>';
  var body = erdBuildField(ERD_TEXTS.dialog.relationName, summary.relationName)
    + erdBuildAttributes([{ label: ERD_TEXTS.virtualRelation, checked: isVirtual }])
    + '<div class="erd-dialog-fields">' + erdBuildField(ERD_TEXTS.dialog.parentTable, summary.parentTableName)
    + erdBuildField(ERD_TEXTS.dialog.childTable, summary.childTableName) + '</div>'
    + '<div class="erd-dialog-scroll"><table class="erd-dialog-table erd-dialog-pairs"><thead><tr>'
    + erdBuildHeaderCell(ERD_TEXTS.dialog.referenceColumnParent) + erdBuildHeaderCell(ERD_TEXTS.dialog.foreignColumnChild)
    + '</tr></thead><tbody>' + pairs + '</tbody></table></div>'
    + '<div class="erd-dialog-fields">' + erdBuildField(ERD_TEXTS.dialog.parentCardinality, summary.parentCardinality)
    + erdBuildField(ERD_TEXTS.dialog.childCardinality, summary.childCardinality) + '</div>' + actions;
  return erdBuildDialog({
    title: ERD_TEXTS.dialog.relation, wide: false, body: body, accentStyle: erdColorVariables('bg', relation.line)
  });
}

function erdBuildHeaderCell(label) { return '<th>' + erdEscape(label) + '</th>'; }

function erdBuildDialog(content) {
  var accent = (content.accentStyle != null)
    ? '<div class="erd-dialog-accent erd-themed" style="' + content.accentStyle + '"></div>' : '';
  return '<div class="erd-dialog-backdrop"><div class="erd-dialog' + (content.wide ? ' erd-dialog-wide' : '')
    + '" role="dialog" aria-modal="true" aria-label="' + erdEscape(content.title) + '" tabindex="-1">' + accent
    + '<div class="erd-dialog-title">' + erdEscape(content.title) + '</div>'
    + '<div class="erd-dialog-body">' + content.body + '</div>'
    + '<div class="erd-dialog-actions"><button type="button" class="erd-dialog-close">' + erdEscape(ERD_TEXTS.dialog.close) + '</button></div></div></div>';
}

function erdBuildField(label, value, className) {
  if (value == null) { return ''; }
  var valueClass = 'erd-dialog-value' + ((className != null) ? ' ' + className : '');
  return '<div class="erd-dialog-field"><div class="erd-dialog-label">' + erdEscape(label) + '</div>'
    + '<div class="' + valueClass + '">' + ((value !== '') ? erdEscape(value) : '-') + '</div></div>';
}

// 型が使わない項目も空欄で残し、どの型でも同じ並びにする
function erdBuildTypeParameter(label, value) {
  if (value != null) { return erdBuildField(label, value); }
  return '<div class="erd-dialog-field erd-dialog-unused"><div class="erd-dialog-label">' + erdEscape(label) + '</div>'
    + '<div class="erd-dialog-value"></div></div>';
}

function erdBuildNameFields(names) {
  return erdBuildField(ERD_TEXTS.dialog.physicalName, names.physicalName)
    + erdBuildField(ERD_TEXTS.dialog.logicalName, names.logicalName);
}

function erdBuildOverrideNameFields(names) {
  return erdBuildField(ERD_TEXTS.dialog.overridePhysicalName, names.physicalName)
    + erdBuildField(ERD_TEXTS.dialog.overrideLogicalName, names.logicalName);
}

function erdBuildAttributes(attributes) {
  if (attributes.length === 0) { return ''; }
  var items = attributes.map(function(attribute) {
    return '<span class="erd-dialog-attribute" role="checkbox" aria-readonly="true" aria-checked="' + attribute.checked + '">'
      + '<span class="erd-dialog-check">' + (attribute.checked ? '\\u2713' : '') + '</span>' + erdEscape(attribute.label) + '</span>';
  }).join('');
  return '<div class="erd-dialog-attributes">' + items + '</div>';
}

function erdBuildTabs(candidates) {
  var tabs = candidates.filter(function(tab) { return tab != null; });
  var buttons = tabs.map(function(tab, index) {
    return '<button type="button" role="tab" data-erd-tab="' + tab.key + '" aria-selected="' + (index === 0) + '">'
      + erdEscape(tab.label) + '</button>';
  }).join('');
  var panels = tabs.map(function(tab, index) {
    return '<div role="tabpanel" class="erd-dialog-panel' + ((index === 0) ? '' : ' erd-dialog-hidden')
      + '" data-erd-panel="' + tab.key + '">' + tab.html + '</div>';
  }).join('');
  return '<div class="erd-dialog-tabs" role="tablist">' + buttons + '</div>' + panels;
}

function erdBuildColumnTable(columns, withLogicalName, inTable) {
  if (columns.length === 0) { return '<div class="erd-dialog-empty">' + erdEscape(ERD_TEXTS.dialog.noColumns) + '</div>'; }
  var baseNestCount = columns[0].nestCount;
  var check = function(checked) { return '<td class="erd-dialog-center">' + (checked ? '\\u2713' : '') + '</td>'; };
  var rows = columns.map(function(column, index) {
    var indentWidth = (column.nestCount - baseNestCount) * 16;
    var keys = inTable
      ? '<td class="erd-dialog-center">' + (column.primaryKey ? erdIcon('key', 'erd-key-primary') : '') + '</td>'
        + '<td class="erd-dialog-center">' + (column.foreignKey ? erdIcon('key', 'erd-key-foreign') : '') + '</td>' : '';
    return '<tr class="erd-dialog-column" tabindex="0" data-erd-column-index="' + index + '">' + keys
      + '<td><span style="margin-left:' + indentWidth + 'px">' + erdEscape(column.names.physicalName) + '</span></td>'
      + (withLogicalName ? '<td>' + erdEscape(column.names.logicalName) + '</td>' : '')
      + '<td>' + erdEscape(column.columnType) + '</td>' + check(column.notNull) + check(column.unique) + '</tr>';
  }).join('');
  return '<div class="erd-dialog-scroll"><table class="erd-dialog-table"><thead><tr>' + (inTable ? '<th>PK</th><th>FK</th>' : '')
    + erdBuildHeaderCell(ERD_TEXTS.dialog.physicalName) + (withLogicalName ? erdBuildHeaderCell(ERD_TEXTS.dialog.logicalName) : '')
    + erdBuildHeaderCell(ERD_TEXTS.dialog.type) + erdBuildHeaderCell(ERD_TEXTS.dialog.notNull)
    + erdBuildHeaderCell(ERD_TEXTS.dialog.unique) + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function erdBuildKeys(keys) {
  if (keys.length === 0) { return '<div class="erd-dialog-empty">' + erdEscape(ERD_TEXTS.dialog.none) + '</div>'; }
  return keys.map(function(key) {
    var withSort = key.columns.some(function(column) { return column.sortOrder != null; });
    var withNulls = key.columns.some(function(column) { return column.nullsOrder != null; });
    var orderCell = function(value) { return '<td>' + ((value !== '') ? erdEscape(value) : erdEscape(ERD_TEXTS.dialog.defaultOption)) + '</td>'; };
    var rows = key.columns.map(function(column, index) {
      return '<tr><td>' + (index + 1) + '</td><td>' + erdEscape(column.name) + '</td><td>' + erdEscape(column.columnType) + '</td>'
        + (withSort ? orderCell(column.sortOrder) : '') + (withNulls ? orderCell(column.nullsOrder) : '') + '</tr>';
    }).join('');
    var options = key.options.map(function(option) {
      return '<span class="erd-dialog-option">' + erdEscape(option) + '</span>';
    }).join('');
    var description = (key.description !== '')
      ? '<div class="erd-dialog-key-description">' + erdEscape(key.description) + '</div>' : '';
    return '<div class="erd-dialog-key"><div class="erd-dialog-key-name">'
      + ((key.name !== '') ? erdEscape(key.name) : erdEscape(ERD_TEXTS.dialog.noName)) + options + '</div>' + description
      + '<table class="erd-dialog-table"><thead><tr><th>#</th>' + erdBuildHeaderCell(ERD_TEXTS.dialog.physicalName) + erdBuildHeaderCell(ERD_TEXTS.dialog.type)
      + (withSort ? erdBuildHeaderCell(ERD_TEXTS.dialog.sortOrder) : '') + (withNulls ? erdBuildHeaderCell(ERD_TEXTS.dialog.nullsOrder) : '')
      + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }).join('');
}
`;
};

const initTexts = (): Record<string, string> => {
    return {
        base: t`Base`,
        characterSet: t`Character Set`,
        check: t`Check`,
        checkExpression: t`Check Expression`,
        childCardinality: t`Child Cardinality`,
        childTable: t`Child Table`,
        close: t`Close`,
        collate: t`Collate`,
        column: t`Column`,
        columnType: t`Column Type`,
        defaultOption: t`(Default)`,
        defaultValue: t`Default Value`,
        description: t`Description`,
        foreignColumnChild: t`Foreign column (Child)`,
        index: t`Index`,
        logicalName: t`Logical Name`,
        noColumns: t`No columns`,
        noName: t`(No name)`,
        none: t`None`,
        notNull: t`NotNull`,
        nullsOrder: t`Nulls Order`,
        otherDefinitionExpression: t`Other Definition Expression`,
        otherOption: t`Other Option`,
        otherOptionExpression: t`Other Option Expression`,
        otherTableOptionExpression: t`Other Table Option Expression`,
        overrideLogicalName: t`Override Logical Name`,
        overridePhysicalName: t`Override Physical Name`,
        parentCardinality: t`Parent Cardinality`,
        parentTable: t`Parent Table`,
        physicalName: t`Physical Name`,
        precision: t`Precision`,
        referenceColumnParent: t`Reference column (Parent)`,
        relation: t`Relation`,
        relationName: t`Relation Name`,
        scale: t`Scale`,
        schema: t`Schema`,
        sortOrder: t`Sort Order`,
        structColumn: t`Struct Column`,
        table: t`Table`,
        type: t`Type`,
        unique: t`Unique`,
        uniqueConstraint: t`Unique constraint`
    };
};

const initCss = (): string => {
    return `
.erd-dialog-backdrop {
  position: absolute; inset: 0; isolation: isolate; pointer-events: auto; display: flex; align-items: center; justify-content: center;
  background-color: rgba(0, 0, 0, 0.4); cursor: default;
}
.erd-dialog, .erd-dialog * { box-sizing: border-box; }
.erd-dialog {
  position: relative; display: flex; flex-direction: column; width: 640px; max-width: 94%; max-height: 90%;
  overflow: hidden; outline: none; user-select: text; text-align: left;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px; line-height: 1.5; color: var(--mui-palette-erd-tableText);
  background-color: var(--mui-palette-erd-panelBackground); border: 1px solid var(--mui-palette-erd-floatingBorder);
  border-radius: 8px; box-shadow: 0 12px 40px var(--mui-palette-erd-floatingShadow);
}
.erd-dialog.erd-dialog-wide { width: 960px; }
.erd-dialog-accent { height: 6px; flex-shrink: 0; background-color: var(--erd-bg); }
.erd-dialog-title { padding: 14px 24px 10px; font-size: 18px; font-weight: 500; flex-shrink: 0; }
.erd-dialog-body {
  padding: 12px 24px; overflow: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 14px;
  border-top: 1px solid var(--mui-palette-erd-cellBorder); border-bottom: 1px solid var(--mui-palette-erd-cellBorder);
}
.erd-dialog-body > * { flex-shrink: 0; }
.erd-dialog-actions { padding: 10px 24px; text-align: right; flex-shrink: 0; }
.erd-dialog button { font: inherit; color: inherit; cursor: pointer; }
.erd-dialog-close {
  padding: 5px 18px; border: 1px solid var(--erd-viewer-controlBorder); border-radius: 4px;
  background: var(--erd-viewer-controlBackground);
}
.erd-dialog-close:hover { background: var(--erd-viewer-controlHover); }
.erd-dialog-fields { display: flex; flex-wrap: wrap; gap: 14px; }
.erd-dialog-fields:empty { display: none; }
.erd-dialog-fields > .erd-dialog-field { flex: 1 1 160px; min-width: 0; }
.erd-dialog-label { font-size: 11px; color: var(--mui-palette-erd-textMuted); }
.erd-dialog-value {
  padding: 5px 8px; min-height: 30px; border: 1px solid var(--mui-palette-erd-cellBorder); border-radius: 4px;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.erd-dialog-value.erd-dialog-multiline {
  min-height: calc(${MULTILINE_ROWS.min} * 1.5em + 12px); max-height: calc(${MULTILINE_ROWS.max} * 1.5em + 12px); overflow: auto;
}
.erd-dialog-type { display: flex; gap: 14px; }
.erd-dialog-type > * { flex: 2 1 0; min-width: 0; }
.erd-dialog-type > .erd-dialog-field:first-child { flex-grow: 5; }
.erd-dialog-type > .erd-dialog-attributes { align-items: center; padding-top: 16px; }
.erd-dialog-unused { opacity: 0.5; }
.erd-dialog-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
.erd-dialog-attributes { display: flex; flex-wrap: wrap; gap: 8px 20px; }
.erd-dialog-attribute { display: inline-flex; align-items: center; gap: 6px; }
.erd-dialog-check {
  display: inline-block; width: 16px; height: 16px; line-height: 14px; text-align: center; font-size: 12px;
  border: 1px solid var(--mui-palette-erd-iconMuted); border-radius: 3px;
}
.erd-dialog-tabs { display: flex; flex-wrap: wrap; border-bottom: 1px solid var(--mui-palette-erd-cellBorder); }
.erd-dialog-tabs > button { padding: 8px 14px; border: none; border-bottom: 2px solid transparent; background: none; }
.erd-dialog-tabs > button[aria-selected="true"] { border-bottom-color: var(--mui-palette-erd-selection); font-weight: 600; }
.erd-dialog-panel { display: flex; flex-direction: column; gap: 14px; }
.erd-dialog-panel.erd-dialog-hidden { display: none; }
.erd-dialog-scroll { overflow: auto; max-height: 420px; border: 1px solid var(--mui-palette-erd-cellBorder); }
.erd-dialog-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; }
.erd-dialog-table th, .erd-dialog-table td {
  padding: 6px 10px; text-align: left; color: var(--mui-palette-erd-tableText); overflow-wrap: anywhere;
  border-bottom: 1px solid var(--mui-palette-erd-cellBorder);
}
.erd-dialog-table th {
  position: sticky; top: 0; z-index: 1; font-weight: 600; white-space: nowrap;
  background-color: var(--mui-palette-erd-panelBackground);
}
.erd-dialog-table tbody tr:last-child td { border-bottom: none; }
.erd-dialog-pairs th, .erd-dialog-pairs td { width: 50%; }
.erd-dialog-column { cursor: pointer; }
.erd-dialog-column:hover td { background-color: var(--mui-palette-erd-hoverBackground); }
.erd-dialog-column:focus { outline: none; }
.erd-dialog-column:focus td { background-color: var(--mui-palette-erd-selectionRow); }
.erd-dialog-table .erd-dialog-center { text-align: center; }
.erd-dialog-key-name { font-weight: 600; margin-bottom: 4px; }
.erd-dialog-key-description { margin-bottom: 4px; white-space: pre-wrap; color: var(--mui-palette-erd-textMuted); }
.erd-dialog-key .erd-dialog-table { border: 1px solid var(--mui-palette-erd-cellBorder); }
.erd-dialog-option {
  margin-left: 8px; padding: 1px 6px; font-size: 10px; border-radius: 3px;
  border: 1px solid var(--mui-palette-erd-iconMuted);
}
.erd-dialog-empty { padding: 12px 0; color: var(--mui-palette-erd-textMuted); }
`;
};

// 内容に合わせて伸びる複数行欄の行数。上限を超えた分は欄の中でスクロールする
const MULTILINE_ROWS = { min: 3, max: 7 } as const;

const PortableDialog: PortableDialog = { runtimeScript: initRuntimeScript, texts: initTexts, css: initCss } as const;
export default PortableDialog;
