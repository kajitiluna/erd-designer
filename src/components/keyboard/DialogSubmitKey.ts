import type React from "react";

/** Keyboard shortcuts that run a dialog's confirm action. */
type DialogSubmitKey = {
    /**
     * Builds the dialog root's `onKeyDownCapture` handler: Ctrl/Cmd + Enter runs `onSubmitRequest`
     * whichever element inside the dialog has focus, and the focused element never receives the key.
     * Pass the same function the confirm button uses, so its disabled/validation state is respected.
     */
    initHandleCtrlEnterCapture: (onSubmitRequest: (() => void) | undefined) => DialogKeyHandler,
    /**
     * Builds the dialog root's `onKeyDown` handler: a plain Enter runs `onSubmitRequest` when no focused
     * control handles Enter itself (not in a multiline field, not on a button or row, not while a popup is open).
     */
    initHandleEnter: (onSubmitRequest: (() => void) | undefined) => DialogKeyHandler
};

type DialogKeyHandler = (event: React.KeyboardEvent<HTMLElement>) => void;

const initHandleCtrlEnterCapture = (onSubmitRequest: (() => void) | undefined): DialogKeyHandler => {
    return initHandleSubmitKey(onSubmitRequest, decideByCtrlEnter);
};

const initHandleEnter = (onSubmitRequest: (() => void) | undefined): DialogKeyHandler => {
    return initHandleSubmitKey(onSubmitRequest, decideByEnter);
};

type SubmitKeyEvent = {
    key: string,
    ctrlKey: boolean,
    metaKey: boolean,
    repeat: boolean,
    isComposing: boolean,
    defaultPrevented: boolean,
    /** False when the event came from another dialog or popup rendered through a portal. */
    targetInDialog: boolean,
    target: SubmitKeyTarget
};

type SubmitKeyTarget = {
    tagName: string,
    role: string | null,
    inputType: string | null,
    ariaExpanded: string | null,
    isContentEditable: boolean
};

/** What a keydown means for the dialog: confirm it, consume the key without confirming, or leave the key alone. */
type SubmitKeyDecision = "submit" | "swallow" | "pass";

const initHandleSubmitKey = (
    onSubmitRequest: (() => void) | undefined, decideSubmit: (event: SubmitKeyEvent) => SubmitKeyDecision
): DialogKeyHandler => {
    return (event: React.KeyboardEvent<HTMLElement>) => {
        if (onSubmitRequest == null) {
            return;
        }

        const submitKeyEvent = toSubmitKeyEvent(event);
        const decision = decideSubmit(submitKeyEvent);
        if (decision === "pass") {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        if (decision === "submit") {
            onSubmitRequest();
        }
    };
};

const toSubmitKeyEvent = (event: React.KeyboardEvent<HTMLElement>): SubmitKeyEvent => {
    const target = event.target as HTMLElement;
    const submitKeyTarget: SubmitKeyTarget = {
        tagName: target.tagName,
        role: target.getAttribute("role"),
        inputType: (target instanceof HTMLInputElement) ? target.type : null,
        ariaExpanded: target.getAttribute("aria-expanded"),
        isContentEditable: target.isContentEditable
    };

    return {
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        repeat: event.repeat,
        isComposing: (event.nativeEvent.isComposing) || (event.keyCode === IME_KEY_CODE),
        defaultPrevented: event.defaultPrevented,
        targetInDialog: event.currentTarget.contains(target),
        target: submitKeyTarget
    };
};

const IME_KEY_CODE = 229;

// Decides what a Ctrl/Cmd + Enter keydown does to the dialog.
const decideByCtrlEnter = (event: SubmitKeyEvent): SubmitKeyDecision => {
    if ((isEnterInDialog(event) === false) || ((event.ctrlKey || event.metaKey) === false)) {
        return "pass";
    }

    // 開いたポップアップの Enter は、修飾キーの有無にかかわらず候補の確定である
    if (event.target.ariaExpanded === "true") {
        return "pass";
    }

    // 長押しの自動リピートで確定を繰り返さない。フォーカス中の要素にも渡さないよう、キーは消費する
    return event.repeat ? "swallow" : "submit";
};

// Decides what a plain Enter keydown does to the dialog.
const decideByEnter = (event: SubmitKeyEvent): SubmitKeyDecision => {
    if ((isEnterInDialog(event) === false) || event.ctrlKey || event.metaKey) {
        return "pass";
    }

    // Select や Autocomplete などが Enter を処理済みの場合は、その操作を優先する
    if (event.defaultPrevented) {
        return "pass";
    }

    // 長押しの自動リピートは、ダイアログを開いたキー操作の続きで意図せず確定してしまうのを防ぐ
    if (event.repeat) {
        return "pass";
    }

    // button など Enter で自身が動作する要素では、確定とクリックの二重実行になる
    if (handlesEnterItself(event.target)) {
        return "pass";
    }

    // 複数行入力の Enter は改行であり、開いたポップアップの Enter は候補の確定である
    return ((event.target.tagName !== "TEXTAREA") && (event.target.ariaExpanded !== "true")) ? "submit" : "pass";
};

// 入れ子のダイアログはポータル越しに親へイベントが伝播するため、DOM 上で自身の内側かを見る。
// IME の確定 Enter は確定操作ではないので、どちらの判定でも対象外にする。
const isEnterInDialog = (event: SubmitKeyEvent): boolean => {
    return (event.key === "Enter") && event.targetInDialog && (event.isComposing === false);
};

const handlesEnterItself = (target: SubmitKeyTarget): boolean => {
    if (target.isContentEditable || ENTER_HANDLING_TAGS.has(target.tagName)) {
        return true;
    }

    if ((target.role != null) && ENTER_HANDLING_ROLES.has(target.role)) {
        return true;
    }

    return (target.tagName === "INPUT") && (target.inputType != null) && BUTTON_INPUT_TYPES.has(target.inputType);
};

const ENTER_HANDLING_TAGS: ReadonlySet<string> = new Set([
    "BUTTON", "A", "SELECT", "SUMMARY", "TR", "TD", "TH"
]);

const ENTER_HANDLING_ROLES: ReadonlySet<string> = new Set([
    "button", "link", "tab", "menuitem", "option", "row", "gridcell", "treeitem"
]);

const BUTTON_INPUT_TYPES: ReadonlySet<string> = new Set([
    "button", "submit", "reset", "image", "file", "color"
]);

const DialogSubmitKey: DialogSubmitKey = { initHandleCtrlEnterCapture, initHandleEnter } as const;

export default DialogSubmitKey;
