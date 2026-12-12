import { vi } from "vitest";

import CommandRunner from "~/cli/command-runner";
import SchemaCommand, { SchemaCommandResult } from "~/cli/commands/schema-command";

/** Runs a command once and captures its console.log / console.warn / console.error output separately per run. */
type CommandCapture = {
    run: (command: SchemaCommand, args: readonly string[]) => Promise<CapturedRun>;
};

export type CapturedRun = {
    result: SchemaCommandResult;

    /** All console.log calls joined with newlines. */
    stdout: string;

    /** Each console.warn call, one element per call. */
    warnLines: string[];

    /** Each console.error call, one element per call. Warnings from db-diff / erd-diff appear here. */
    errorLines: string[];
};

// 実行のたびに個別のスパイを張って外すため、連続実行しても前回分の出力と混ざらない。
const run = async (command: SchemaCommand, args: readonly string[]): Promise<CapturedRun> => {
    const logLines: string[] = [];
    const warnLines: string[] = [];
    const errorLines: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((message: unknown) => { logLines.push(String(message)); });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation((message: unknown) => { warnLines.push(String(message)); });

    const errorSpy = vi.spyOn(console, "error").mockImplementation((message: unknown) => { errorLines.push(String(message)); });

    try {
        const result = await CommandRunner.execute(command, [...args]);
        return { result, stdout: logLines.join("\n"), warnLines, errorLines };
    } finally {
        logSpy.mockRestore();
        warnSpy.mockRestore();
        errorSpy.mockRestore();
    }
};

const CommandCapture: CommandCapture = { run } as const;

export default CommandCapture;
