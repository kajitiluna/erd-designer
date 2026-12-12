import process from 'node:process';

import { ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolResult, McpError } from "@modelcontextprotocol/sdk/types.js";
import z, { ZodRawShape } from "zod";

import { DocumentResource } from "~/agent-tools/DocumentResource";
import { FileDocumentResource } from "~/agent-tools/FileDocumentResource";
import { initToolRegistrations } from "~/agent-tools/tools";
import { CREATE_DOCUMENT_TOOL_NAME } from "~/agent-tools/tools/documents";
import { McpServerRegisterToolArgs, toOsFilePath } from "~/agent-tools/tools/support";
import { OptionSpec, parseOptions } from "~/cli/options";
import CommandRunner from "~/cli/command-runner";
import ErdDocumentFile from "~/cli/erd-document-file";

const RUN_OPTION_SPECS: readonly OptionSpec[] = [
    { name: "--file", arity: "single" },
    { name: "--args", arity: "single" }
];

const VALIDATE_OPTION_SPECS: readonly OptionSpec[] = [
    { name: "--file", arity: "single" }
];

const USAGE = `\
ERD Designer CLI : Edit and verify ERD Designer (.erd) files from the command line.

USAGE:
  node erd-agent.cjs list-tools
      List all available tools with a one-line summary.

  node erd-agent.cjs describe <tool-name>
      Show the full description and the JSON schema of the tool arguments.

  node erd-agent.cjs run <tool-name> --file <path.erd> [--args '<json>']
      Run a tool against the given .erd file. Mutating tools save the file in place.
      'documentId' and 'filePath' in the arguments are injected automatically from --file.
      --file accepts both an absolute OS path and a file:// URI.

      To create a new .erd file, point --file at a path that does not exist yet:
        node erd-agent.cjs run create-document --file <new.erd> --args '{"databaseType":"postgres"}'

  node erd-agent.cjs validate --file <path.erd>
      Check that the file can be parsed as an ERD document.

  node erd-agent.cjs export-ddl --file <path.erd> [options]
      Write the CREATE statements of the whole design, following the DDL export settings saved in the .erd.
      --out <path.sql>, --no-table / --no-index / --no-foreign-key / --no-comment / --no-schema / --no-template.

  node erd-agent.cjs erd-diff --file <path.erd> --from <path.erd> [options]
      Compare two .erd revisions and report the schema-level differences.
      --ignore-table <regex> / --no-index / --no-foreign-key / --no-comment / --no-schema
      --format text|json|markdown

  node erd-agent.cjs db-diff --file <path.erd> [options]
      Check that the .erd design matches a live database. Requires 'pg' or 'mysql2' to be
      installed in the current directory (not bundled). --dsn <url> or ERD_DB_URL (preferred).
      Same --ignore-table / --no-* / --format options as erd-diff, plus --schema <name> (PostgreSQL only).

  node erd-agent.cjs migrate-ddl --file <path.erd> [options]
      Generate ALTER statements that bring a database (or another .erd revision) in line with
      the design. Not applied automatically. --from <path.erd> or a database connection
      (--dsn/ERD_DB_URL), --out <path.sql>, --allow-destructive, --ignore-table <regex>.
`;

const main = async (): Promise<number> => {
    const argv = process.argv.slice(2);
    const command = argv[0];

    if ((command == null) || (command === "help") || (command === "--help")) {
        console.log(USAGE);
        return 0;
    }

    if (command === "list-tools") {
        return runListTools();
    }
    if (command === "describe") {
        return runDescribe(argv[1]);
    }
    if (command === "run") {
        return await runTool(argv[1], argv.slice(2));
    }
    if (command === "validate") {
        return runValidate(argv.slice(1));
    }

    const schemaCommand = CommandRunner.find(command);
    if (schemaCommand == null) {
        console.error(`Unknown command: ${command}\n`);
        console.error(USAGE);
        return 2;
    }

    const result = await CommandRunner.execute(schemaCommand, argv.slice(1));
    return CommandRunner.toExitCode(result);
};

