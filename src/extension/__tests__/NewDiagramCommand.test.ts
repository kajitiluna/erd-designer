import { beforeEach, describe, expect, test, vi } from "vitest";

import NewDiagramCommand from "~/extension/NewDiagramCommand";
import packageJson from "../../../package.json";

const vscodeMock = vi.hoisted(() => {
    class FileSystemError extends Error {
        constructor(public readonly code: string) { super(code); }
    }

    return {
        FileSystemError,
        window: { showSaveDialog: vi.fn() },
        workspace: { workspaceFolders: undefined, fs: { stat: vi.fn(), writeFile: vi.fn() } },
        commands: { executeCommand: vi.fn() },
        Uri: { joinPath: vi.fn() }
    };
});
vi.mock("vscode", () => vscodeMock);

type FakeUri = { path: string, with: (change: { path: string }) => FakeUri };

const createUri = (path: string): FakeUri => {
    return { path, with: change => createUri(change.path) };
};

const { fs } = vscodeMock.workspace;
const { showSaveDialog } = vscodeMock.window;
const { executeCommand } = vscodeMock.commands;

describe("NewDiagramCommand.execute", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        fs.stat.mockRejectedValue(new vscodeMock.FileSystemError("FileNotFound"));
    });

    test("空の .erd を作成し、ERD エディタで開く", async () => {
        showSaveDialog.mockResolvedValue(createUri("/work/shop.erd"));

        await NewDiagramCommand.execute(vi.fn());

        const [writtenUri, content] = fs.writeFile.mock.calls[0];
        expect(writtenUri.path).toBe("/work/shop.erd");
        expect(content).toHaveLength(0);
        expect(executeCommand).toHaveBeenCalledWith("vscode.openWith", writtenUri, "erdDesigner.erdEditor");
    });

    test("拡張子がなければ .erd を補う", async () => {
        showSaveDialog.mockResolvedValue(createUri("/work/shop"));

        await NewDiagramCommand.execute(vi.fn());

        expect(fs.writeFile.mock.calls[0][0].path).toBe("/work/shop.erd");
    });

    test("保存先の選択を取り消したら何もしない", async () => {
        showSaveDialog.mockResolvedValue(undefined);

        await NewDiagramCommand.execute(vi.fn());

        expect(fs.writeFile).not.toHaveBeenCalled();
        expect(executeCommand).not.toHaveBeenCalled();
    });

    test("既存ファイルは上書きせずに開き、その旨を知らせる", async () => {
        showSaveDialog.mockResolvedValue(createUri("/work/shop.erd"));
        fs.stat.mockResolvedValue({ size: 100 });
        const showMessage = vi.fn();

        await NewDiagramCommand.execute(showMessage);

        expect(fs.writeFile).not.toHaveBeenCalled();
        expect(executeCommand).toHaveBeenCalledTimes(1);
        expect(showMessage).toHaveBeenCalledWith("INFO", expect.stringContaining("without being overwritten"));
    });

    test("存在確認が権限エラーなら書き込まず、エラーを表示する", async () => {
        showSaveDialog.mockResolvedValue(createUri("/work/shop.erd"));
        fs.stat.mockRejectedValue(new vscodeMock.FileSystemError("NoPermissions"));
        const showMessage = vi.fn();

        await NewDiagramCommand.execute(showMessage);

        expect(fs.writeFile).not.toHaveBeenCalled();
        expect(showMessage).toHaveBeenCalledWith("ERROR", expect.stringContaining("shop.erd"));
    });
});

describe("package.json の宣言", () => {
    test("コマンド ID がコマンド一覧とウォークスルーの双方で一致する", () => {
        const commandIds = packageJson.contributes.commands.map(command => command.command);
        expect(commandIds).toContain(NewDiagramCommand.ID);

        const newDiagramStep = packageJson.contributes.walkthroughs[0].steps[0];
        expect(newDiagramStep.description).toContain(`(command:${NewDiagramCommand.ID})`);
        expect(newDiagramStep.completionEvents).toContain(`onCommand:${NewDiagramCommand.ID}`);
    });
});
