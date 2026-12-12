import { DifferenceCategory, DifferenceValue, SchemaDifference } from "~/models/schema/schema-difference";
import { SchemaCompareScope, TemplateSnapshot } from "~/models/schema/schema-snapshot";
import TemplateMatcher, { TemplateMatchPair } from "~/models/schema/template-matcher";

type TemplateComparison = {
    /**
     * Compares DDL template expansions per templateId and table. The direction is the same as
     * SchemaComparison.compare: what is in expected but not in actual is missing.
     * A difference with an empty tableName concerns the whole template.
     */
    compare: (
        expected: TemplateSnapshot[], actual: TemplateSnapshot[], scope: SchemaCompareScope
    ) => SchemaDifference[]
};

const ABSENT_VALUE: DifferenceValue = { state: "absent" };
const PRESENT_VALUE: DifferenceValue = { state: "present" };

const compare = (
    expected: TemplateSnapshot[], actual: TemplateSnapshot[], scope: SchemaCompareScope
): SchemaDifference[] => {
    const matchResult = TemplateMatcher.match(expected, actual, scope.withSchema);

    const missingDifferences = matchResult.missingExpected.map(template => {
        return toDifference("template.missing", "", "", template.name, PRESENT_VALUE, ABSENT_VALUE);
    });
    const unexpectedDifferences = matchResult.unexpectedActual.map(template => {
        return toDifference("template.unexpected", "", "", template.name, ABSENT_VALUE, PRESENT_VALUE);
    });
    const pairDifferences = matchResult.pairs.flatMap(pair => toPairDifferences(pair));

    return [...missingDifferences, ...unexpectedDifferences, ...pairDifferences];
};

const toPairDifferences = (pair: TemplateMatchPair): SchemaDifference[] => {
    const templateName = pair.expected.name;

    const prologueDifferences = pair.prologueChanged ? [
        toDifference("template.prologue", "", "", templateName,
            toQueryValue(pair.expected.prologue), toQueryValue(pair.actual.prologue))
    ] : [];
    const addedDifferences = pair.addedTables.map(table => {
        return toDifference("template.table.missing", table.schemaName, table.tableName, templateName,
            toQueryValue(table.query), ABSENT_VALUE);
    });
    const removedDifferences = pair.removedTables.map(table => {
        return toDifference("template.table.unexpected", table.schemaName, table.tableName, templateName,
            ABSENT_VALUE, toQueryValue(table.query));
    });
    const changedDifferences = pair.changedTables.map(table => {
        return toDifference("template.table.query", table.schemaName, table.tableName, templateName,
            toQueryValue(table.expectedQuery), toQueryValue(table.actualQuery));
    });

    return [...prologueDifferences, ...addedDifferences, ...removedDifferences, ...changedDifferences];
};

// プロローグは空文字になり得る。空は「値が無い」状態として blank で表す。
const toQueryValue = (text: string): DifferenceValue => {
    return (text !== "") ? { state: "value", text } : { state: "blank" };
};

const toDifference = (
    category: DifferenceCategory, schemaName: string, tableName: string, targetName: string,
    expected: DifferenceValue, actual: DifferenceValue
): SchemaDifference => {
    return { category, schemaName, tableName, targetName, expected, actual };
};

const TemplateComparison: TemplateComparison = { compare } as const;

export default TemplateComparison;
