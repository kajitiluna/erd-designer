import type React from "react";
import { describe, expect, test, vi } from "vitest";

import DialogSubmitKey from "~/components/keyboard/DialogSubmitKey";

type ElementSpec = {
    tagName: string,
    inputType?: string,
    role?: string,
    ariaExpanded?: string,
    isContentEditable?: boolean
};

type KeyOverride = {
    key?: string,
    ctrlKey?: boolean,
    metaKey?: boolean,
    repeat?: boolean,
    isComposing?: boolean,
    defaultPrevented?: boolean,
    targetInDialog?: boolean
};

type HandlerFactory = (onSubmitRequest: () => void) => (event: React.KeyboardEvent<HTMLElement>) => void;

const TEXT_INPUT: ElementSpec = { tagName: "INPUT", inputType: "text" };

const ENTER_HANDLING_ELEMENTS: ElementSpec[] = [
    { tagName: "BUTTON" },
    { tagName: "A" },
    { tagName: "TR" },
    { tagName: "DIV", role: "tab" },
    { tagName: "DIV", role: "button" },
    { tagName: "INPUT", inputType: "submit" },
    { tagName: "DIV", isContentEditable: true }
];

const submitsByEnter = (spec: ElementSpec, override: KeyOverride = {}): boolean => {
    return submits(DialogSubmitKey.initHandleEnter, spec, override);
};

const submitsByCtrlEnter = (spec: ElementSpec, override: KeyOverride = {}): boolean => {
    return submits(DialogSubmitKey.initHandleCtrlEnterCapture, spec, override);
};

const submits = (initHandler: HandlerFactory, spec: ElementSpec, override: KeyOverride): boolean => {
    return dispatch(initHandler, spec, override).submitted;
};

type DispatchResult = { submitted: boolean, defaultPrevented: boolean, propagationStopped: boolean };

const dispatch = (initHandler: HandlerFactory, spec: ElementSpec, override: KeyOverride): DispatchResult => {
    const target = initElement(spec);
    const dialog = document.createElement("div");
    if (override.targetInDialog !== false) {
        dialog.appendChild(target);
    }

    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const event = {
        key: override.key ?? "Enter",
        ctrlKey: override.ctrlKey ?? false,
        metaKey: override.metaKey ?? false,
        repeat: override.repeat ?? false,
        defaultPrevented: override.defaultPrevented ?? false,
        keyCode: 13,
        nativeEvent: { isComposing: override.isComposing ?? false },
        target: target,
        currentTarget: dialog,
        preventDefault,
        stopPropagation
    } as unknown as React.KeyboardEvent<HTMLElement>;

    const onSubmitRequest = vi.fn();
    const handleKeyDown = initHandler(onSubmitRequest);
    handleKeyDown(event);
    return {
        submitted: (onSubmitRequest.mock.calls.length > 0),
        defaultPrevented: (preventDefault.mock.calls.length > 0),
        propagationStopped: (stopPropagation.mock.calls.length > 0)
    };
};

const initElement = (spec: ElementSpec): HTMLElement => {
    const element = document.createElement(spec.tagName);
    if (spec.inputType != null) {
        element.setAttribute("type", spec.inputType);
    }
    if (spec.role != null) {
        element.setAttribute("role", spec.role);
    }
    if (spec.ariaExpanded != null) {
        element.setAttribute("aria-expanded", spec.ariaExpanded);
    }

    // jsdom は isContentEditable を実装していないため、値を直接与える
    Object.defineProperty(element, "isContentEditable", { value: spec.isContentEditable === true });
    return element;
};

