import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { render } from "~/components/i18n/__tests__/render";
import EditLockContext from "~/context/EditLockContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import TitlePanel from "~/features/canvas/TitlePanel";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";
import EditLockStatus from "~/models/EditLockStatus";
import ErdDocument from "~/models/ErdDocument";
import ErdSettingModel from "~/models/ErdSettingModel";

const trackEditing = () => {
    return () => { /* 使わない */ };
};

const openDisplayStyle = (
    displayColumnStyle: DisplayColumnStyle, displayMarkerStyle: DisplayMarkerStyle = DisplayMarkerStyle.NUMBERED,
    editLockStatus: EditLockStatus = "off"
) => {
    const erdDocument = ErdDocument.create({
        documentName: "test-document",
        erdSettingModel: ErdSettingModel.create("test-document").update({ displayColumnStyle, displayMarkerStyle }),
        databaseSettingModel: DatabaseSettingModel.create("postgres")
    });
    const documentsHolder = new ErdDocumentsHolder([erdDocument], 0, vi.fn());
    const updateErdSetting = vi.spyOn(documentsHolder, "updateErdSetting");

    render(
        <EditLockContext.Provider
            value={{ editLockStatus, updateEditLock: () => { /* 使わない */ }, trackEditing }}>
            <ErdDocumentsHolderContext.Provider value={documentsHolder}>
                <TitlePanel />
            </ErdDocumentsHolderContext.Provider>
        </EditLockContext.Provider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Preferences" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Display Style" }));

    const markerRow = screen.getByText("UniqueKey / Index :").parentElement as HTMLElement;
    const markerSelect = markerRow.querySelector<HTMLElement>("[role='combobox']") as HTMLElement;
    return { markerSelect, updateErdSetting };
};

describe("TitlePanel の UniqueKey / Index 設定", () => {
    test.each(DisplayColumnStyle.values())("Show Columns が $key のとき、none の場合だけ非活性にする", (style) => {
        const { markerSelect } = openDisplayStyle(style);

        const disabled = (markerSelect.getAttribute("aria-disabled") === "true");
        expect(disabled).toBe(style.equals(DisplayColumnStyle.NONE));
    });

    test.each(["off", "locked", "unlocked"] as const)("編集ロックが %s のとき、locked の場合だけ非活性にする", (status) => {
        const { markerSelect } = openDisplayStyle(DisplayColumnStyle.ALL, DisplayMarkerStyle.NUMBERED, status);

        const disabled = (markerSelect.getAttribute("aria-disabled") === "true");
        expect(disabled).toBe(status === "locked");
    });

    test("選択肢には、実際に表示されるマーカーをコード表示の見本で添える", () => {
        const { markerSelect } = openDisplayStyle(DisplayColumnStyle.ALL);

        fireEvent.mouseDown(markerSelect);
        const samples = screen.getAllByRole("option").map(option => {
            return Array.from(option.querySelectorAll("code")).map(code => code.textContent);
        });

        expect(samples).toEqual([["+", "*"], ["+1", "*1"], []]);
    });

    test.each([
        { markerStyle: DisplayMarkerStyle.MARK, label: "Mark + *" },
        { markerStyle: DisplayMarkerStyle.NUMBERED, label: "Numbered +1 *1" },
        { markerStyle: DisplayMarkerStyle.NONE, label: "Hidden" }
    ])("No Columns でも選択値 $label を表示したまま非活性にする", ({ markerStyle, label }) => {
        const { markerSelect } = openDisplayStyle(DisplayColumnStyle.NONE, markerStyle);

        expect(markerSelect.textContent).toBe(label);
        expect(markerSelect.getAttribute("aria-disabled")).toBe("true");
    });

    test("選択したスタイルを保存する", () => {
        const { markerSelect, updateErdSetting } = openDisplayStyle(DisplayColumnStyle.PK_OR_FK);

        fireEvent.mouseDown(markerSelect);
        fireEvent.click(screen.getByRole("option", { name: "Hidden" }));

        const [nextSetting] = updateErdSetting.mock.calls[0];
        expect(nextSetting.displayMarkerStyle).toBe(DisplayMarkerStyle.NONE);
    });
});
