import { parseOptions } from "~/cli/options";
import SchemaCommand, { SchemaCommandResult } from "~/cli/commands/schema-command";
import { erdDifference } from "./commands/erd-diff";
import { dbDifference } from "./commands/db-diff";
import { ddlMigration } from "./commands/migrate-ddl";
import { ddlExport } from "./commands/export-ddl";
import DbDriver from "./introspect/db-driver";

/** erd-cli.ts / erd-agent.ts が共有する、コマンド表の解決・実行・終了コード化の枠組み。 */
type CommandRunner = {
    find: (commandName: string) => SchemaCommand | null,
    usages: () => string[],
    /** command.optionSpecs で argv を解析してから実行する。 */
    execute: (command: SchemaCommand, argv: readonly string[]) => Promise<SchemaCommandResult>,
    toExitCode: (result: SchemaCommandResult) => number
};

const commands: SchemaCommand[] = [erdDifference, dbDifference, ddlMigration, ddlExport] as const;

const find = (commandName: string): SchemaCommand | null => {
    return commands.find(command => (command.name === commandName)) ?? null;
};

const usages = () => {
    return commands.map(command => command.usage);
};

const execute = async (command: SchemaCommand, argv: readonly string[]): Promise<SchemaCommandResult> => {
    const parsedOptions = parseOptions(argv, command.optionSpecs);
    if (parsedOptions.resultType === "invalid") {
        console.error(parsedOptions.message);
        return "error";
    }

    const runCommand = command.create(DbDriver.fetchSnapshot);
    return runCommand(parsedOptions.options);
};

const toExitCode = (result: SchemaCommandResult): number => {
    if (result === "ok") {
        return 0;
    }

    if (result === "detected") {
        return 1;
    }

    return 2;
};

const CommandRunner: CommandRunner = { find, usages, execute, toExitCode } as const;

export default CommandRunner;
