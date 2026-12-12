import {
    ExpandedTemplateSnapshot, TableSnapshot, TemplateSnapshot, TemplateTableSnapshot
} from "~/models/schema/schema-snapshot";
import SqlComment from "~/models/schema/sql-comment";
import TemplateMatcher, { TemplateMatchPair } from "~/models/schema/template-matcher";
import MigrationStatements, { MigrationStatement } from "~/models/schema/schema-migration-ddl/migration-statement";

type TemplateDifference = {
    /**
     * Builds statements for the DDL templates.
     * Template SQL is emitted as written, the same as export-ddl: whether it is terminated is up to its author.
     *
     * For a revision source, they come from the differences between expected and actual.
     * Only added templates and tables added to a template become executable SQL. Other differences
     * (changed or removed queries, a changed prologue) have no safe way to be applied, so they are reported
     * as unsupported with the SQL before and after.
     * Every target table exists in the design, and the migration creates the missing ones,
     * so their presence in actual does not matter.
     *
     * A database has no template expansion to compare with, so only the queries for the tables in
     * createdTables are emitted. A prologue may already have been applied there, so it is left commented out.
     */
    toStatements: (args: ToStatementsArgs) => MigrationStatement[]
};

/** Where the DDL templates are compared against: another design revision, or a live database. */
export type TemplateSource =
    {
        sourceType: "revision",
        expected: readonly TemplateSnapshot[],
        actual: readonly TemplateSnapshot[]
    }
    | { sourceType: "database", expected: readonly TemplateSnapshot[] };

type ToStatementsArgs = {
    templates: TemplateSource;
    /** Tables the migration creates. */
    createdTables: readonly CreatedTable[];
};

type CreatedTable = Pick<TableSnapshot, "schemaName" | "tableName">;

const toStatements = (args: ToStatementsArgs): MigrationStatement[] => {
    const { templates, createdTables } = args;
    if (templates.sourceType === "database") {
        return templates.expected.flatMap(template => toCreatedTableStatements(template, createdTables));
    }

    return toRevisionStatements(templates.expected, templates.actual);
};

const toRevisionStatements = (
    expectedTemplates: readonly TemplateSnapshot[], actualTemplates: readonly TemplateSnapshot[]
): MigrationStatement[] => {
    // migrate-ddl は常にスキーマ修飾するため、テーブルの突き合わせも常にスキーマ込みで行う。
    const match = TemplateMatcher.match(expectedTemplates, actualTemplates, true);

    const addedTemplateStatements = match.missingExpected.flatMap(template => toAddedTemplateStatements(template));
    const pairStatements = match.pairs.flatMap(pair => toPairStatements(pair));
    // 対象テーブルが無かったテンプレートは SQL が一度も出力されておらず、戻すべきものが無い。
    const removedTemplateStatements = match.unexpectedActual
        .filter(template => (template.tables.length > 0))
        .map(template => toRemovedTemplateUnsupported(template));

    return [...addedTemplateStatements, ...pairStatements, ...removedTemplateStatements];
};

const toAddedTemplateStatements = (template: ExpandedTemplateSnapshot): MigrationStatement[] => {
    // prologue は対象テーブルのクエリの前提であり、対象が無ければ単独で出力しない。
    if (template.tables.length === 0) {
        return [];
    }

    const tableStatements = template.tables.map(table => toTableStatement(table));
    const prologue = (template.prologue !== "")
        ? [MigrationStatements.tableTemplate({ schemaName: "", tableName: "" }, template.prologue)]
        : [];

    return [...prologue, ...tableStatements];
};

const toTableStatement = (table: TemplateTableSnapshot): MigrationStatement => {
    return MigrationStatements.tableTemplate(table, table.query);
};

