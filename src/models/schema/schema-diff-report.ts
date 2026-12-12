import {
    DifferenceCategory, DifferenceValue, SchemaDiff, SchemaDifference, SchemaDiffDirection, SchemaDiffFormat,
    SchemaDiffReportContext
} from "~/models/schema/schema-difference";
import { SchemaWarning } from "~/models/schema/schema-snapshot";

type SchemaDiffReport = {
    /** models 層はコンソールを持たないため、出力先ごとの文字列を返して CLI に書かせる。 */
    format: (
        diff: SchemaDiff, context: SchemaDiffReportContext, format: SchemaDiffFormat
    ) => SchemaDiffReportResult
};

type SchemaDiffReportResult = { stdout: string, stderr: string };

const formatReport = (
    diff: SchemaDiff, context: SchemaDiffReportContext, format: SchemaDiffFormat
): SchemaDiffReportResult => {
    const stderr = formatWarningsAsText(diff.warnings);

    if (format === "json") {
        return { stdout: formatSchemaDiffAsJson(diff, context), stderr };
    }

    if (format === "markdown") {
        return { stdout: formatSchemaDiffAsMarkdown(diff, context), stderr };
    }

    return { stdout: formatSchemaDiffAsText(diff, context), stderr };
};

const formatWarningsAsText = (warnings: readonly SchemaWarning[]): string => {
    if (warnings.length === 0) {
        return "";
    }

    const lines = warnings.map(warning => `warn: ${warning.message}`);
    return `${lines.join("\n")}\n`;
};

const formatSchemaDiffAsJson = (diff: SchemaDiff, context: SchemaDiffReportContext): string => {
    return JSON.stringify({
        direction: context.direction,
        databaseType: context.databaseType,
        expected: context.expectedLabel,
        actual: context.actualLabel,
        ignoredTableNames: context.ignoredTableNames,
        differences: diff.differences,
        warnings: diff.warnings
    });
};

/** designToRevision では expected(現在)/actual(比較元) を Before=actual / After=expected の順に入れ替えて見せる。 */
const toDisplayValues = (difference: SchemaDifference, direction: SchemaDiffDirection) => {
    return (direction === "designToDatabase")
        ? { left: difference.expected, right: difference.actual }
        : { left: difference.actual, right: difference.expected };
};

const formatSchemaDiffAsText = (diff: SchemaDiff, context: SchemaDiffReportContext): string => {
    const header = formatTextHeader(context);

    if (diff.differences.length === 0) {
        return `${header}\n\nNo differences found.\n`;
    }

    const labels = toCategoryLabels(context.direction);
    const body = formatTextBody(diff.differences, context.direction, labels);
    const summary = formatTextSummary(diff.differences, context.direction);

    return `${header}\n\n${body}\n${summary}\n`;
};

const formatTextHeader = (context: SchemaDiffReportContext): string => {
    const [expectedLabel, actualLabel] = (context.direction === "designToDatabase")
        ? ["design  ", "database"] : ["current ", "from    "];

    const lines = [
        "ERD Designer schema check",
        `  ${expectedLabel} : ${context.expectedLabel}  (${context.databaseType} / ${context.expectedTableCount} tables)`,
        `  ${actualLabel} : ${context.actualLabel}`
    ];

    if (context.ignoredTableNames.length > 0) {
        lines.push(`  ignored   : ${context.ignoredTableNames.length} tables (${context.ignoredTableNames.join(", ")})`);
    }

    return lines.join("\n");
};

type CategoryLabels = { [key in DifferenceCategory]: string };

const toCategoryLabels = (direction: SchemaDiffDirection): CategoryLabels => {
    return (direction === "designToDatabase") ? DESIGN_TO_DATABASE_LABELS : DESIGN_TO_REVISION_LABELS;
};

