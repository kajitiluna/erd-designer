
/**
 * Tells whether a modal (dialog or MUI backdrop) is shown, so canvas shortcuts and wheel zoom stay inactive behind it.
 */
export const isModalOpen = () => {
    // ダイアログが表示されているときはキー操作を無視する
    // DOM 要素を直接みているため、MUI のバージョン変更時には修正が必要に可能性がある
    const dialogs = window.document.querySelectorAll('[role="dialog"]');
    const backdrops = window.document.querySelectorAll('.MuiBackdrop-root');

    return (dialogs.length > 0) || (backdrops.length > 0);
};

/**
 * テキスト入力可能な要素にフォーカスがあるかを判定する。
 * canvas 上のショートカットキー操作がテキスト入力を妨げないように制御するために使用する。
 */
export const isTextInputFocused = (): boolean => {
    const activeElement = window.document.activeElement;
    if (activeElement == null) {
        return false;
    }

    // スイッチやチェックボックスは操作後もフォーカスが残る。文字を受け取らないため、ショートカットを止める対象に含めない。
    if (activeElement instanceof HTMLInputElement) {
        return (NON_TEXT_INPUT_TYPES.has(activeElement.type) === false);
    }

    return (activeElement.tagName === "TEXTAREA");
};

const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set(["checkbox", "radio"]);
