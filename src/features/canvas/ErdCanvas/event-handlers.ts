import React from "react";

import { DragAction } from "~/context/DragActionContext";
import { ErdDocumentsHolder } from "~/context/ErdDocumentsHolderContext";
import { RELEASE_ACTION, SelectAction } from "~/context/SelectEntityContext";
import EditMode, { EditModeType } from "~/models/EditMode";
import SelectState from "~/models/SelectState";
import EditModeShortcut from "~/features/canvas/EditModeShortcut";
import { isModalOpen, isTextInputFocused } from "~/components/support";

/**
 * ErdCanvas 内部専用モジュール。外部からの import は禁止 (Oxlint no-restricted-imports で検査)。
 *
 * Canvas 上のキーボードショートカットとマウスカーソル制御。
 * ErdCanvas の effect から利用する。
 */

export const initEffectOfMouseCursorOnCanvas = (editMode: EditMode, erdCanvas: HTMLDivElement) => {
    // Grab モードの場合は、別のコンポーネントでマウスカーソルを制御しているので、ここでは何もしない
    if (editMode === EditModeType.GRAB) {
        return;
    }

    const handleMouseIcon = () => {
        erdCanvas.style.cursor = findMouseCursorIcon(editMode);
    };

    erdCanvas.addEventListener("mousemove", handleMouseIcon);

    return () => {
        erdCanvas.removeEventListener("mousemove", handleMouseIcon);
    };
};

const findMouseCursorIcon = (editMode: EditMode) => {
    if (((editMode === EditModeType.CREATE_TABLE) || (editMode === EditModeType.CREATE_MEMO))) {
        return "copy";
    }

    if (editMode === EditModeType.CREATE_RELATION) {
        return "crosshair";
    }

    return "default";
};

type KeyEventHandler = {

    isMatching: (event: KeyboardEvent) => boolean,

    /**
     * Handles the keyboard event.
     *
     * @param event The keyboard event that `isMatching` accepted.
     * @returns {boolean}
     *      Return `true` to prevent event propagation (e.g., calling `event.preventDefault()` and `event.stopPropagation()`).
     *      Return `false` to allow the event to propagate further.
     */
    handle: (event: KeyboardEvent) => boolean
};

export const initEffectOfKeyDownOnCanvas = (handlers: KeyEventHandler[]) => {

    const handleKeyUpOnCanvas = (event: KeyboardEvent) => {

        // ダイアログが表示されているときはキー操作を無視する
        const modalOpen = isModalOpen();
        if (modalOpen) {
            return;
        }

        // テキスト入力中はキャンバスのショートカットキー操作を無視する
        if (isTextInputFocused()) {
            return;
        }

        for (const handler of handlers) {
            if (handler.isMatching(event) === false) {
                continue;
            }

            const shouldPreventDefault = handler.handle(event);
            if (shouldPreventDefault === false) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            return;
        }
    };

    window.document.addEventListener("keydown", handleKeyUpOnCanvas, true);

    return () => {
        window.document.removeEventListener("keydown", handleKeyUpOnCanvas, true);
    };
};

export const initEditModeHandler = (
    dispatchEditMode: (action: EditMode) => void,
    dispatchDragAction: (action: DragAction) => void,
    erdCanvasRef: React.RefObject<HTMLDivElement | null>,
    isLocked: boolean
): KeyEventHandler => {
    return {
        isMatching: (event: KeyboardEvent) => (EditModeShortcut.findEditMode(event) != null),
        handle: (event: KeyboardEvent) => {
            const editMode = EditModeShortcut.findEditMode(event);
            if (editMode == null) {
                return false; // イベントの伝播を止めない
            }

            if (isLocked && EditMode.isCreation(editMode)) {
                return true; // イベントの伝播を止める
            }

            // ドラッグの終了処理は SELECT モードでしか走らない。ドラッグ中にモードを切り替えると
            // on_dragging が残り続け、SELECT へ戻った後にボタンを離していてもドラッグが再開してしまうため、先に破棄する
            dispatchDragAction({ type: "clear" });
            dispatchEditMode(editMode);

            // カーソルは mousemove でしか更新されないため、マウスを動かす前に新しいモードのカーソルへ切り替える
            if (erdCanvasRef.current != null) {
                erdCanvasRef.current.style.cursor = findMouseCursorIcon(editMode);
            }

            return true; // イベントの伝播を止める
        }
    };
};

export const initRedoHandler = (documentsHolder: ErdDocumentsHolder): KeyEventHandler => {
    return {
        isMatching: (event: KeyboardEvent) => (event.metaKey || event.ctrlKey)
            && ((event.key === "y") || ((event.key === "z") && event.shiftKey)),
        handle: () => {
            documentsHolder.redo();
            return true; // イベントの伝播を止める
        }
    };
};

export const initUndoHandler = (documentsHolder: ErdDocumentsHolder): KeyEventHandler => {
    return {
        isMatching: (event: KeyboardEvent) => (event.metaKey || event.ctrlKey)
            && (event.key === "z"),
        handle: () => {
            documentsHolder.undo();
            return true; // イベントの伝播を止める
        }
    };
};

export const initDeleteHandler = (
    documentsHolder: ErdDocumentsHolder, selectState: SelectState,
    dispatchSelectAction: (action: SelectAction) => void, isLocked: boolean
): KeyEventHandler => {
    return {
        isMatching: (event: KeyboardEvent) => (event.key === "Delete") || (event.key === "Backspace"),
        handle: () => {
            if (selectState.status === "none") {
                return false; // イベントの伝播を止めない
            }

            // 削除されないのに選択だけが外れると、削除できたように見えるため選択も維持する
            if (isLocked) {
                return true; // イベントの伝播を止める
            }

            const deleteIds = {
                tableIds: selectState.tableIds,
                memoIds: selectState.memoIds,
                relationId: selectState.relationId ?? null
            };

            documentsHolder.delete(deleteIds);
            dispatchSelectAction(RELEASE_ACTION);

            return true; // イベントの伝播を止める
        }
    };
};

export const initDuplicateHandler = (
    documentsHolder: ErdDocumentsHolder, selectState: SelectState,
    dispatchSelectAction: (action: SelectAction) => void, isLocked: boolean
): KeyEventHandler => {
    return {
        isMatching: (event: KeyboardEvent) => (event.metaKey || event.ctrlKey) && (event.key.toLowerCase() === "d"),
        handle: () => {
            if (isLocked || (selectState.tableIds.size === 0)) {
                return true;
            }

            const tableIds = Array.from(selectState.tableIds);
            const duplicatedTableIds = documentsHolder.duplicateTables(tableIds);
            dispatchSelectAction({
                type: "bulk", tableIds: duplicatedTableIds, memoIds: [], withMultiSelection: false
            });

            return true; // イベントの伝播を止める
        }
    };
};