// missing/unexpected の意味は SchemaComparison.compare() 側で固定(actual 側から見た意味)だが、
// 呼び出し側にとっての自然な言葉は方向で変わる。db-diff なら「設計に無い」、erd-diff なら「削除された」。
const DESIGN_TO_DATABASE_LABELS: CategoryLabels = {
    "schema.missing": "Missing schema", "schema.unexpected": "Schema not in the design",
    "table.missing": "Missing table", "table.unexpected": "Table not in the design",
    "table.comment": "Table comment mismatch",
    "column.missing": "Missing column", "column.unexpected": "Column not in the design",
    "column.type": "Type mismatch", "column.nullability": "Nullability mismatch",
    "column.default": "Default value mismatch", "column.autoIncrement": "Auto-increment mismatch",
    "column.comment": "Column comment mismatch", "column.logicalName": "Logical name mismatch",
    "primaryKey": "Primary key mismatch",
    "uniqueKey.missing": "Missing unique key", "uniqueKey.unexpected": "Unique key not in the design",
    "uniqueKey.columns": "Unique key columns mismatch",
    "index.missing": "Missing index", "index.unexpected": "Index not in the design",
    "index.columns": "Index columns mismatch", "index.type": "Index type mismatch",
    "foreignKey.missing": "Missing foreign key", "foreignKey.unexpected": "Foreign key not in the design",
    "foreignKey.reference": "Foreign key reference mismatch",
    "template.missing": "Missing DDL template", "template.unexpected": "DDL template not in the design",
    "template.prologue": "DDL template prologue mismatch",
    "template.table.missing": "Missing DDL template query", "template.table.unexpected": "DDL template query not in the design",
    "template.table.query": "DDL template query mismatch"
} as const;

const DESIGN_TO_REVISION_LABELS: CategoryLabels = {
    "schema.missing": "Added schema", "schema.unexpected": "Removed schema",
    "table.missing": "Added table", "table.unexpected": "Removed table",
    "table.comment": "Table comment changed",
    "column.missing": "Added column", "column.unexpected": "Removed column",
    "column.type": "Type changed", "column.nullability": "Nullability changed",
    "column.default": "Default value changed", "column.autoIncrement": "Auto-increment changed",
    "column.comment": "Comment changed", "column.logicalName": "Logical name changed",
    "primaryKey": "Primary key changed",
    "uniqueKey.missing": "Added unique key", "uniqueKey.unexpected": "Removed unique key",
    "uniqueKey.columns": "Unique key columns changed",
    "index.missing": "Added index", "index.unexpected": "Removed index",
    "index.columns": "Index columns changed", "index.type": "Index type changed",
    "foreignKey.missing": "Added foreign key", "foreignKey.unexpected": "Removed foreign key",
    "foreignKey.reference": "Foreign key reference changed",
    "template.missing": "Added DDL template", "template.unexpected": "Removed DDL template",
    "template.prologue": "DDL template prologue changed",
    "template.table.missing": "Added DDL template query", "template.table.unexpected": "Removed DDL template query",
    "template.table.query": "DDL template query changed"
} as const;

const formatTextBody = (
    differences: readonly SchemaDifference[], direction: SchemaDiffDirection, labels: CategoryLabels
): string => {
    const schemaDifferences = differences.filter(difference => isSchemaLevelCategory(difference.category));
    const templateDifferences = differences.filter(difference => isTemplateCategory(difference.category));
    const missingTables = differences.filter(difference => (difference.category === "table.missing"));
    const unexpectedTables = differences.filter(difference => (difference.category === "table.unexpected"));
    const changedTableGroups = groupChangedTableDifferences(differences);

    const sections = [
        ...schemaDifferences.map(difference => formatDifferenceLine(difference, direction, labels)),
        ...changedTableGroups.map(group => formatTableSection(group.tableLabel, group.differences, direction, labels)),
        ...formatNamedTableSection("DDL templates", templateDifferences, direction, labels),
        ...formatNamedTableSection("Missing tables", missingTables, direction, labels),
        ...formatNamedTableSection("Tables not in the design", unexpectedTables, direction, labels)
    ];

    return sections.join("\n\n");
};

type DifferenceGroup = { tableLabel: string, differences: readonly SchemaDifference[] };

// 同名のテーブルは複数のスキーマにあり得るため、スキーマ名まで含めて1テーブルとみなす。
const groupChangedTableDifferences = (differences: readonly SchemaDifference[]): readonly DifferenceGroup[] => {
    const changedTableDifferences = differences.filter(difference => isChangedTableCategory(difference.category));

    const tableKeys = Array.from(new Set(changedTableDifferences.map(difference => toTableKey(difference))));
    return tableKeys.map(tableKey => {
        const groupDifferences = changedTableDifferences.filter(difference => (toTableKey(difference) === tableKey));
        return { tableLabel: toTableLabel(groupDifferences[0]), differences: groupDifferences };
    });
};

