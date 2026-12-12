import * as fs from 'node:fs';

import { CommandOptions } from "~/cli/options";
import SchemaCommand, { SchemaCommandResult } from "~/cli/commands/schema-command";
import ErdDocumentFile from "~/cli/erd-document-file";
import ErdDocument from "~/models/ErdDocument";
import { createDdl } from "~/models/schema/create-ddl";

const usage = `\
erd-cli export-ddl --file <path.erd> [options]

  --file <path.erd>        The design to export.
  --out <path.sql>         Write output to a file. Defaults to stdout.
  --no-table               Do not generate CREATE TABLE statements.
  --no-index               Do not generate CREATE INDEX statements.
  --no-foreign-key         Do not generate foreign key constraints.
  --no-comment             Do not generate table/column comments.
  --no-template            Do not generate the queries of DDL templates.
  --no-schema              Do not generate CREATE SCHEMA statements. Tables keep their schema qualification.
  Options not given here (including the comment style) follow the DDL export settings saved in the .erd.
`;

const optionSpecs = [
    { name: "--file", arity: "single" },
    { name: "--out", arity: "single" },
    { name: "--no-table", arity: "flag" },
    { name: "--no-index", arity: "flag" },
    { name: "--no-foreign-key", arity: "flag" },
    { name: "--no-comment", arity: "flag" },
    { name: "--no-schema", arity: "flag" },
    { name: "--no-template", arity: "flag" }
] as const;

const execute = async (options: CommandOptions): Promise<SchemaCommandResult> => {
    const fileOption = options.findValue("--file");
    if (fileOption == null) {
        console.error("Missing required option: --file <path.erd>");
        return "error";
    }

    const loadResult = ErdDocumentFile.load(fileOption);
    if (loadResult.resultType === "failed") {
        console.error(loadResult.message);
        return "error";
    }

    const erdDocument = loadResult.erdDocument;
    const ddlOption = toDdlOption(erdDocument, options);
    const ddl = createDdl(erdDocument, ddlOption);
    writeDdl(ddl, options.findValue("--out"));

    return "ok";
};

// エディタの Export DDL 画面と同じ出力になるよう、既定値は .erd に保存された出力設定を使う。
// CLI フラグは出力を絞る方向にのみ働き、保存設定で無効な項目を CLI から有効化することはしない。
const toDdlOption = (erdDocument: ErdDocument, options: CommandOptions) => {
    const exportSetting = erdDocument.erdSettingModel.exportDdlSetting;
    const supportsSchema = erdDocument.getDatabase().supportsSchema;

    return {
        withTable: exportSetting.withTable && (options.hasFlag("--no-table") === false),
        withIndex: exportSetting.withIndex && (options.hasFlag("--no-index") === false),
        withForeignKey: exportSetting.withForeignKey && (options.hasFlag("--no-foreign-key") === false),
        withComment: exportSetting.withComment && (options.hasFlag("--no-comment") === false),
        withSchema: exportSetting.withSchema && supportsSchema && (options.hasFlag("--no-schema") === false),
        withTableTemplate: exportSetting.withTableTemplate && (options.hasFlag("--no-template") === false),
        commentStyle: exportSetting.commentStyle,
        commentSeparator: exportSetting.commentSeparator
    };
};

const writeDdl = (ddl: string, outOption: string | null): void => {
    if (outOption == null) {
        console.log(ddl);
        return;
    }

    fs.writeFileSync(outOption, ddl);
    console.log(`Wrote DDL to ${outOption}.`);
};

export const ddlExport: SchemaCommand = { name: "export-ddl", usage, optionSpecs, create: () => execute } as const;