const doInitializeTools = (documentResource: DocumentResource): McpServerRegisterToolArgs[] => {
    const registrations = initToolRegistrations(documentResource);

    return registrations.flatMap(config => config.tools);
};

const doFindTool = (
    tools: McpServerRegisterToolArgs[], toolName: string | undefined
): McpServerRegisterToolArgs | null => {
    if (toolName == null) {
        return null;
    }

    return tools.find(tool => tool[0] === toolName) ?? null;
};

const runListTools = (): number => {
    const documentResource = new FileDocumentResource();
    const tools = doInitializeTools(documentResource);

    const lines = tools.map(tool => toSummaryLine(tool));
    console.log(lines.join("\n"));

    return 0;
};

const toSummaryLine = (tool: McpServerRegisterToolArgs): string => {
    const [name, config] = tool;
    const readOnly = (config.annotations?.readOnlyHint === true) ? " [read-only]" : "";
    const summary = (config.description ?? "").split("\n")[0];

    return `${name}${readOnly} : ${summary}`;
};

const runDescribe = (toolName: string | undefined): number => {
    const documentResource = new FileDocumentResource();
    const tools = doInitializeTools(documentResource);

    const tool = doFindTool(tools, toolName);
    if (tool == null) {
        console.error(`Tool not found: ${toolName ?? "(missing tool name)"}. `
            + "Use 'list-tools' to see available tools.");

        return 1;
    }

    const [name, config] = tool;
    const inputSchema = z.object(config.inputSchema ?? {});
    const jsonSchema = z.toJSONSchema(inputSchema, { target: "draft-7", io: "input" });
    const jsonSchemaText = JSON.stringify(jsonSchema);

    console.log(`Tool: ${name}`);
    console.log("");
    console.log(config.description ?? "(no description)");
    console.log("Arguments (JSON Schema):");
    console.log(jsonSchemaText);

    return 0;
};

const runTool = async (toolName: string | undefined, optionArgv: string[]): Promise<number> => {
    const parsedOptions = parseOptions(optionArgv, RUN_OPTION_SPECS);
    if (parsedOptions.resultType === "invalid") {
        console.error(parsedOptions.message);
        return 1;
    }

    const fileOption = parsedOptions.options.findValue("--file");
    if (fileOption == null) {
        console.error("Missing required option: --file <path.erd>");
        return 1;
    }
    const filePath = toOsFilePath(fileOption);

    const documentResource = new FileDocumentResource();
    const tools = doInitializeTools(documentResource);

    const tool = doFindTool(tools, toolName);
    if (tool == null) {
        console.error(`Tool not found: ${toolName ?? "(missing tool name)"}. `
            + "Use 'list-tools' to see available tools.");

        return 1;
    }

    const [name, config, callback] = tool;
    const inputSchemaShape = config.inputSchema ?? {};

    // ファイルを新規作成するツールは未作成のパスを受け取るため登録しない。
    // 既存チェックや拡張子の検証はツール自身が担う。
    // それ以外のツールは --file が既存ドキュメントである前提なので、documentId・filePath の
    // どちらで参照する場合でも解決できるようここで登録しておく。
    const createsDocument = (name === CREATE_DOCUMENT_TOOL_NAME);
    const documentId = (createsDocument === false) ? documentResource.tryRegister(filePath) : null;
    if ((documentId == null) && (createsDocument === false)) {
        console.error(`File not found: ${filePath}. Tool '${name}' operates on an existing .erd file.`);
        return 1;
    }

    const argsJson = parsedOptions.options.findValue("--args");
    const toolArguments = parseToolArguments(argsJson);
    const mergedArguments = mergeFileArguments(toolArguments, inputSchemaShape, filePath, documentId);

    const parsedArguments = z.object(inputSchemaShape).safeParse(mergedArguments);
    if (parsedArguments.success === false) {
        const issueText = JSON.stringify(parsedArguments.error.issues);
        console.error(`Invalid arguments for tool '${name}'. Use 'describe ${name}' to see the schema.`);
        console.error(issueText);
        return 1;
    }

    const extra = initToolCallbackExtra();
    const result = await callback(parsedArguments.data, extra);
    printToolResult(result);

    return 0;
};