const isChangedTableCategory = (category: DifferenceCategory): boolean => {
    return (isTableLevelCategory(category) === false) && (isSchemaLevelCategory(category) === false)
        && (isTemplateCategory(category) === false);
};

const isTableLevelCategory = (category: DifferenceCategory): boolean => {
    return (category === "table.missing") || (category === "table.unexpected");
};

const isSchemaLevelCategory = (category: DifferenceCategory): boolean => {
    return (category === "schema.missing") || (category === "schema.unexpected");
};

// テンプレートの差分は対象テーブルを持つものも含めてテンプレートの節にまとめ、テーブル別の節には入れない。
// テーブルの追加・削除に伴うクエリ差分が、テーブル別の節と Missing tables の両方に現れるのを防ぐため。
const isTemplateCategory = (category: DifferenceCategory): boolean => {
    return isTemplateLevelCategory(category) || isTemplateTableCategory(category);
};

const isTemplateLevelCategory = (category: DifferenceCategory): boolean => {
    return (category === "template.missing") || (category === "template.unexpected")
        || (category === "template.prologue");
};

const isTemplateTableCategory = (category: DifferenceCategory): boolean => {
    return (category === "template.table.missing") || (category === "template.table.unexpected")
        || (category === "template.table.query");
};

const toTableKey = (difference: SchemaDifference): string => {
    return `${difference.schemaName} ${difference.tableName}`;
};

const toTableLabel = (difference: SchemaDifference): string => {
    return (difference.schemaName !== "") ? `${difference.schemaName}.${difference.tableName}` : difference.tableName;
};

const formatTableSection = (
    tableLabel: string, differences: readonly SchemaDifference[], direction: SchemaDiffDirection, labels: CategoryLabels
): string => {
    const lines = differences.map(difference => indentLines(formatDifferenceLine(difference, direction, labels)));
    return `${quoteTextValue(tableLabel)}\n${lines.join("\n")}`;
};

const formatNamedTableSection = (
    title: string, differences: readonly SchemaDifference[], direction: SchemaDiffDirection, labels: CategoryLabels
): readonly string[] => {
    if (differences.length === 0) {
        return [];
    }

    const lines = differences.map(difference => indentLines(formatDifferenceLine(difference, direction, labels)));
    return [`${title}\n${lines.join("\n")}`];
};

// 複数行の値(SQL)の2行目以降も、1行目と同じ桁に揃えて表の見出しの下に収める。
const indentLines = (text: string): string => {
    const lines = text.split("\n");
    return lines.map(line => `  ${line}`).join("\n");
};

const formatDifferenceLine = (
    difference: SchemaDifference, direction: SchemaDiffDirection, labels: CategoryLabels
): string => {
    const label = labels[difference.category];
    const { left, right } = toDisplayValues(difference, direction);
    const [leftKey, rightKey] = (direction === "designToDatabase") ? ["design", "database"] : ["before", "after"];

    const parts = [
        (difference.targetName !== "") ? quoteTextValue(difference.targetName) : null,
        formatTextTableEntry(difference),
        formatTextValueEntry(leftKey, left),
        formatTextValueEntry(rightKey, right)
    ].filter(part => (part != null));

    return (parts.length > 0) ? `${label}: ${parts.join(", ")}` : label;
};

// テンプレートのクエリ差分はテーブル別の節ではなく DDL templates 節に並ぶため、対象テーブルを行の中で示す。
const formatTextTableEntry = (difference: SchemaDifference): string | null => {
    if (isTemplateTableCategory(difference.category) === false) {
        return null;
    }

    return `table=${quoteTextValue(toTableLabel(difference))}`;
};

// absent / present はラベル自体が事実を語っているため項目ごと落とす。
// blank は「値が空になった」ことが差分の中身なので (empty) と明示する。
const formatTextValueEntry = (key: string, value: DifferenceValue): string | null => {
    if ((value.state === "absent") || (value.state === "present")) {
        return null;
    }
    if (value.state === "blank") {
        return `${key}=(empty)`;
    }

    return `${key}=${quoteTextValue(value.text)}`;
};

