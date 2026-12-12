import { ExpandedTemplateSnapshot, TemplateSnapshot, TemplateTableSnapshot } from "~/models/schema/schema-snapshot";

type TemplateMatcher = {
    /**
     * Matches templates by templateId, and also finds the table differences of the templates present on both sides.
     * missingExpected holds templates absent from actual, unexpectedActual those absent from expected.
     * A template with an invalid pattern on either side is left out of every result.
     */
    match: (
        expected: readonly TemplateSnapshot[], actual: readonly TemplateSnapshot[], withSchema: boolean
    ) => TemplateMatchResult
};

type TemplateMatchResult = {
    pairs: TemplateMatchPair[];
    missingExpected: ExpandedTemplateSnapshot[];
    unexpectedActual: ExpandedTemplateSnapshot[];
};

export type TemplateMatchPair = {
    expected: ExpandedTemplateSnapshot;
    actual: ExpandedTemplateSnapshot;
    /** Tables only in expected. */
    addedTables: TemplateTableSnapshot[];
    /** Tables only in actual. */
    removedTables: TemplateTableSnapshot[];
    changedTables: ChangedTemplateTable[];
    prologueChanged: boolean;
};

type ChangedTemplateTable = {
    schemaName: string;
    tableName: string;
    expectedQuery: string;
    actualQuery: string;
};

const match = (
    expectedTemplates: readonly TemplateSnapshot[], actualTemplates: readonly TemplateSnapshot[], withSchema: boolean
): TemplateMatchResult => {
    // 片側だけが無効な場合も比較できないため、両側の無効な templateId をまとめて除く。
    // 除かないと、もう片側のテンプレートが追加・削除に見える。
    const invalidTemplateIds = new Set([...expectedTemplates, ...actualTemplates]
        .filter(template => (template.status === "invalidPattern"))
        .map(template => template.templateId));
    const expected = toComparableTemplates(expectedTemplates, invalidTemplateIds);
    const actual = toComparableTemplates(actualTemplates, invalidTemplateIds);

    const actualById = new Map(actual.map(template => [template.templateId, template]));
    const expectedIds = new Set(expected.map(template => template.templateId));

    const pairs = expected.flatMap(expectedTemplate => {
        const actualTemplate = actualById.get(expectedTemplate.templateId);
        if (actualTemplate == null) {
            return [];
        }

        return [toPair(expectedTemplate, actualTemplate, withSchema)];
    });
    const missingExpected = expected.filter(template => (actualById.has(template.templateId) === false));
    const unexpectedActual = actual.filter(template => (expectedIds.has(template.templateId) === false));

    return { pairs, missingExpected, unexpectedActual };
};

const toComparableTemplates = (
    templates: readonly TemplateSnapshot[], invalidTemplateIds: ReadonlySet<string>
): ExpandedTemplateSnapshot[] => {
    return templates.filter((template): template is ExpandedTemplateSnapshot =>
        (template.status === "expanded") && (invalidTemplateIds.has(template.templateId) === false));
};

const toPair = (
    expected: ExpandedTemplateSnapshot, actual: ExpandedTemplateSnapshot, withSchema: boolean
): TemplateMatchPair => {
    const tablePairs = toTablePairs(expected.tables, actual.tables, withSchema);
    const pairedActualTables = new Set(tablePairs.values());

    const addedTables = expected.tables.filter(table => (tablePairs.has(table) === false));
    const removedTables = actual.tables.filter(table => (pairedActualTables.has(table) === false));
    const changedTables = expected.tables.flatMap(expectedTable => {
        const actualTable = tablePairs.get(expectedTable);
        if ((actualTable == null) || (actualTable.query === expectedTable.query)) {
            return [];
        }

        return [{
            schemaName: expectedTable.schemaName, tableName: expectedTable.tableName,
            expectedQuery: expectedTable.query, actualQuery: actualTable.query
        }];
    });

    return {
        expected, actual, addedTables, removedTables, changedTables,
        prologueChanged: (expected.prologue !== actual.prologue)
    };
};

// expected のテーブルから、対応する actual のテーブルを引けるようにする。
const toTablePairs = (
    expectedTables: readonly TemplateTableSnapshot[], actualTables: readonly TemplateTableSnapshot[],
    withSchema: boolean
): Map<TemplateTableSnapshot, TemplateTableSnapshot> => {
    const actualByQualifiedName = new Map(actualTables.map(table => [toQualifiedKey(table), table]));
    const qualifiedPairs = expectedTables.flatMap(expectedTable => {
        const actualTable = actualByQualifiedName.get(toQualifiedKey(expectedTable));
        return (actualTable != null) ? [[expectedTable, actualTable] as const] : [];
    });
    const tablePairs = new Map(qualifiedPairs);
    if (withSchema) {
        return tablePairs;
    }

    // スキーマを無視する場合も、同名テーブルの取り違えを避けるため、スキーマまで一致する組を優先する。
    const pairedActualTables = new Set(tablePairs.values());
    const namePairs = toNamePairs(
        expectedTables.filter(table => (tablePairs.has(table) === false)),
        actualTables.filter(table => (pairedActualTables.has(table) === false))
    );

    return new Map([...qualifiedPairs, ...namePairs]);
};

const toQualifiedKey = (table: TemplateTableSnapshot): string => {
    return `${table.schemaName} ${table.tableName}`;
};

const toNamePairs = (
    expectedTables: readonly TemplateTableSnapshot[], actualTables: readonly TemplateTableSnapshot[]
): (readonly [TemplateTableSnapshot, TemplateTableSnapshot])[] => {
    // 同名テーブルは複数のスキーマにあり得るため、使った actual を記録して1回だけ対にする。
    const consumedTables = new Set<TemplateTableSnapshot>();

    return expectedTables.flatMap(expectedTable => {
        const actualTable = actualTables.find(candidate =>
            (candidate.tableName === expectedTable.tableName) && (consumedTables.has(candidate) === false));
        if (actualTable == null) {
            return [];
        }

        consumedTables.add(actualTable);
        return [[expectedTable, actualTable] as const];
    });
};

const TemplateMatcher: TemplateMatcher = { match } as const;

export default TemplateMatcher;
