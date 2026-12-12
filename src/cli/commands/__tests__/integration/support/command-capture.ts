import { vi } from "vitest";

import CommandRunner from "~/cli/command-runner";
import SchemaCommand, { SchemaCommandResult } from "~/cli/commands/schema-command";

/** コマンドを1回実行し、console.log / console.warn / console.error の出力を実行ごとに分けて捕捉する。 */
type CommandCapture = {
    run: (command: SchemaCommand, args: readonly string[]) => Promise<CapturedRun>;
};

export type CapturedRun = {
    result: SchemaCommandResult;

    /** console.log の各呼び出しを改行で連結したもの。 */
    stdout: string;

    /** console.warn の各呼び出し(1呼び出し1要素)。 */
    warnLines: string[];

    /** console.error の各呼び出し(1呼び出し1要素)。db-diff / erd-diff の警告はここに出る。 */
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
