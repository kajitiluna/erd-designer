import * as fs from 'node:fs';

import ConnectionTimeoutOptions, { ConnectionTimeouts } from "~/cli/commands/support/connection-timeout-options";
import { TableFilter } from "~/cli/commands/support/table-filter";
import SchemaCompareOptions from "~/cli/commands/support/schema-compare-options";
import DbDriver, { DatabaseSnapshotFetcher } from "~/cli/introspect/db-driver";
import { CommandOptions } from "~/cli/options";
import SchemaCommand, { SchemaCommandResult } from "~/cli/commands/schema-command";
import ErdDocumentFile from "~/cli/erd-document-file";
import { DatabaseType } from "~/models/database/DatabaseType";
import ErdDocument from "~/models/ErdDocument";
import {
    DestructivePolicy, MigrationDdl, MigrationDdlBuilder, TemplateSource
} from "~/models/schema/schema-migration-ddl";
import DesignSnapshot from "~/models/schema/design-snapshot";
import { SchemaCompareScope, SchemaSnapshot, SchemaWarning, TemplateSnapshot } from "~/models/schema/schema-snapshot";

const usage = `\
erd-cli migrate-ddl --file <path.erd> [options]

  Tables missing from the target are emitted as CREATE TABLE, with their indexes, foreign keys
  and comments (and CREATE SCHEMA when needed).

  --dsn <url>              Target database. ERD_DB_URL takes precedence over --dsn, but --from
                           takes precedence over both (no connection is attempted when --from is given).
                           Mutually exclusive with --from.
  --from <path.erd>        Compare against another .erd revision instead of a live database.
  --schema <name>          Target schema (PostgreSQL only; database connections only).
                           Design tables in other schemas are left out.
  --out <path.sql>         Write output to a file. Defaults to stdout.
  --allow-destructive      Emit destructive operations (DROP ...) without commenting them out.
  --ignore-table <regex>   Exclude tables by name pattern. Repeatable.
  --no-index               Do not generate CREATE/DROP INDEX or UNIQUE statements.
  --no-foreign-key         Do not generate ADD/DROP FOREIGN KEY statements.
  --no-comment             Do not change column/table comments (existing comments are preserved as-is).
  --no-schema              Accepted for consistency with db-diff/erd-diff; has no effect here.
                           Tables are always schema-qualified, with the default schema when none is assigned.
  --no-template            Do not generate statements for DDL templates. DDL templates are never
                           compared with a database: with a database connection, only the queries for
                           tables created by the script are emitted (prologues are commented out).
  --connect-timeout <seconds>   Connection timeout (database connections only). Defaults to 10 seconds.
  --query-timeout <seconds>     Query timeout (database connections only). Defaults to 30 seconds.
`;

const optionSpecs = [
    { name: "--file", arity: "single" },
    { name: "--dsn", arity: "single" },
    { name: "--from", arity: "single" },
    { name: "--schema", arity: "single" },
    { name: "--out", arity: "single" },
    { name: "--allow-destructive", arity: "flag" },
    ...SchemaCompareOptions.OPTION_SPECS.filter(spec => (spec.name !== "--format")),
    ...ConnectionTimeoutOptions.OPTION_SPECS
] as const;