// 値の内部に空白やカンマが含まれるため、区切りと値の境界をバッククォートで確定させる。
const quoteTextValue = (value: string): string => {
    return `\`${value}\``;
};

const formatTextSummary = (differences: readonly SchemaDifference[], direction: SchemaDiffDirection): string => {
    const changedTableCount = new Set(
        differences.filter(difference => isChangedTableCategory(difference.category))
            .map(difference => toTableKey(difference))
    ).size;
    const templateCount = differences.filter(difference => isTemplateCategory(difference.category)).length;

    const unexpectedTableCount = differences.filter(difference => (difference.category === "table.unexpected")).length;
    const missingTableCount = differences.filter(difference => (difference.category === "table.missing")).length;

    const unexpectedLabel = (direction === "designToDatabase") ? "unexpected table" : "removed table";
    const missingLabel = (direction === "designToDatabase") ? "missing table" : "added table";

    const parts = [
        (changedTableCount > 0) ? `${changedTableCount} table(s) changed` : null,
        (templateCount > 0) ? `${templateCount} DDL template difference(s)` : null,
        (missingTableCount > 0) ? `${missingTableCount} ${missingLabel}(s)` : null,
        (unexpectedTableCount > 0) ? `${unexpectedTableCount} ${unexpectedLabel}(s)` : null
    ].filter(part => (part != null));

    const suffix = (parts.length > 0) ? ` (${parts.join(", ")})` : "";

    return `${differences.length} differences${suffix}`;
};

const formatSchemaDiffAsMarkdown = (diff: SchemaDiff, context: SchemaDiffReportContext): string => {
    const heading = (context.direction === "designToDatabase")
        ? "### ⚠️ Schema differences detected" : "### 📐 Schema changes";
    const subtitle = `\`${context.expectedLabel}\` ↔ \`${context.actualLabel}\` (${context.databaseType})`;

    if (diff.differences.length === 0) {
        return `${heading}\n\n${subtitle}\n\nNo differences found.\n`;
    }

    const labels = toCategoryLabels(context.direction);
    const [leftHeader, rightHeader] = (context.direction === "designToDatabase")
        ? ["Design", "Database"] : ["Before", "After"];

    const header = ["| Table | Kind | Target | " + leftHeader + " | " + rightHeader + " |", "|---|---|---|---|---|"];
    const rows = diff.differences.map(difference => formatMarkdownRow(difference, context.direction, labels));
    const summary = formatTextSummary(diff.differences, context.direction);

    return [heading, "", subtitle, "", ...header, ...rows, "", summary, ""].join("\n");
};

const formatMarkdownRow = (
    difference: SchemaDifference, direction: SchemaDiffDirection, labels: CategoryLabels
): string => {
    const label = labels[difference.category];
    const { left, right } = toDisplayValues(difference, direction);
    const tableCell = (difference.tableName !== "") ? `\`${toTableLabel(difference)}\`` : "—";
    const targetCell = (difference.targetName !== "") ? `\`${difference.targetName}\`` : "—";

    return `| ${tableCell} | ${label} | ${targetCell} | ${toMarkdownCell(left)} | ${toMarkdownCell(right)} |`;
};

const toMarkdownCell = (value: DifferenceValue): string => {
    if ((value.state === "absent") || (value.state === "present")) {
        return "—";
    }
    if (value.state === "blank") {
        return "*(empty)*";
    }

    return formatMarkdownValue(value.text);
};

// 複数行の値は行ごとにコードスパンへ分け、<br> で連結する(表のセル内では改行できないため)。
const formatMarkdownValue = (value: string): string => {
    const lines = value.split(/\r?\n/);
    const spans = lines.map(line => formatMarkdownLine(line));
    return spans.join("<br>");
};

// Markdown 表のセル区切りを壊さないため | は実体参照へ置き換える。
// 値自体がバッククォートを含む場合はコードスパンの区切りを二重化し、両端に空白を入れて閉じ位置を確定させる。
const formatMarkdownLine = (value: string): string => {
    if (value === "") {
        return "";
    }

    const escaped = value.replaceAll("|", "&#124;");
    if (escaped.includes("`") === false) {
        return `\`${escaped}\``;
    }

    return `\`\` ${escaped} \`\``;
};

const SchemaDiffReport: SchemaDiffReport = { format: formatReport } as const;

export default SchemaDiffReport;
