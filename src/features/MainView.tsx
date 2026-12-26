import React from "react";
import { Box, Stack } from "@mui/material";

import { DragActionContext, reduceDragAction, NO_DRAGGING } from "~/context/DragActionContext";
import EditLockContext from "~/context/EditLockContext";
import EditModeContext from "~/context/EditModeContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import {
    SelectAction, reduceSelectAction, SelectEntityContext, RELEASE_ACTION
} from "~/context/SelectEntityContext";
import CanvasSearchPanel from "~/features/canvas/CanvasSearchPanel";
import ControlPanel from "~/features/canvas/ControlPanel";
import DisplayScalePanel from "~/features/canvas/DisplayScalePanel";
import EditLockSwitch from "~/features/canvas/EditLockSwitch";
import ErdCanvas from "~/features/canvas/ErdCanvas";
import ThemeSwitchButton from "~/features/canvas/ThemeSwitchButton";
import EditLockStatus from "~/models/EditLockStatus";
import EditMode, { EditModeType } from "~/models/EditMode";
import ErdDocument from "~/models/ErdDocument";
import SelectState from "~/models/SelectState";
import { DEFAULT_LOCAL_SETTING, LocalSettingContext, reduceLocalSetting } from "~/context/LocalSettingContext";
import TitlePanel from "~/features/canvas/TitlePanel";
import { EXTERNAL_DOCUMENT_CHANGED_EVENT } from "~/components/constant";
import BrowserShortcutBlocker from "~/components/keyboard/BrowserShortcutBlocker";

type MainViewProps = {
    erdDocument: ErdDocument,
    onSave: (updating: ErdDocument, loggingMessage: string) => void,
    erdExportable?: boolean,
    remoteSync?: boolean
};

type ErdDocumentsHolderOptions = {
    erdDocuments: ErdDocument[],
    cursor: number
};

const MainView = ({ erdDocument, onSave, erdExportable = true, remoteSync = false }: MainViewProps) => {

    const {
        documentsHolder, editLockHolder, followExternalChange, editModeHolder, selectEntityHolder, localSettingHolder
    } = useMainHolder({ erdDocument, onSave });
    const [dragState, dispatchDragAction] = React.useReducer(reduceDragAction, NO_DRAGGING);

    React.useEffect(() => BrowserShortcutBlocker.attach(window.document), []);

    // 外部からの変更を Canvas の表示に反映する
    React.useEffect(() => {
        const handleDocumentChange = initHandleExternallyChangedDocument(documentsHolder, followExternalChange);
        window.addEventListener(EXTERNAL_DOCUMENT_CHANGED_EVENT, handleDocumentChange);

        return () => {
            window.removeEventListener(EXTERNAL_DOCUMENT_CHANGED_EVENT, handleDocumentChange);
        };
    }, [documentsHolder, followExternalChange]);

    const erdCanvas = (
        <ErdCanvas onDragAction={dispatchDragAction}>
            <Stack direction="row" spacing={1}
                sx={{ position: "fixed", top: "30px", left: "30px", alignItems: "center" }}>
                <TitlePanel remoteSync={remoteSync} />
                <EditLockSwitch />
            </Stack>
            <Box sx={{ position: "fixed", bottom: "30px", right: "30px" }}>
                <DisplayScalePanel />
            </Box>
            <Box sx={{ position: "fixed", top: "34px", right: "34px", zIndex: 10, display: "flex", gap: "8px" }}>
                <ThemeSwitchButton />
                <CanvasSearchPanel />
            </Box>
            <ControlPanel erdExportable={erdExportable} />
        </ErdCanvas>
    );

    return (
        <ErdDocumentsHolderContext.Provider value={documentsHolder}>
            <EditLockContext.Provider value={editLockHolder}>
                <EditModeContext.Provider value={editModeHolder}>
                    <SelectEntityContext.Provider value={selectEntityHolder}>
                        <LocalSettingContext.Provider value={localSettingHolder}>
                            <DragActionContext.Provider value={dragState}>
                                {erdCanvas}
                            </DragActionContext.Provider>
                        </LocalSettingContext.Provider>
                    </SelectEntityContext.Provider>
                </EditModeContext.Provider>
            </EditLockContext.Provider>
        </ErdDocumentsHolderContext.Provider>
    );
};