describe("DialogSubmitKey.initHandleEnter", () => {
    test("通常の入力欄での Enter は確定する", () => {
        expect(submitsByEnter(TEXT_INPUT)).toBe(true);
    });

    test("Enter 以外のキーは確定しない", () => {
        expect(submitsByEnter(TEXT_INPUT, { key: "Escape" })).toBe(false);
        expect(submitsByEnter(TEXT_INPUT, { key: "a" })).toBe(false);
    });

    test("Ctrl/Cmd 付きの Enter は扱わない", () => {
        expect(submitsByEnter(TEXT_INPUT, { ctrlKey: true })).toBe(false);
        expect(submitsByEnter(TEXT_INPUT, { metaKey: true })).toBe(false);
    });

    test("チェックボックスでの Enter は確定する", () => {
        expect(submitsByEnter({ tagName: "INPUT", inputType: "checkbox" })).toBe(true);
    });

    test("IME 変換中の Enter は確定しない", () => {
        expect(submitsByEnter(TEXT_INPUT, { isComposing: true })).toBe(false);
    });

    test("複数行入力での Enter は確定しない", () => {
        expect(submitsByEnter({ tagName: "TEXTAREA" })).toBe(false);
    });

    test("自身で Enter を処理する要素では確定しない", () => {
        ENTER_HANDLING_ELEMENTS.forEach(target => {
            expect(submitsByEnter(target)).toBe(false);
        });
    });

    test("ポップアップが開いているコンボボックスの Enter は確定しない", () => {
        const expandedCombobox = { ...TEXT_INPUT, role: "combobox", ariaExpanded: "true" };
        const closedCombobox = { ...TEXT_INPUT, role: "combobox", ariaExpanded: "false" };

        expect(submitsByEnter(expandedCombobox)).toBe(false);
        expect(submitsByEnter(closedCombobox)).toBe(true);
    });

    test("既に処理済み (defaultPrevented) の Enter は確定しない", () => {
        expect(submitsByEnter(TEXT_INPUT, { defaultPrevented: true })).toBe(false);
    });

    test("ダイアログ外 (ポータル越しの別ダイアログ) のイベントは確定しない", () => {
        expect(submitsByEnter(TEXT_INPUT, { targetInDialog: false })).toBe(false);
    });

    test("長押しの自動リピートは Enter では確定しない", () => {
        expect(submitsByEnter(TEXT_INPUT, { repeat: true })).toBe(false);
    });
});

describe("DialogSubmitKey.initHandleCtrlEnterCapture", () => {
    test("Ctrl/Cmd + Enter は確定し、修飾キーのない Enter は扱わない", () => {
        expect(submitsByCtrlEnter(TEXT_INPUT, { ctrlKey: true })).toBe(true);
        expect(submitsByCtrlEnter(TEXT_INPUT, { metaKey: true })).toBe(true);
        expect(submitsByCtrlEnter(TEXT_INPUT)).toBe(false);
    });

    test("複数行入力や自身で Enter を処理する要素でも確定する", () => {
        const targets = [{ tagName: "TEXTAREA" }, ...ENTER_HANDLING_ELEMENTS];

        targets.forEach(target => {
            expect(submitsByCtrlEnter(target, { ctrlKey: true })).toBe(true);
        });
    });

    test("長押しの自動リピートでは確定せず、キーは消費する", () => {
        const result = dispatch(
            DialogSubmitKey.initHandleCtrlEnterCapture, TEXT_INPUT, { ctrlKey: true, repeat: true }
        );

        expect(result).toEqual({ submitted: false, defaultPrevented: true, propagationStopped: true });
    });

    test("IME 変換中は確定しない", () => {
        expect(submitsByCtrlEnter(TEXT_INPUT, { ctrlKey: true, isComposing: true })).toBe(false);
    });

    test("ポップアップが開いているコンボボックスでは確定しない", () => {
        const expandedCombobox = { ...TEXT_INPUT, role: "combobox", ariaExpanded: "true" };

        expect(submitsByCtrlEnter(expandedCombobox, { ctrlKey: true })).toBe(false);
    });

    test("ダイアログ外 (ポータル越しの別ダイアログ) のイベントは確定しない", () => {
        expect(submitsByCtrlEnter(TEXT_INPUT, { ctrlKey: true, targetInDialog: false })).toBe(false);
    });
});
