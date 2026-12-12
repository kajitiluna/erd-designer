import { TableSnapshot } from "~/models/schema/schema-snapshot";

type MigrationStatements = {
    unsupported: (table: StatementTarget, reason: string) => MigrationStatement;
    /** SQL expanded from a DDL template. An accompanying query that does not alter tables, so it is not destructive. */
    tableTemplate: (table: StatementTarget, sql: string) => MigrationStatement;
    /** A statement generated from the design to create a missing table. Not destructive. */
    generated: (kind: GeneratedStatementKind, table: StatementTarget, sql: string) => MigrationStatement;
    /** kind は DestructiveStatementKind に限定し、破壊的 SQL のコメントアウト方針をここで一元適用する。 */
    destructive: (
        kind: DestructiveStatementKind, table: TableSnapshot, sql: string, destructivePolicy: DestructivePolicy
    ) => MigrationStatement;
    isDestructive: (statement: MigrationStatement) => boolean
};

/** Minimal target of a statement. Schema and table names are empty when it concerns a whole template. */
type StatementTarget = Pick<TableSnapshot, "schemaName" | "tableName">;

export type MigrationStatement = {
    kind: MigrationStatementKind;
    schemaName: string;
    tableName: string;
    sql: string;
};

/** 破壊的操作の扱い。コメントアウトと素の SQL を1つの union で切り替える。 */
export type DestructivePolicy = "commentOut" | "emit";

type MigrationStatementKind =
    "addColumn" | "modifyColumn" | "comment" | "createUnique" | "createIndex" | "addForeignKey" | "tableTemplate"
    | "createTable" | DestructiveStatementKind | "unsupported";

/** Kinds of the CREATE TABLE (including schema creation) for missing tables and their accompanying statements. */
type GeneratedStatementKind = "createTable" | "createIndex" | "addForeignKey" | "comment";

/** buildMigrationDdl の destructiveCount 集計対象。破壊的 kind の集合を型でも表現する。 */
type DestructiveStatementKind =
    "dropForeignKey" | "dropIndex" | "dropUnique" | "dropColumn" | "dropTable";

const DESTRUCTIVE_STATEMENT_KINDS = new Set<MigrationStatementKind>(
    ["dropForeignKey", "dropIndex", "dropUnique", "dropColumn", "dropTable"]
);

const unsupported = (table: StatementTarget, reason: string): MigrationStatement => {
    return {
        kind: "unsupported",
        schemaName: table.schemaName,
        tableName: table.tableName,
        sql: `-- unsupported: ${reason}`
    };
};

const tableTemplate = (table: StatementTarget, sql: string): MigrationStatement => {
    return { kind: "tableTemplate", schemaName: table.schemaName, tableName: table.tableName, sql };
};

const generated = (kind: GeneratedStatementKind, table: StatementTarget, sql: string): MigrationStatement => {
    return { kind, schemaName: table.schemaName, tableName: table.tableName, sql };
};

const destructive = (
    kind: DestructiveStatementKind, table: TableSnapshot, sql: string, destructivePolicy: DestructivePolicy
): MigrationStatement => {
    const destructiveSql = (destructivePolicy === "emit")
        ? sql : `-- destructive: pass --allow-destructive to emit this as executable SQL\n-- ${sql}`;

    return { kind, schemaName: table.schemaName, tableName: table.tableName, sql: destructiveSql };
};

const isDestructive = (statement: MigrationStatement): boolean => {
    return DESTRUCTIVE_STATEMENT_KINDS.has(statement.kind);
};

const MigrationStatements: MigrationStatements = {
    unsupported, tableTemplate, generated, destructive, isDestructive
} as const;

export default MigrationStatements;