const initializeExecute = (fetchSnapshot: DatabaseSnapshotFetcher) => {
    return async (options: CommandOptions): Promise<SchemaCommandResult> => {
        const inputResult = toInput(options);
        if (inputResult.resultType === "error") {
            return "error";
        }

        const input = inputResult.input;
        input.templateWarnings.forEach(warning => { console.warn(`warn: ${warning.message}`); });

        const actualResult = (input.fromOption != null)
            ? loadFromRevisionSnapshot(input.fromOption, input.scope, input.filter)
            : await loadDatabaseSnapshot(input.databaseType, input.connectionUrl as string,
                options, input.scope, input.filter, input.expectedSnapshot, input.timeouts, fetchSnapshot);

        if (actualResult.resultType === "failed") {
            console.error(actualResult.message);
            return "error";
        }

        actualResult.templateWarnings.forEach(warning => { console.warn(`warn: ${warning.message}`); });

        // DB には DDL テンプレートの展開結果を読み出す手段が無いため、DB 接続では比較せず、その事実を伝える。
        // クエリが1件も展開されないテンプレートは、比較できなかったものが無いため数えない。
        const expandedTemplates = input.expectedTemplates
            .filter(template => (template.status === "expanded") && (template.tables.length > 0));
        const uncomparedTemplateCount = (input.fromOption != null) ? 0 : expandedTemplates.length;
        if (uncomparedTemplateCount > 0) {
            console.warn("warn: DDL templates are not compared with the database; only the queries for tables "
                + `created by this script are emitted (${uncomparedTemplateCount} template(s)).`);
        }

        const destructivePolicy: DestructivePolicy = options.hasFlag("--allow-destructive") ? "emit" : "commentOut";
        const templates: TemplateSource = (input.fromOption != null)
            ? { sourceType: "revision", expected: input.expectedTemplates, actual: actualResult.templates }
            : { sourceType: "database", expected: input.expectedTemplates };
        const migration = MigrationDdlBuilder.build({
            expected: input.expectedSnapshot, erdDocument: input.erdDocument, actual: actualResult.snapshot,
            databaseType: input.databaseType, destructivePolicy, withComment: input.scope.withComment,
            withIndex: input.scope.withIndex, withForeignKey: input.scope.withForeignKey, templates
        });

        const script = formatMigrationScript(migration, {
            fileLabel: input.fileOption, targetLabel: actualResult.targetLabel, databaseType: input.databaseType,
            templatesUncompared: (uncomparedTemplateCount > 0)
        });
        writeMigrationScript(script, migration, options.findValue("--out"));

        return "ok";
    };
};

type MigrateDdlInputResult = { resultType: "ready", input: MigrateDdlInput } | { resultType: "error" };

type MigrateDdlInput = {
    fileOption: string;
    erdDocument: ErdDocument;
    fromOption: string | null;
    connectionUrl: string | null;
    filter: TableFilter;
    databaseType: DatabaseType;
    scope: SchemaCompareScope;
    expectedSnapshot: SchemaSnapshot;
    /**
     * Design-side templates after filtering. Compared only with --from; with a database connection they
     * supply the queries for the tables the script creates.
     */
    expectedTemplates: TemplateSnapshot[];
    templateWarnings: SchemaWarning[];
    timeouts: ConnectionTimeouts;
};