const useMainHolder = ({ erdDocument, onSave }: MainViewProps) => {
    const [holderProps, setHolderProps] =
        React.useState<ErdDocumentsHolderOptions>({ erdDocuments: [erdDocument], cursor: 0 });
    const [selectState, dispatchSelectAction] = React.useReducer(reduceSelectAction, SelectState.NONE);
    const [editMode, dispatchEditMode] = React.useReducer(initReduceEditMode(dispatchSelectAction), EditModeType.SELECT);
    const [localSetting, dispatchLocalSetting] = React.useReducer(reduceLocalSetting, DEFAULT_LOCAL_SETTING);

    const { editLockHolder, followExternalChange } =
        useEditLockHolder(holderProps.erdDocuments[holderProps.cursor]);
    const isLocked = (editLockHolder.editLockStatus === "locked");

    // documentsHolder は onSave の参照が変わるたびに作り直され、Context コンシューマ全数が再レンダーされる。
    // ref によるここでの吸収は lint ルール react/refs (ref を閉じたクロージャを他の関数へ渡す形を許さない) に抵触するため採らない。
    // 呼び出し元 (GoogleDriveFile 等) が useCallback で onSave 自体の参照を安定させる契約とする。
    const documentsHolder = React.useMemo(
        () => initDocumentsHolder(holderProps, onSave, setHolderProps, (isLocked === false)),
        [holderProps, onSave, isLocked]
    );

    // 作成モードのままロックされた場合は、解除後に作成モードが復活しないよう SELECT へ戻す。
    // 戻す前の描画でも作成操作を受け付けないよう、公開する値はロック状態から直接決める。
    const isCreationLocked = isLocked && EditMode.isCreation(editMode);
    React.useEffect(() => {
        if (isCreationLocked) {
            dispatchEditMode(EditModeType.SELECT);
        }
    }, [isCreationLocked]);

    const availableEditMode = isCreationLocked ? EditModeType.SELECT : editMode;
    const editModeHolder = React.useMemo(() => {
        return { editMode: availableEditMode, dispatchEditMode };
    }, [availableEditMode]);

    const selectEntityHolder = React.useMemo(() => {
        return { selectState, dispatchSelectAction };
    }, [selectState]);

    const localSettingHolder = React.useMemo(() => {
        return { localSetting, dispatchLocalSetting };
    }, [localSetting]);

    return {
        documentsHolder, editLockHolder, followExternalChange, editModeHolder, selectEntityHolder, localSettingHolder
    };
};

const useEditLockHolder = (erdDocument: ErdDocument) => {
    const [storedStatus, setStoredStatus] = React.useState<EditLockStatus>("off");

    // effect で追従すると、開いた直後や外部から on にされた直後に編集できる描画が挟まるため、描画中に確定させる。
    const editLockStatus = EditLockStatus.reconcile(storedStatus, erdDocument.erdSettingModel.editLockEnabled);
    if (editLockStatus !== storedStatus) {
        setStoredStatus(editLockStatus);
    }

    // 複数の編集 (入力欄とダイアログなど) が重なるため、真偽値ではなく件数で持つ。
    const [editingCount, setEditingCount] = React.useState<number>(0);
    const trackEditing = React.useCallback(() => {
        setEditingCount(count => count + 1);

        return () => { setEditingCount(count => count - 1); };
    }, []);

    // ドキュメントの差し替えと同じイベント内で呼ぶことで、ロックされた状態の描画を挟まずに反映する。
    const followExternalChange = React.useCallback((changedDocument: ErdDocument) => {
        const nextStatus = EditLockStatus.reconcileExternalChange(
            editLockStatus, changedDocument.erdSettingModel.editLockEnabled, (editingCount > 0)
        );
        setStoredStatus(nextStatus);
    }, [editLockStatus, editingCount]);

    const editLockHolder = React.useMemo(() => {
        return { editLockStatus, updateEditLock: setStoredStatus, trackEditing };
    }, [editLockStatus, trackEditing]);

    return { editLockHolder, followExternalChange };
};

const initDocumentsHolder = (
    holderProps: ErdDocumentsHolderOptions,
    onSave: (updating: ErdDocument, loggingMessage: string) => void,
    setHolderProps: (holderProps: ErdDocumentsHolderOptions) => void,
    editable: boolean
): ErdDocumentsHolder => {
    const handleOnSave = (documents: ErdDocument[], cursor: number, loggingMessage: string) => {
        if ((cursor < 0) || (cursor >= documents.length)) {
            console.warn(`Invalid cursor value. documents.length: ${documents.length}, cursor: ${cursor}`);
            return;
        }

        onSave(documents[cursor], loggingMessage);
        setHolderProps({ erdDocuments: documents, cursor });
    };

    return new ErdDocumentsHolder(holderProps.erdDocuments, holderProps.cursor, handleOnSave, editable);
};

const initReduceEditMode = (dispatchSelectAction: (action: SelectAction) => void) => {
    return (_current: EditMode, action: EditMode) => {
        dispatchSelectAction(RELEASE_ACTION);

        return action;
    };
};

const initHandleExternallyChangedDocument = (
    documentsHolder: ErdDocumentsHolder, followExternalChange: (changedDocument: ErdDocument) => void
) => {
    return (event: Event) => {
        const customEvent = event as CustomEvent;
        const eventDetail = customEvent.detail;
        if (("erdDocument" in eventDetail) === false) {
            console.warn(`Unexpected event detail structure: ${JSON.stringify(eventDetail)}`);
            return;
        }

        const erdDocument = eventDetail.erdDocument as ErdDocument;
        followExternalChange(erdDocument);
        documentsHolder.update(erdDocument, `Update document from external change: ${erdDocument.documentName}`);
        console.info("MainView: External document change has been applied.");
    };
};

export default MainView;
