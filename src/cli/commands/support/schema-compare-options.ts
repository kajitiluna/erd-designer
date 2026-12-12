import process from 'node:process';

import { CommandOptions, OptionSpec } from "~/cli/options";
import { SnapshotTarget } from "~/cli/introspect/db-driver";
import { Database, DatabaseType } from "~/models/database/DatabaseType";
import { DdlCommentStyle } from "~/models/ExportDdlSettingModel";
import { SchemaDiffDirection, SchemaDiffFormat } from "~/models/schema/schema-difference";
import { SchemaCompareScope } from "~/models/schema/schema-snapshot";

/** db-diff / erd-diff / migrate-ddl が共有する、比較系オプション(--ignore-table 系を除く)の解釈。 */
type SchemaCompareOptions = {
    OPTION_SPECS: readonly OptionSpec[],

    /**
     * DB 接続先を決める。コマンドライン引数は ps の出力・シェル履歴・CI ログに残るため、環境変数を優先する。
     */
    findConnectionUrl: (options: CommandOptions) => string | null,
    /**
     * CLI フラグから比較範囲を決める。
     * db-diff では実DBが論理名を持たないため、呼び出し側が direction="designToDatabase" を渡すことで
     * withLogicalName を強制的に false にする(withXxx の中で唯一 CLI フラグを持たない)。
     * commentStyle も CLI フラグを持たない — 呼び出し側が読み込み済み ErdDocument の
     * ExportDdlSetting.commentStyle(design-snapshot.ts の toCommentOption と同じ経路)を渡す。
     */
    toCompareScope: (
        options: CommandOptions, direction: SchemaDiffDirection, commentStyle: DdlCommentStyle
    ) => SchemaCompareScope,

    /**
     * イントロスペクション対象を決める。
     * `--schema` を解釈できるかは Database.supportsSchema (DBMS がスキーマ概念を持つか) で判定する。
     */
    toSnapshotTarget: (
        options: CommandOptions, databaseType: DatabaseType, designSchemaNames: readonly string[]
    ) => SnapshotTarget,

    toDiffFormat: (options: CommandOptions) => DiffFormatResult
};

type DiffFormatResult =
    { resultType: "parsed", format: SchemaDiffFormat }
    | { resultType: "invalid", message: string };

// erd-diff / db-diff / migrate-ddl に共通するオプション
const OPTION_SPECS: readonly OptionSpec[] = [
    { name: "--ignore-table", arity: "repeatable" },
    { name: "--no-index", arity: "flag" },
    { name: "--no-foreign-key", arity: "flag" },
    { name: "--no-comment", arity: "flag" },
    { name: "--no-schema", arity: "flag" },
    { name: "--no-template", arity: "flag" },
    { name: "--format", arity: "single" }
] as const;

const findConnectionUrl = (options: CommandOptions): string | null => {
    const fromEnv = process.env.ERD_DB_URL;
    if ((fromEnv != null) && (fromEnv !== "")) {
        return fromEnv;
    }

    return options.findValue("--dsn");
};

const toCompareScope = (
    options: CommandOptions, direction: SchemaDiffDirection, commentStyle: DdlCommentStyle
): SchemaCompareScope => {
    return {
        withIndex: options.hasFlag("--no-index") === false,
        withForeignKey: options.hasFlag("--no-foreign-key") === false,
        withComment: options.hasFlag("--no-comment") === false,
        withSchema: options.hasFlag("--no-schema") === false,
        withLogicalName: (direction === "designToRevision"),
        // 実DBにはテンプレート展開結果を取り出す手段がないため、db-diff では常に比較しない。
        withTableTemplate: (direction === "designToRevision") && (options.hasFlag("--no-template") === false),
        commentStyle
    };
};

const toSnapshotTarget = (
    options: CommandOptions, databaseType: DatabaseType, designSchemaNames: readonly string[]
): SnapshotTarget => {
    const schemaOption = options.findValue("--schema") ?? "";
    const database = Database.get(databaseType);
    const supportsSchemaOption = database.supportsSchema;

    if ((supportsSchemaOption === false) && (schemaOption !== "")) {
        console.warn(`warn: --schema is ignored for ${databaseType}.`
            + " The target database is the one selected by the connection URL.");
    }

    return {
        schemaOption: supportsSchemaOption ? schemaOption : "",
        designSchemaNames
    };
};

const toDiffFormat = (options: CommandOptions): DiffFormatResult => {
    const value = options.findValue("--format") ?? "text";
    if ((value !== "text") && (value !== "json") && (value !== "markdown")) {
        const message = `Invalid --format value: ${value}. Expected one of: text, json, markdown.`;
        return { resultType: "invalid", message };
    }

    return { resultType: "parsed", format: value };
};

const SchemaCompareOptions: SchemaCompareOptions = {
    OPTION_SPECS, findConnectionUrl, toCompareScope, toSnapshotTarget, toDiffFormat
} as const;

export default SchemaCompareOptions;
