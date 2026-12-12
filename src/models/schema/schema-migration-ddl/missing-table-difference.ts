import { DdlTableCreator } from "~/models/schema/create-ddl";
import ErdDocument from "~/models/ErdDocument";
import { TableSnapshot } from "~/models/schema/schema-snapshot";
import MigrationStatements, { MigrationStatement } from "~/models/schema/schema-migration-ddl/migration-statement";

type MissingTableDifference = {
    /**
     * 比較元に存在しない設計側のテーブルを、設計の ErdDocument から export-ddl と同じロジックで作成する文に変換する。
     * SchemaSnapshot から CREATE TABLE を組み立て直すとテーブル生成ロジックが二重化するため、
     * スナップショットは対象テーブルの特定にだけ使う。
     */
    toStatements: (args: ToStatementsArgs) => MissingTableStatements
};

type ToStatementsArgs = {
    erdDocument: ErdDocument;
    missingTables: readonly TableSnapshot[];
    /** 比較元に存在するスキーマ名。これに無いスキーマに属する不足テーブルがあれば CREATE SCHEMA を出す。 */
    actualSchemaNames: readonly string[];
    withIndex: boolean;
    withForeignKey: boolean;
    withComment: boolean;
};

type MissingTableStatements = {
    /** CREATE SCHEMA と CREATE TABLE。他のどの文よりも先に実行する必要がある。 */
    creation: MigrationStatement[];
    /** 不足テーブルの INDEX / 外部キー / コメント。すべての CREATE TABLE の後に実行する。 */
    dependent: MigrationStatement[];
};

const toStatements = (args: ToStatementsArgs): MissingTableStatements => {
    const { erdDocument, missingTables, actualSchemaNames, withIndex, withForeignKey, withComment } = args;

    const tableStatements = DdlTableCreator.create(erdDocument, missingTables, { withIndex, withForeignKey, withComment });
    const schemaStatements = toSchemaStatements(erdDocument, missingTables, actualSchemaNames);

    // 設計に対応するテーブルが無い場合は黙って捨てず、気づけるように unsupported として残す。
    const notFoundStatements = missingTables
        .filter(table => (findStatements(tableStatements, table) == null))
        .map(table => MigrationStatements.unsupported(table, `Table "${table.tableName}" was not found in the design.`));

    const createTables = tableStatements.map(statements => {
        return MigrationStatements.generated("createTable", statements, statements.createTable);
    });
    const indexes = tableStatements.flatMap(statements => {
        return statements.indexes.map(sql => MigrationStatements.generated("createIndex", statements, sql));
    });
    const foreignKeys = tableStatements.flatMap(statements => {
        return statements.foreignKeys.map(sql => MigrationStatements.generated("addForeignKey", statements, sql));
    });
    const comments = tableStatements.flatMap(statements => {
        return statements.comments.map(sql => MigrationStatements.generated("comment", statements, sql));
    });

    return {
        creation: [...schemaStatements, ...createTables, ...notFoundStatements],
        dependent: [...indexes, ...foreignKeys, ...comments]
    };
};

const findStatements = (
    tableStatements: readonly { schemaName: string, tableName: string }[], table: TableSnapshot
): { schemaName: string, tableName: string } | undefined => {
    return tableStatements.find(statements => {
        return (statements.schemaName === table.schemaName) && (statements.tableName === table.tableName);
    });
};

const toSchemaStatements = (
    erdDocument: ErdDocument, missingTables: readonly TableSnapshot[], actualSchemaNames: readonly string[]
): MigrationStatement[] => {
    const existingSchemaNames = new Set(actualSchemaNames);
    const missingSchemaNames = missingTables
        .map(table => table.schemaName)
        .filter(schemaName => (schemaName !== ""))
        .filter(schemaName => (existingSchemaNames.has(schemaName) === false));
    const uniqueSchemaNames = Array.from(new Set(missingSchemaNames));

    const sqls = DdlTableCreator.createSchemas(erdDocument, uniqueSchemaNames);
    return sqls.map((sql, index) => {
        return MigrationStatements.generated("createTable", { schemaName: uniqueSchemaNames[index], tableName: "" }, sql);
    });
};

const MissingTableDifference: MissingTableDifference = { toStatements } as const;

export default MissingTableDifference;
