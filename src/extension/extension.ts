import * as vscode from 'vscode';

import { ErmImportProvider, ERM_IMPORTER_VIEW_TYPE } from '~/extension/ErmImportProvider';
import { ExtensionProvider } from '~/extension/ExtensionProvider';
import { McpServerManager } from '~/extension/McpServerManager';
import NewDiagramCommand from '~/extension/NewDiagramCommand';
import { UserPreferenceBroadcaster } from '~/extension/UserPreferenceBroadcaster';
import { showVsCodeMessage } from '~/extension/vscode-message';
import { VsCodeDocumentResource } from '~/extension/VsCodeDocumentResource';

const documentResource = new VsCodeDocumentResource();
const mcpManager = new McpServerManager(documentResource, showVsCodeMessage);

export const activate = (context: vscode.ExtensionContext) => {
    console.info("ERD Designer extension is starting to activate.");

    const preferenceBroadcaster = new UserPreferenceBroadcaster(context.globalState);
    const provider = new ExtensionProvider(context, documentResource, preferenceBroadcaster);
    const providerRegistration = vscode.window.registerCustomEditorProvider(
        'erdDesigner.erdEditor', provider,
        {
            webviewOptions: {
                retainContextWhenHidden: true
            },
            supportsMultipleEditorsPerDocument: false,
        }
    );

    const ermProviderRegistration = vscode.window.registerCustomEditorProvider(
        ERM_IMPORTER_VIEW_TYPE, new ErmImportProvider(),
        { supportsMultipleEditorsPerDocument: false }
    );

    const newDiagramRegistration = vscode.commands.registerCommand(
        NewDiagramCommand.ID, () => NewDiagramCommand.execute(showVsCodeMessage)
    );

    // 設定変更の監視
    const configChangeWatcher = vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration("erdDesigner.mcpServer")) {
            handleChangeConfiguration(mcpManager);
        }
    });

    const { serverEnabled, serverPort } = getConfiguration();
    mcpManager.start(serverEnabled, serverPort);

    context.subscriptions.push(providerRegistration);
    context.subscriptions.push(ermProviderRegistration);
    context.subscriptions.push(newDiagramRegistration);
    context.subscriptions.push(configChangeWatcher);

    console.info("ERD Designer extension has been activated.");
};

const getConfiguration = () => {
    const config = vscode.workspace.getConfiguration("erdDesigner.mcpServer");
    const serverEnabled = config.get<boolean>("enabled", false);
    const serverPort = config.get<number>("port", 53753);

    return { serverEnabled, serverPort };
};

const handleChangeConfiguration = (mcpManager: McpServerManager) => {
    const config = getConfiguration();
    mcpManager.changeConfiguration(config.serverEnabled, config.serverPort);
};

export const deactivate = () => {
    mcpManager.stop()
        .then(() => {
            console.info("ERD Designer extension is deactivating.");
        });
};
