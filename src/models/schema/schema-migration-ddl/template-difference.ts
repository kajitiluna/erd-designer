import { TemplateSnapshot, TemplateTableSnapshot } from "~/models/schema/schema-snapshot";
import TemplateMatcher, { TemplateMatchPair } from "~/models/schema/template-matcher";
import MigrationStatements, { MigrationStatement } from "~/models/schema/schema-migration-ddl/migration-statement";

type TemplateDifference = {
    /**
     * expected と actual の DDL テンプレートの差から文を組み立てる。
     * テンプレートの追加と既存テンプレートへのテーブル追加だけが実行可能な SQL になり、
     * それ以外(変更・削除・プロローグ変更)は適用方法を決められないため unsupported として変更前後の SQL を併記する。
     * 対象テーブルはすべて設計側に存在し、不足していればマイグレーションで作られるため、actual の有無は問わない。
     */
    toStatements: (args: ToStatementsArgs) => MigrationStatement[]
};

type ToStatementsArgs = {
    expectedTemplates: readonly TemplateSnapshot[];
    actualTemplates: readonly TemplateSnapshot[];
};

const toStatements = (args: ToStatementsArgs): MigrationStatement[] => {
    const { expectedTemplates, actualTemplates } = args;
    // migrate-ddl は常にスキーマ修飾するため、テーブルの突き合わせも常にスキーマ込みで行う。
    const match = TemplateMatcher.match([...expectedTemplates], [...actualTemplates], true);

    const addedTemplateStatements = match.missingExpected.flatMap(template => toAddedTemplateStatements(template));
    const pairStatements = match.pairs.flatMap(pair => toPairStatements(pair));
    const removedTemplateStatements = match.unexpectedActual.map(template => toRemovedTemplateUnsupported(template));

    return [...addedTemplateStatements, ...pairStatements, ...removedTemplateStatements];
};

const toAddedTemplateStatements = (template: TemplateSnapshot): MigrationStatement[] => {
    const tableStatements = template.tables.map(table => toTableStatement(table));
    const prologue = (template.prologue.trim() !== "")
        ? [MigrationStatements.tableTemplate({ schemaName: "", tableName: "" }, toTerminatedSql(template.prologue))]
        : [];

    return [...prologue, ...tableStatements];
};

const toTableStatement = (table: TemplateTableSnapshot): MigrationStatement => {
    return MigrationStatements.tableTemplate(table, toTerminatedSql(table.query));
};

const toPairStatements = (pair: TemplateMatchPair): MigrationStatement[] => {
    const templateName = pair.expected.name;
    const addedStatements = pair.addedTables.map(table => toTableStatement(table));

    const changedStatements = pair.changedTables.map(changed => {
        const reason = `DDL template "${templateName}" changed the query for table "${changed.tableName}". `
            + "Apply the change manually.\n"
            + toCommentedSql("before", changed.actualQuery) + "\n"
            + toCommentedSql("after", changed.expectedQuery);
        return MigrationStatements.unsupported(changed, reason);
    });

    const removedStatements = pair.removedTables.map(table => {
        const reason = `DDL template "${templateName}" no longer applies to table "${table.tableName}". `
            + "Revert its effect manually.\n"
            + toCommentedSql("before", table.query);
        return MigrationStatements.unsupported(table, reason);
    });

    const prologueStatements = pair.prologueChanged ? [toPrologueChangedUnsupported(pair)] : [];

    return [...addedStatements, ...changedStatements, ...removedStatements, ...prologueStatements];
};

const toPrologueChangedUnsupported = (pair: TemplateMatchPair): MigrationStatement => {
    const reason = `DDL template "${pair.expected.name}" changed its prologue. Apply the change manually.\n`
        + toCommentedSql("before", pair.actual.prologue) + "\n"
        + toCommentedSql("after", pair.expected.prologue);

    return MigrationStatements.unsupported({ schemaName: "", tableName: "" }, reason);
};

const toRemovedTemplateUnsupported = (template: TemplateSnapshot): MigrationStatement => {
    const sqlLines = [
        toCommentedSql("before prologue", template.prologue),
        ...template.tables.map(table => toCommentedSql(`before ${table.tableName}`, table.query))
    ];
    const reason = `DDL template "${template.name}" was removed. Revert its effect manually.\n${sqlLines.join("\n")}`;

    return MigrationStatements.unsupported({ schemaName: "", tableName: "" }, reason);
};

/** SQL を全行コメントとして埋め込む。複数行でも各行が `-- ` で始まり、コメントの外へ出ない。 */
const toCommentedSql = (label: string, sql: string): string => {
    const lines = sql.split("\n").map(line => `-- ${line}`);
    return [`-- ${label}:`, ...lines].join("\n");
};

const toTerminatedSql = (sql: string): string => {
    const trimmed = sql.trim();
    return trimmed.endsWith(";") ? trimmed : `${trimmed};`;
};

const TemplateDifference: TemplateDifference = { toStatements } as const;

export default TemplateDifference;
