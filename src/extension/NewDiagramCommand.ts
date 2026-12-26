import * as path from 'path';
import * as vscode from 'vscode';

import { ShowMessage } from '~/extension/vscode-message';

type NewDiagramCommand = {
    /** Matches the command declared in `contributes.commands` and in the walkthrough of package.json. */
    ID: string,
    /** Asks where to save, creates an empty `.erd` file there and opens it in the ERD editor. */
    execute: (showMessage: ShowMessage) => Promise<void>
};

const execute = async (showMessage: ShowMessage): Promise<void> => {
    const selectedUri = await vscode.window.showSaveDialog({
        title: "New ER Diagram",
        saveLabel: "Create",
        filters: { "ERD Designer": ["erd"] },
        defaultUri: findDefaultUri()
    });
    if (selectedUri == null) {
        return;
    }

    const erdUri = withErdExtension(selectedUri);
    const fileName = path.posix.basename(erdUri.path);

    try {
        const exists = await doExistsFile(erdUri);
        if (exists) {
            // 保存ダイアログの上書き確認は誤って承諾されうる。設計成果は失うと戻せないため、既存ファイルには書き込まない。
            showMessage("INFO", `"${fileName}" already exists, so it was opened without being overwritten.`);
        } else {
            // 中身が空の .erd を開くと、エディタ側が図の名前と DB 種別の入力ダイアログを表示する。
            await vscode.workspace.fs.writeFile(erdUri, new Uint8Array());
        }

        await vscode.commands.executeCommand('vscode.openWith', erdUri, ERD_EDITOR_VIEW_TYPE);
    } catch (error) {
        showMessage("ERROR", `Failed to create "${fileName}": ${error}`);
    }
};

// package.json の contributes.customEditors で宣言した viewType と一致させる
const ERD_EDITOR_VIEW_TYPE = 'erdDesigner.erdEditor';

const findDefaultUri = (): vscode.Uri | undefined => {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (workspaceFolder == null) {
        return undefined;
    }

    return vscode.Uri.joinPath(workspaceFolder.uri, "diagram.erd");
};

// 保存ダイアログが拡張子を補うかは OS に依存し、拡張子がないと ERD エディタに関連付かない。
const withErdExtension = (uri: vscode.Uri): vscode.Uri => {
    if (uri.path.toLowerCase().endsWith(".erd")) {
        return uri;
    }

    return uri.with({ path: `${uri.path}.erd` });
};

const doExistsFile = async (uri: vscode.Uri): Promise<boolean> => {
    try {
        await vscode.workspace.fs.stat(uri);
        return true;
    } catch (error) {
        if ((error instanceof vscode.FileSystemError) && (error.code === "FileNotFound")) {
            return false;
        }
        throw error;
    }
};

const NewDiagramCommand: NewDiagramCommand = { ID: "erdDesigner.newDiagram", execute } as const;

export default NewDiagramCommand;
