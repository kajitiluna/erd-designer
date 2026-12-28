import React from "react";
import { CircularProgress } from "@mui/material";
import { Trans } from "@lingui/react/macro";

import ExternalDocumentChangeDispatcher from "~/components/ExternalDocumentChangeDispatcher";
import ErdDocument from "~/models/ErdDocument";
import InitializeDatabaseDialog from "~/features/start_up/InitializeDatabaseDialog";
import ErdApplicationShell from "~/features/ErdApplicationShell";
import RectangleViewModel from "~/models/RectangleViewModel";
import {
    notifySaveDocument,
    onDrawnRectangles, onExternalChangedDocument, onInitializeCompleted, onStartedExtension
} from "~/extension/vscode-message-resolver";
import { CANVAS_RECTANGLES_DRAWN_EVENT, ERD_MESSAGE_EVENT_SOURCE } from "~/components/constant";

const VsCodeExtensionApplication = (prop: { vscodeApi: VsCodeApi }) => {
    const vscodeApi = prop.vscodeApi;

    // 拡張機能側からの変更取り込みと、保存処理からの echo 判定を同一インスタンスで共有する。
    // setter を呼ばないため実体は初回描画時から不変だが、
    // render 中に ref.current を読む (react-hooks/refs 違反) のを避けるため useState の遅延初期化で保持する。
    const [changeDispatcher] = React.useState(() => new ExternalDocumentChangeDispatcher());

    // 初期化処理
    const { documentUri, initDocument, setInitDocument, loadResult } = useInitialize(changeDispatcher);
    // Canvas 上に描画されたテーブルの矩形情報を受信し、拡張機能に伝搬する。
    useSyncRectangles(vscodeApi, documentUri);

    // ErdApplicationShell は React.memo でラップされているため、
    // onSave の参照が render のたびに変わると memo が素通りし MainView 以下が再構築される。useCallback で安定化する。
    const handleSaveDocument = React.useCallback((erdDocument: ErdDocument, message: string) => {
        // 他パネル/他ウィンドウの保存や外部プロセスによる書き換えなど、
        // 既にファイルへ反映済みの変更を、そのまま拡張機能へ保存し返さない (MCP 経由の未反映の変更はこの対象に含まれない。
        // vscode-message-resolver.onExternalChangedDocument 参照)
        if (changeDispatcher.isEcho(erdDocument)) {
            return;
        }

        notifySaveDocument(vscodeApi, documentUri)(erdDocument, message);
    }, [vscodeApi, documentUri, changeDispatcher]);

    // 開いた .erd ファイルの形式が不正だった場合。
    // 読み込みに失敗すると documentUri は空のままなので、読み込み中の判定より先に確かめる。
    if (loadResult === "failure") {
        return (<div><Trans>Failed to load erd file.</Trans></div>);
    }

    // 初期化処理が終わっていない場合は、読み込み中であることを示す
    if (documentUri === "") {
        // VSCode 側に準備完了を通知する。その後、上記の message イベントが発火されるのを待つ。
        onStartedExtension(vscodeApi);
        console.debug("Sent ready event to vscode extension.");

        return (<CircularProgress />);
    }

    if (initDocument === null) {
        const handleCreated = (erdDocument: ErdDocument) => {
            setInitDocument(erdDocument);
            handleSaveDocument(erdDocument, "Created new erd document.");
        };

        return (
            <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
                <InitializeDatabaseDialog
                    isOpen={initDocument === null}
                    onCreate={handleCreated}
                    onClose={() => { }} />
            </div>
        );
    }

    return (
        <ErdApplicationShell erdDocument={initDocument} onSave={handleSaveDocument} erdExportable={false} />
    );
};

const useInitialize = (changeDispatcher: ExternalDocumentChangeDispatcher) => {
    const [documentUri, setDocumentUri] = React.useState<string>("");
    const [loadResult, setLoadResult] = React.useState<"" | "failure">("");
    const [initDocument, setInitDocument] = React.useState<ErdDocument | null>(null);

    // oxlint-disable-next-line typescript/no-explicit-any
    const handleMessageFromVsCode = React.useCallback((event: MessageEvent<any>) => {
        const message = event.data;
        // テーマ設定など文書以外のメッセージは別のリスナーが扱うため、ここでは黙って無視する。
        if (isDocumentMessage(message) === false) {
            return;
        }

        if ((("documentUri" in message) === false) || (("jsonContext" in message) === false)) {
            console.error("Invalid message format received.");
            return;
        }
        const uri = message.documentUri as string;
        if (uri === "") {
            console.error("Received empty document uri during initialization.");
            return;
        }

        // VSCode 拡張機能側より初期化処理が完了し、ファイルの内容を受信したときの制御
        if (message.messageType === "init") {
            const result = onInitializeCompleted(message);
            if ("error" in result) {
                console.warn(`Failed to parse erd document. uri: ${uri}\n\tdetail: ${result.error}`);
                setLoadResult("failure");
                return;

            }

            setInitDocument(result.erdDocument);
            setDocumentUri(uri);

            console.info(`Initialized erd-designer: ${uri}`);
            return;
        }

        if (documentUri !== uri) {
            console.debug(`Document URI mismatch: ${documentUri} !== ${uri}`);
            return;
        }

        if (message.messageType === "changeDocument") {
            const result = onExternalChangedDocument(message, changeDispatcher);
            if (result.succeeded === false) {
                console.warn(`Failed to parse externally changed document: ${result.error}`);
                return;
            }

            console.debug("Dispatching a changeDocument event from vscode"
                + ` to externalDocumentChanged event: ${documentUri}`);

            return;
        }
    }, [documentUri, changeDispatcher]);


    // 初期化処理
    React.useEffect(() => {

        window.addEventListener("message", handleMessageFromVsCode);

        return () => {
            window.removeEventListener("message", handleMessageFromVsCode);
        };
    }, [handleMessageFromVsCode]);

    return { documentUri, initDocument, setInitDocument, loadResult };
};

// oxlint-disable-next-line typescript/no-explicit-any
const isDocumentMessage = (message: any): boolean => {
    if ((message == null) || (typeof message !== "object")) {
        return false;
    }

    return (message.eventSource === ERD_MESSAGE_EVENT_SOURCE)
        && ((message.messageType === "init") || (message.messageType === "changeDocument"));
};

const useSyncRectangles = (vscodeApi: VsCodeApi, documentUri: string) => {
    const handleCanvasRectanglesDrawn = React.useCallback((event: Event) => {
        const customEvent = event as CustomEvent;
        const eventDetail = customEvent.detail;
        if (("tableRectangles" in eventDetail) === false) {
            return;
        }

        const tableRectangles = eventDetail.tableRectangles as Map<string, RectangleViewModel>;
        onDrawnRectangles(vscodeApi, documentUri, tableRectangles);
    }, [documentUri, vscodeApi]);

    React.useEffect(() => {
        window.addEventListener(CANVAS_RECTANGLES_DRAWN_EVENT, handleCanvasRectanglesDrawn);

        return () => {
            window.removeEventListener(CANVAS_RECTANGLES_DRAWN_EVENT, handleCanvasRectanglesDrawn);
        };
    }, [handleCanvasRectanglesDrawn]);
};

export default VsCodeExtensionApplication;