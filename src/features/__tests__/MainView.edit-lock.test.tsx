import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { render } from "~/components/i18n/__tests__/render";
import { EXTERNAL_DOCUMENT_CHANGED_EVENT } from "~/components/constant";
import MainView from "~/features/MainView";
import ColorValue from "~/models/ColorValue";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import ErdDocument from "~/models/ErdDocument";
import ErdSettingModel from "~/models/ErdSettingModel";
import MemoViewModel from "~/models/MemoViewModel";
import RectangleViewModel from "~/models/RectangleViewModel";

// jsdom には ResizeObserver が無い。サイズ変化は検証対象外のため、何もしない実装に差し替える。
class ResizeObserverStub {
    public observe() { /* do nothing */ }
    public unobserve() { /* do nothing */ }
    public disconnect() { /* do nothing */ }
}

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

const renderMainView = () => {
    const rectangle = new RectangleViewModel({ positionX: 0, positionY: 0, width: 200, height: 100 });
    const memo = MemoViewModel.create(rectangle, { background: ColorValue.WHITE, foreground: ColorValue.BLACK }, 10)
        .updateMemo("before memo");
    const erdDocument = ErdDocument.create({
        documentName: "test-document",
        erdSettingModel: ErdSettingModel.create("test-document"),
        databaseSettingModel: DatabaseSettingModel.create("postgres")
    }).addMemo(memo);
    const onSave = vi.fn<(updating: ErdDocument, loggingMessage: string) => void>();

    render(<MainView erdDocument={erdDocument} onSave={onSave} />);

    return { erdDocument, onSave };
};

const turnOnEditLockExternally = (erdDocument: ErdDocument) => {
    const nextSetting = erdDocument.erdSettingModel.update({ editLockEnabled: true });
    const detail = { erdDocument: erdDocument.updateErdSetting(nextSetting) };

    act(() => {
        window.dispatchEvent(new CustomEvent(EXTERNAL_DOCUMENT_CHANGED_EVENT, { detail }));
    });
};

// ダイアログ表示中は背後の要素が aria-hidden になるため、hidden も含めて探す
const findLockSwitch = () => screen.getByRole("switch", { name: "Allow editing", hidden: true });

const lastSavedDocument = (onSave: ReturnType<typeof renderMainView>["onSave"]): ErdDocument => {
    return onSave.mock.calls[onSave.mock.calls.length - 1][0];
};

const openPreference = (menuName: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Preferences" }));
    fireEvent.click(screen.getByRole("menuitem", { name: menuName }));
};

describe("MainView の外部からの編集ロック", () => {
    test("編集していなければ locked になる", () => {
        const { erdDocument } = renderMainView();

        turnOnEditLockExternally(erdDocument);

        expect(findLockSwitch()).not.toBeChecked();
    });

    test("メモ入力中は unlocked になり、入力中の文章を保存できる", () => {
        const { erdDocument, onSave } = renderMainView();
        fireEvent.doubleClick(screen.getByText("before memo"));
        const textArea = document.querySelector("textarea") as HTMLTextAreaElement;
        fireEvent.change(textArea, { target: { value: "typing memo" } });

        turnOnEditLockExternally(erdDocument);

        expect(findLockSwitch()).toBeChecked();
        expect(textArea).toBeInTheDocument();
        expect(textArea).toHaveValue("typing memo");

        act(() => { textArea.blur(); });

        expect(lastSavedDocument(onSave).getMemoViewModels().frontMemos[0].memo).toBe("typing memo");
        expect(findLockSwitch()).toBeChecked();
    });

    test("タイトル入力中は unlocked になり、入力中のタイトルを保存できる", () => {
        const { erdDocument, onSave } = renderMainView();
        const titleInput = screen.getByDisplayValue("test-document");
        act(() => { titleInput.focus(); });
        fireEvent.change(titleInput, { target: { value: "typing title" } });

        turnOnEditLockExternally(erdDocument);

        expect(findLockSwitch()).toBeChecked();
        expect(titleInput).toHaveValue("typing title");

        act(() => { titleInput.blur(); });

        expect(lastSavedDocument(onSave).documentName).toBe("typing title");
    });

    test("設定ダイアログ表示中は unlocked になり、閉じた後も維持される", () => {
        const { erdDocument } = renderMainView();
        openPreference("DDL Templates");

        turnOnEditLockExternally(erdDocument);

        expect(findLockSwitch()).toBeChecked();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        expect(findLockSwitch()).toBeChecked();
    });

    test("Edit Lock 設定ダイアログ表示中は locked になる", () => {
        const { erdDocument } = renderMainView();
        openPreference("Edit Lock");

        turnOnEditLockExternally(erdDocument);

        expect(findLockSwitch()).not.toBeChecked();
    });

    test("Edit Lock 設定ダイアログから自分で on にすると locked になる", () => {
        renderMainView();
        openPreference("Edit Lock");

        fireEvent.click(screen.getByRole("radio", { name: "On" }));
        fireEvent.click(screen.getByRole("button", { name: "OK" }));

        expect(findLockSwitch()).not.toBeChecked();
    });
});
