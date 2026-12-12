import { TableSnapshot } from "~/models/schema/schema-snapshot";

type MigrationStatements = {
    unsupported: (table: StatementTarget, reason: string) => MigrationStatement;
    /** DDL テンプレートが展開した SQL。テーブルを変更しない付随クエリであり、破壊的ではない。 */
    tableTemplate: (table: StatementTarget, sql: string) => MigrationStatement;
    /** 設計から生成した、不足テーブルを作るための文。破壊的ではない。 */
    generated: (kind: GeneratedStatementKind, table: StatementTarget, sql: string) => MigrationStatement;
    /** kind は DestructiveStatementKind に限定し、破壊的 SQL のコメントアウト方針をここで一元適用する。 */
    destructive: (
        kind: DestructiveStatementKind, table: TableSnapshot, sql: string, destructivePolicy: DestructivePolicy
    ) => MigrationStatement;
    isDestructive: (statement: MigrationStatement) => boolean
};

/** 文の対象を示す最小限の情報。テンプレート全体に関わる文はスキーマ名・テーブル名が空になる。 */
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

/** 不足テーブルの CREATE TABLE(スキーマ作成を含む)と、それに付随する文の kind。 */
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
