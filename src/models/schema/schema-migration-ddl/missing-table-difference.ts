import { DdlTableCreator } from "~/models/schema/create-ddl";
import ErdDocument from "~/models/ErdDocument";
import { TableSnapshot } from "~/models/schema/schema-snapshot";
import MigrationStatements, { MigrationStatement } from "~/models/schema/schema-migration-ddl/migration-statement";

type MissingTableDifference = {
    /**
     * Converts design tables that are missing from actual into statements creating them,
     * generated from the design's ErdDocument by the same logic as export-ddl.
     * Rebuilding CREATE TABLE from SchemaSnapshot would duplicate the table generation logic,
     * so the snapshot is only used to identify the target tables.
     */
    toStatements: (args: ToStatementsArgs) => MissingTableStatements
};

type ToStatementsArgs = {
    erdDocument: ErdDocument;
    missingTables: readonly TableSnapshot[];
    /** Schema names present in actual. CREATE SCHEMA is emitted for missing tables in a schema not listed here. */
    actualSchemaNames: readonly string[];
    withIndex: boolean;
    withForeignKey: boolean;
    withComment: boolean;
};

type MissingTableStatements = {
    /** CREATE SCHEMA and CREATE TABLE. They must run before any other statement. */
    creation: MigrationStatement[];
    /** Indexes, foreign keys and comments of missing tables. They run after every CREATE TABLE. */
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
    // 既定スキーマは比較元の一覧に現れなくても存在するものとして扱う(export-ddl も CREATE SCHEMA を出さない)。
    const existingSchemaNames = new Set([...actualSchemaNames, erdDocument.getDatabase().defaultSchemaName]);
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