// --file 必須 / --from・接続先の相互排他 / filter / ドキュメント読み込みのガード連を1箇所に畳む。
const toInput = (options: CommandOptions): MigrateDdlInputResult => {
    const fileOption = options.findValue("--file");
    if (fileOption == null) {
        console.error("Missing required option: --file <path.erd>");
        return { resultType: "error" };
    }

    const fromOption = options.findValue("--from");
    const dsnOption = options.findValue("--dsn");

    // 相互排他は --dsn の明示指定に対してのみ判定する。
    // ERD_DB_URL は CI 等でシェル全体に export されがちな環境変数であり、
    // --from を指定したコマンドまでブロックしてしまうと、その環境で migrate-ddl --from を実行する手段が無くなる。
    if ((fromOption != null) && (dsnOption != null)) {
        console.error("Pass either --from or a database connection (ERD_DB_URL/--dsn), not both.");
        return { resultType: "error" };
    }

    // --from はコマンドとして完結する情報を持つため、接続先(ERD_DB_URL のフォールバックを含む)をそもそも探しに行かない。
    const connectionUrl = (fromOption != null) ? null : SchemaCompareOptions.findConnectionUrl(options);
    if ((fromOption == null) && (connectionUrl == null)) {
        console.error("Missing target: pass --from <path.erd>, or set ERD_DB_URL / --dsn <url>.");
        return { resultType: "error" };
    }

    const filterResult = TableFilter.create(options.listValues("--ignore-table"));
    if (filterResult.resultType === "invalid") {
        console.error(filterResult.message);
        return { resultType: "error" };
    }

    const timeoutsResult = ConnectionTimeoutOptions.toConnectionTimeouts(options);
    if (timeoutsResult.resultType === "invalid") {
        console.error(timeoutsResult.message);
        return { resultType: "error" };
    }

    const loadResult = ErdDocumentFile.load(fileOption);
    if (loadResult.resultType === "failed") {
        console.error(loadResult.message);
        return { resultType: "error" };
    }

    const erdDocument = loadResult.erdDocument;
    const databaseType = erdDocument.getDatabase().databaseType;

    if (DbDriver.supports(databaseType) === false) {
        console.error(`Error: Unsupported database type for migrate-ddl: ${databaseType}`);
        return { resultType: "error" };
    }

    // migrate-ddl は常にスキーマ修飾するため、--no-schema でも withSchema は true にする。
    // スキーマ一覧が空だと、既存のスキーマにも CREATE SCHEMA が出る。
    const compareScope: SchemaCompareScope = {
        ...SchemaCompareOptions.toCompareScope(
            options, "designToDatabase", erdDocument.erdSettingModel.exportDdlSetting.commentStyle
        ),
        withSchema: true
    };
    // toCompareScope は designToDatabase のとき常にテンプレート比較を無効にするが、
    // --from は設計同士の比較でテンプレートの展開結果を読み出せるため、--no-template が無ければ有効にする。
    // DB 接続側の scope は無効のままにし、DB 取得に影響させない。
    const templateScope: SchemaCompareScope = {
        ...compareScope, withTableTemplate: (options.hasFlag("--no-template") === false)
    };
    const scope = (fromOption != null) ? templateScope : compareScope;
    const schemaSnapshot = DesignSnapshot.toSchemaSnapshot(erdDocument, scope);
    // テンプレートのクエリも、このコマンドが出力する CREATE TABLE と同じく既定スキーマで修飾する。
    const templateResult = DesignSnapshot.toTemplateSnapshots(erdDocument, templateScope, "residentSchema");
    const filteredDesign: DesignSide = {
        snapshot: filterResult.filter.filterTables(schemaSnapshot),
        templates: filterResult.filter.filterTemplates(templateResult.templates)
    };
    // --schema は DB 接続でのみ意味を持つ。DB 側は指定スキーマしか取得しないため、設計側も同じ範囲にする。
    const supportsSchemaOption = (fromOption == null) && erdDocument.getDatabase().supportsSchema;
    const targetSchemaName = supportsSchemaOption ? (options.findValue("--schema") ?? "") : "";
    const design = restrictToSchema(filteredDesign, targetSchemaName);

    return {
        resultType: "ready",
        input: {
            fileOption, erdDocument, fromOption, connectionUrl,
            filter: filterResult.filter, databaseType, scope, expectedSnapshot: design.snapshot,
            expectedTemplates: design.templates, templateWarnings: templateResult.warnings, timeouts: timeoutsResult.timeouts
        }
    };
};

type DesignSide = { snapshot: SchemaSnapshot, templates: TemplateSnapshot[] };

// schemaName が空のときは絞り込まない。
const restrictToSchema = (design: DesignSide, schemaName: string): DesignSide => {
    if (schemaName === "") {
        return design;
    }

    const tables = design.snapshot.tables.filter(table => (table.schemaName === schemaName));
    const schemaNames = design.snapshot.schemaNames.filter(name => (name === schemaName));
    const templates = design.templates.map(template => {
        if (template.status === "invalidPattern") {
            return template;
        }

        const templateTables = template.tables.filter(table => (table.schemaName === schemaName));

        return { ...template, tables: templateTables };
    });

    return { snapshot: { ...design.snapshot, schemaNames, tables }, templates };
};

