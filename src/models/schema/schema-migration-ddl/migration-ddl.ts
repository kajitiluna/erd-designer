import { Database, DatabaseType } from "~/models/database/DatabaseType";
import ErdDocument from "~/models/ErdDocument";
import { SchemaSnapshot } from "~/models/schema/schema-snapshot";
import TableMatcher, { TableMatchPair } from "~/models/schema/table-matcher";
import MigrationStatements, { DestructivePolicy, MigrationStatement } from "~/models/schema/schema-migration-ddl/migration-statement";
import DialectRegistry from "~/models/schema/schema-migration-ddl/dialect-registry";
import TemplateDifference, { TemplateSource } from "~/models/schema/schema-migration-ddl/template-difference";
import TableDifference from "~/models/schema/schema-migration-ddl/table-difference";
import MissingTableDifference from "~/models/schema/schema-migration-ddl/missing-table-difference";
import { DialectFormatter } from "~/models/schema/schema-migration-ddl/dialect";

type MigrationDdlBuilder = {
    /**
     * Builds the migration statements from the differences between expected and actual.
     * It takes the raw SchemaSnapshot rather than SchemaDiff (values formatted for display):
     * SchemaDifference.expected/actual are display summaries such as "INT NOT NULL" and lack the structural
     * information needed to generate SQL, such as DEFAULT clauses and AUTO_INCREMENT.
     *
     * Differences in existing tables become ALTER statements. For a table entirely missing from actual,
     * CREATE TABLE (with CREATE SCHEMA if needed, indexes, foreign keys and comments) is generated from the
     * design's ErdDocument by the same logic as export-ddl. Rebuilding that logic on top of SchemaSnapshot
     * would duplicate it, so the snapshot is only used to identify the target tables.
     */
    build: (args: BuildMigrationDdlArgs) => MigrationDdl
};

export type MigrationDdl = {
    statements: readonly MigrationStatement[];
    unsupportedCount: number;
    destructiveCount: number;
};

const build = (args: BuildMigrationDdlArgs): MigrationDdl => {
    const { databaseType, destructivePolicy, withComment } = args;
    const dialect = DialectRegistry.findDialect(databaseType, destructivePolicy, withComment);

    // CLI 側(migrate-ddl.ts)は DbDriver.supports() で未対応方言を先に弾くため、ここへの到達は構造的な保険。
    // 方言テーブルが網羅レコードである以上、対応漏れはコンパイルで検出される。
    if (dialect == null) {
        return {
            statements: [toUnsupportedDialectStatement(databaseType)],
            unsupportedCount: 1,
            destructiveCount: 0
        };
    }

    return buildMigrationDdl(dialect, args);
};

// データベース全体が未対応方言のため、単一テーブルに紐づかない。MigrationStatements.unsupported とは別枠で組み立てる。
const toUnsupportedDialectStatement = (databaseType: DatabaseType): MigrationStatement => {
    return {
        kind: "unsupported", schemaName: "", tableName: "",
        sql: `-- unsupported: migrate-ddl has no dialect implemented for database type "${databaseType}".`
    };
};

type BuildMigrationDdlArgs = {

    /** 設計側(正)のスナップショット。DB に合わせるべき最終形。 */
    expected: SchemaSnapshot;

    /** The design that expected was built from. CREATE TABLE for missing tables is generated from it. */
    erdDocument: ErdDocument;

    /** 現状(DB または比較元リビジョン)のスナップショット。 */
    actual: SchemaSnapshot;

    databaseType: DatabaseType;
    destructivePolicy: DestructivePolicy;

    /**
     * false のとき、コメントを変更しない。MySQL の MODIFY COLUMN は列定義を全属性再指定する構文のため、
     * コメント句を出さないだけでは既存コメントが消える — actual(DB の現在値)を再掲する必要がある。
     * そのためスナップショット側ではなく、ここで出し分ける。
     */
    withComment: boolean;

    /**
     * When false, no indexes are generated for missing tables.
     * Index differences of existing tables are excluded from the comparison by SchemaCompareScope.
     */
    withIndex: boolean;

    /** When false, no foreign keys are generated for missing tables. */
    withForeignKey: boolean;

    /** DDL template expansions and what they are compared against. Templates are not handled when omitted. */
    templates?: TemplateSource;
};

const buildMigrationDdl = (dialect: DialectFormatter, args: BuildMigrationDdlArgs): MigrationDdl => {
    const {
        expected, actual, erdDocument, withComment, withIndex, withForeignKey, databaseType,
        templates = { sourceType: "revision", expected: [], actual: [] }
    } = args;
    const database = Database.get(databaseType);
    const isCaseSensitiveColumnName = database.caseSensitiveColumnName;

    // migrate-ddl は usage 文言のとおり常にスキーマ修飾するため withSchema は固定で true にする
    // (--no-schema はここでは受理されるだけで効果を持たない)。
    const tableMatch = TableMatcher.match(expected.tables, actual.tables, true);

    const tableResults = tableMatch.pairs.map(pair =>
        TableDifference.toStatements({
            expectedTable: pair.expected, actualTable: pair.actual,
            dialect, withComment, isCaseSensitiveColumnName
        })
    );

    const additive = tableResults.flatMap(result => result.additive);
    const destructive = tableResults.flatMap(result => result.destructive);
    const missingTables = MissingTableDifference.toStatements({
        erdDocument, missingTables: tableMatch.missingExpected, actualSchemaNames: actual.schemaNames,
        withIndex, withForeignKey, withComment
    });
    const unexpectedTableStatements = tableMatch.unexpectedActual.map(table => dialect.formatDropTable(table));
    // 大小文字違いのみで一致した組は pairs に含まれ通常の ALTER 対象になるため missing/unexpected には出てこないが、
    // 気づかれずに素通りしないよう、表記差があった事実そのものを unsupported として明示する
    // (DROP TABLE / CREATE TABLE のような破壊的な取り違えを避けるのが目的で、ここでは何も生成しない)。
    const caseFoldedTableNotices = tableMatch.caseFoldedPairs.map(pair => toCaseFoldedTableNotice(pair));

    const templateStatements = TemplateDifference.toStatements({
        templates, createdTables: tableMatch.missingExpected
    });

    // 既存テーブルの additive には新テーブルを親とする外部キーが含まれるため、CREATE TABLE の後に置く。
    // テンプレートの対象は設計側の全テーブルであり、不足テーブルもここまでに作られている。
    const statements = [
        ...missingTables.creation, ...additive, ...missingTables.dependent, ...templateStatements,
        ...caseFoldedTableNotices, ...destructive, ...unexpectedTableStatements
    ];

    return {
        statements,
        unsupportedCount: statements.filter(statement => (statement.kind === "unsupported")).length,
        destructiveCount: statements.filter(statement => MigrationStatements.isDestructive(statement)).length
    };
};

const toCaseFoldedTableNotice = (pair: TableMatchPair): MigrationStatement => {
    const reason = `Table name differs only in case: design="${pair.expected.tableName}" `
        + `database="${pair.actual.tableName}". Treated as the same table; review the naming difference manually.`;

    return MigrationStatements.unsupported(pair.actual, reason);
};

const MigrationDdlBuilder: MigrationDdlBuilder = { build } as const;

export default MigrationDdlBuilder;