const toPairStatements = (pair: TemplateMatchPair): MigrationStatement[] => {
    // 対象テーブルが無かったテンプレートは prologue も出力されていないため、新規の適用として扱う。
    if (pair.actual.tables.length === 0) {
        return toAddedTemplateStatements(pair.expected);
    }

    const templateName = toQuotedName(pair.expected.name);
    const addedStatements = pair.addedTables.map(table => toTableStatement(table));

    const changedStatements = pair.changedTables.map(changed => {
        const tableName = toQuotedName(changed.tableName);
        const reason = `DDL template ${templateName} changed the query for table ${tableName}. `
            + "Apply the change manually.\n"
            + toCommentedSql("before", changed.actualQuery) + "\n"
            + toCommentedSql("after", changed.expectedQuery);
        return MigrationStatements.unsupported(changed, reason);
    });

    const removedStatements = pair.removedTables.map(table => {
        const tableName = toQuotedName(table.tableName);
        const reason = `DDL template ${templateName} no longer applies to table ${tableName}. `
            + "Revert its effect manually.\n"
            + toCommentedSql("before", table.query);
        return MigrationStatements.unsupported(table, reason);
    });

    const prologueStatements = pair.prologueChanged ? [toPrologueChangedUnsupported(pair)] : [];

    return [...addedStatements, ...changedStatements, ...removedStatements, ...prologueStatements];
};

const toPrologueChangedUnsupported = (pair: TemplateMatchPair): MigrationStatement => {
    const templateName = toQuotedName(pair.expected.name);
    const reason = `DDL template ${templateName} changed its prologue. Apply the change manually.\n`
        + toCommentedSql("before", pair.actual.prologue) + "\n"
        + toCommentedSql("after", pair.expected.prologue);

    return MigrationStatements.unsupported({ schemaName: "", tableName: "" }, reason);
};

const toRemovedTemplateUnsupported = (template: ExpandedTemplateSnapshot): MigrationStatement => {
    const templateName = toQuotedName(template.name);
    const sqlLines = [
        toCommentedSql("before prologue", template.prologue),
        ...template.tables.map(table => toCommentedSql(`before ${table.tableName}`, table.query))
    ];
    const reason = `DDL template ${templateName} was removed. Revert its effect manually.\n${sqlLines.join("\n")}`;

    return MigrationStatements.unsupported({ schemaName: "", tableName: "" }, reason);
};

const toCreatedTableStatements = (
    template: TemplateSnapshot, createdTables: readonly CreatedTable[]
): MigrationStatement[] => {
    if (template.status !== "expanded") {
        return [];
    }

    const targetTables = template.tables.filter(table => createdTables.some(createdTable =>
        (createdTable.schemaName === table.schemaName) && (createdTable.tableName === table.tableName)));
    if (targetTables.length === 0) {
        return [];
    }

    const tableStatements = targetTables.map(table => toTableStatement(table));
    if (template.prologue === "") {
        return tableStatements;
    }

    const templateName = toQuotedName(template.name);
    const reason = `DDL template ${templateName} has a prologue that cannot be compared with the database. `
        + "Apply it manually if it has not been applied yet.\n"
        + toCommentedSql("prologue", template.prologue);
    const prologueStatement = MigrationStatements.unsupported({ schemaName: "", tableName: "" }, reason);

    return [prologueStatement, ...tableStatements];
};

/** Embeds SQL entirely as comments. Every line starts with `-- `, so multi-line SQL never leaves the comment. */
const toCommentedSql = (label: string, sql: string): string => {
    const labelLine = SqlComment.line(`${label}:`);
    const sqlLines = sql.split(/\r\n|\r|\n/).map(line => `-- ${line}`);

    return [labelLine, ...sqlLines].join("\n");
};

// 名前は `-- unsupported:` 行の途中に埋め込まれるため、改行を含んでも行コメントを抜け出さないよう1行に畳む。
const toQuotedName = (name: string): string => {
    return `"${SqlComment.inline(name)}"`;
};

const TemplateDifference: TemplateDifference = { toStatements } as const;

export default TemplateDifference;
