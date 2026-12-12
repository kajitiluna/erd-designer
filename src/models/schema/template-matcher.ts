import { TemplateSnapshot, TemplateTableSnapshot } from "~/models/schema/schema-snapshot";

type TemplateMatcher = {
    /**
     * templateId で突き合わせ、両側に存在するテンプレートはテーブル単位の差分まで求める。
     * missingExpected は actual に無いテンプレート、unexpectedActual は expected に無いテンプレート。
     */
    match: (expected: TemplateSnapshot[], actual: TemplateSnapshot[], withSchema: boolean) => TemplateMatchResult
};

type TemplateMatchResult = {
    pairs: TemplateMatchPair[];
    missingExpected: TemplateSnapshot[];
    unexpectedActual: TemplateSnapshot[];
};

export type TemplateMatchPair = {
    expected: TemplateSnapshot;
    actual: TemplateSnapshot;
    /** expected にだけあるテーブル。 */
    addedTables: TemplateTableSnapshot[];
    /** actual にだけあるテーブル。 */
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
    expectedTemplates: TemplateSnapshot[], actualTemplates: TemplateSnapshot[], withSchema: boolean
): TemplateMatchResult => {
    const actualById = new Map(actualTemplates.map(template => [template.templateId, template]));
    const expectedIds = new Set(expectedTemplates.map(template => template.templateId));

    const pairs = expectedTemplates.flatMap(expectedTemplate => {
        const actualTemplate = actualById.get(expectedTemplate.templateId);
        if (actualTemplate == null) {
            return [];
        }

        return [toPair(expectedTemplate, actualTemplate, withSchema)];
    });
    const missingExpected = expectedTemplates.filter(template => (actualById.has(template.templateId) === false));
    const unexpectedActual = actualTemplates.filter(template => (expectedIds.has(template.templateId) === false));

    return { pairs, missingExpected, unexpectedActual };
};

const toPair = (expected: TemplateSnapshot, actual: TemplateSnapshot, withSchema: boolean): TemplateMatchPair => {
    const toKey = (table: TemplateTableSnapshot): string => {
        return withSchema ? `${table.schemaName} ${table.tableName}` : table.tableName;
    };

    const expectedByKey = new Map(expected.tables.map(table => [toKey(table), table]));
    const actualByKey = new Map(actual.tables.map(table => [toKey(table), table]));

    const addedTables = expected.tables.filter(table => (actualByKey.has(toKey(table)) === false));
    const removedTables = actual.tables.filter(table => (expectedByKey.has(toKey(table)) === false));
    const changedTables = expected.tables.flatMap(expectedTable => {
        const actualTable = actualByKey.get(toKey(expectedTable));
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

const TemplateMatcher: TemplateMatcher = { match } as const;

export default TemplateMatcher;