type ActualSnapshotResult =
    {
        resultType: "loaded", snapshot: SchemaSnapshot, targetLabel: string,
        templates: TemplateSnapshot[], templateWarnings: SchemaWarning[]
    }
    | { resultType: "failed", message: string };

const loadFromRevisionSnapshot = (
    fromPath: string, scope: SchemaCompareScope, filter: TableFilter
): ActualSnapshotResult => {
    const loadResult = ErdDocumentFile.load(fromPath);
    if (loadResult.resultType === "failed") {
        return { resultType: "failed", message: loadResult.message };
    }

    const schemaSnapshot = DesignSnapshot.toSchemaSnapshot(loadResult.erdDocument, scope);
    const snapshot = filter.filterTables(schemaSnapshot);
    const templateResult = DesignSnapshot.toTemplateSnapshots(loadResult.erdDocument, scope, "residentSchema");

    return {
        resultType: "loaded",
        snapshot: snapshot,
        targetLabel: fromPath,
        templates: filter.filterTemplates(templateResult.templates),
        templateWarnings: templateResult.warnings
    };
};

const loadDatabaseSnapshot = async (
    databaseType: DatabaseType, connectionUrl: string, options: CommandOptions,
    scope: SchemaCompareScope, filter: TableFilter, expectedSnapshot: SchemaSnapshot,
    timeouts: ConnectionTimeouts, fetchSnapshot: DatabaseSnapshotFetcher
): Promise<ActualSnapshotResult> => {
    if (DbDriver.supports(databaseType) === false) {
        const message = `Error: Unsupported database type for migrate-ddl: ${databaseType}`;
        return { resultType: "failed", message };
    }

    const target = SchemaCompareOptions.toSnapshotTarget(
        options, databaseType, DesignSnapshot.toDeclaredTableSchemaNames(expectedSnapshot)
    );
    const fetchResult = await fetchSnapshot(databaseType, connectionUrl, target, scope, timeouts);
    if (fetchResult.resultType === "failed") {
        return { resultType: "failed", message: `Error: ${fetchResult.message}` };
    }

    return {
        resultType: "loaded",
        snapshot: filter.filterTables(fetchResult.snapshot),
        targetLabel: DbDriver.maskConnectionUrl(connectionUrl),
        templates: [],
        templateWarnings: []
    };
};

type MigrationScriptContext = {
    fileLabel: string, targetLabel: string, databaseType: DatabaseType, templatesUncompared: boolean
};

const formatMigrationScript = (migration: MigrationDdl, context: MigrationScriptContext): string => {
    const templateNote = "-- note   : DDL templates were not compared with the database. "
        + "Only the queries for tables created by this script are emitted.";
    const notes = context.templatesUncompared ? [templateNote] : [];
    const header = [
        "-- Generated by erd-designer (erd-cli migrate-ddl)",
        `-- design : ${context.fileLabel} (${context.databaseType})`,
        `-- target : ${context.targetLabel}`,
        `-- diff   : ${migration.statements.length} statement(s)`,
        ...notes,
        "--",
        "-- This script is not applied automatically. Review it before executing."
    ].join("\n");

    const body = migration.statements.map(statement => statement.sql).join("\n\n");

    return (body !== "") ? `${header}\n\n${body}\n` : `${header}\n\n-- No differences found.\n`;
};

const writeMigrationScript = (script: string, migration: MigrationDdl, outOption: string | null): void => {
    if (outOption == null) {
        console.log(script);
        return;
    }

    fs.writeFileSync(outOption, script);

    console.log(`Wrote ${migration.statements.length} statement(s) `
        + `to ${outOption} (${migration.destructiveCount} destructive).`);

    if (migration.unsupportedCount > 0) {
        console.log(`${migration.unsupportedCount} unsupported difference(s) remain. `
            + "Check 'unsupported' entries in the file.");
    }
};

export const ddlMigration: SchemaCommand = {
    name: "migrate-ddl", usage, optionSpecs, create: initializeExecute
} as const;