// --file はツールの引数そのものではないため、スキーマが受け取れる形に合わせて補完する。
// --args で明示された値が常に優先される。
const mergeFileArguments = (
    toolArguments: Record<string, unknown>, inputSchemaShape: ZodRawShape,
    filePath: string, documentId: string | null
): Record<string, unknown> => {
    const injectedDocumentId = (("documentId" in inputSchemaShape) && (toolArguments.documentId == null)
        && (documentId != null)) ? { documentId } : {};
    const injectedFilePath = (("filePath" in inputSchemaShape) && (toolArguments.filePath == null))
        ? { filePath } : {};

    return { ...toolArguments, ...injectedDocumentId, ...injectedFilePath };
};

const parseToolArguments = (argsJson: string | null): Record<string, unknown> => {
    if (argsJson == null) {
        return {};
    }

    const parsed: unknown = JSON.parse(argsJson);
    if ((typeof parsed !== "object") || (parsed == null) || Array.isArray(parsed)) {
        throw new Error("--args must be a JSON object.");
    }

    return parsed as Record<string, unknown>;
};

type ToolCallbackExtra = Parameters<ToolCallback<ZodRawShape>>[1];

const initToolCallbackExtra = (): ToolCallbackExtra => {
    const abortController = new AbortController();
    const extra: Partial<ToolCallbackExtra> = {
        signal: abortController.signal,
        requestId: "erd-cli",
        sendNotification: async () => { return; },
        sendRequest: async () => {
            throw new Error("sendRequest is not supported in erd-cli.");
        }
    };

    return extra as ToolCallbackExtra;
};

const printToolResult = (result: CallToolResult): void => {
    if (result.structuredContent != null) {
        const structuredText = JSON.stringify(result.structuredContent);
        console.log(structuredText);
        return;
    }

    const contents = result.content ?? [];
    const textContents = contents.filter(content => content.type === "text");
    if (textContents.length === contents.length) {
        textContents.forEach(content => console.log(content.text));
        return;
    }

    // resource_link などテキスト以外を含む場合は content 全体を JSON で出力する
    const contentText = JSON.stringify(contents);
    console.log(contentText);
};

const runValidate = (optionArgv: string[]): number => {
    const parsedOptions = parseOptions(optionArgv, VALIDATE_OPTION_SPECS);
    if (parsedOptions.resultType === "invalid") {
        console.error(parsedOptions.message);
        return 1;
    }

    const fileOption = parsedOptions.options.findValue("--file");
    if (fileOption == null) {
        console.error("Missing required option: --file <path.erd>");
        return 1;
    }

    const loadResult = ErdDocumentFile.load(fileOption);
    if (loadResult.resultType === "failed") {
        console.error(loadResult.message);
        return 1;
    }

    const document = loadResult.erdDocument.toJSON() as {
        tableViewModels?: unknown[];
        columnModels?: unknown[];
        relationViewModels?: unknown[];
    };
    const tableCount = document.tableViewModels?.length ?? 0;
    const columnCount = document.columnModels?.length ?? 0;
    const relationCount = document.relationViewModels?.length ?? 0;

    console.log("OK: valid ERD document "
        + `(tables: ${tableCount}, columns: ${columnCount}, relations: ${relationCount})`);

    return 0;
};

main().then(exitCode => {
    process.exitCode = exitCode;
}).catch((error: unknown) => {
    if (error instanceof McpError) {
        console.error(`Tool error: ${error.message}`);
    } else if (error instanceof Error) {
        console.error(`Error: ${error.message}`);
    } else {
        console.error(`Error: ${String(error)}`);
    }

    process.exitCode = 1;
});
