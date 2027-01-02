import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import DisplayMessages from "~/components/i18n/DisplayMessages";
import { render } from "~/components/i18n/__tests__/render";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import { DEFAULT_LOCAL_SETTING, LocalSettingContext } from "~/context/LocalSettingContext";
import ControlPanel from "~/features/canvas/ControlPanel";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import ErdDocument from "~/models/ErdDocument";
import ErdSettingModel from "~/models/ErdSettingModel";

const renderPanel = () => {
    const erdDocument = ErdDocument.create({
        documentName: "test-document",
        erdSettingModel: ErdSettingModel.create("test-document"),
        databaseSettingModel: DatabaseSettingModel.create("postgres")
    });
    const documentsHolder = new ErdDocumentsHolder([erdDocument], 0, vi.fn());

    render(
        <ErdDocumentsHolderContext.Provider value={documentsHolder}>
            <LocalSettingContext.Provider
                value={{ localSetting: DEFAULT_LOCAL_SETTING, dispatchLocalSetting: vi.fn() }}>
                <ControlPanel erdExportable={true} />
            </LocalSettingContext.Provider>
        </ErdDocumentsHolderContext.Provider>
    );
};

describe("ControlPanel の日本語表示", () => {
    beforeEach(() => { DisplayMessages.activate("ja"); });
    afterEach(() => { DisplayMessages.activate("en"); });

    test("操作メニューに常に表示する名前は英語のままにする", () => {
        renderPanel();

        const buttonNames = ["Select", "Grab", "Table", "Relation", "Memo", "Undo", "Redo", "Export"];
        buttonNames.forEach(name => {
            expect(screen.getByRole("button", { name })).toHaveTextContent(name);
        });
        expect(screen.getByText("Shortcuts")).toBeInTheDocument();
        expect(screen.getByRole("combobox", { name: /Perspective/ })).toHaveTextContent("(Default)");
        expect(screen.getByRole("switch", { name: "Show half-bounded line" })).toBeInTheDocument();
    });

    test("Export メニューの項目は翻訳する", () => {
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: "Export" }));

        const menuItems = within(screen.getByRole("menu")).getAllByRole("menuitem");
        expect(menuItems.map(menuItem => menuItem.textContent)).toEqual([
            "DDL をエクスポート", "ER 図をエクスポート", "仕様書をエクスポート", "ERD ファイルに保存"
        ]);
    });
});
