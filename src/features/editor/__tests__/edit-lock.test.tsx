import React from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import sampleErd from "../../../../samples/sample-ec_mysql.erd?raw";
import { render } from "~/components/i18n/__tests__/render";
import download from "~/components/file-downloader";
import EditLockContext from "~/context/EditLockContext";
import EditModeContext from "~/context/EditModeContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import ColumnGroupView from "~/features/editor/ColumnGroupView";
import DbSchemaView from "~/features/editor/DbSchemaView";
import EditLockSettingView from "~/features/editor/EditLockSettingView";
import ExportDdlView from "~/features/editor/ExportDdlView";
import ImportFromDdlView from "~/features/editor/ImportFromDdlView";
import PerspectiveSettingView from "~/features/editor/PerspectiveSettingView";
import PerspectiveView from "~/features/editor/PerspectiveView";
import RelationEditView from "~/features/editor/RelationEditView";
import TableDdlTemplateView from "~/features/editor/TableDdlTemplateView";
import TableEditView from "~/features/editor/TableEditView";
import EditLockStatus from "~/models/EditLockStatus";
import { EditModeType } from "~/models/EditMode";
import ErdDocument from "~/models/ErdDocument";

vi.mock("~/components/file-downloader", () => { return { default: vi.fn() }; });

const ERD_DOCUMENT = ErdDocument.toObject(JSON.parse(sampleErd));
const handleClose = () => { /* 閉じる操作は検証対象外 */ };

beforeEach(() => { vi.mocked(download).mockClear(); });

const trackEditing = () => {
    return () => { /* 使わない */ };
};

const renderWith = (
    editLockStatus: EditLockStatus, initView: (documentsHolder: ErdDocumentsHolder) => React.ReactNode
) => {
    const updateDocument = vi.fn();
    // ロック判定を画面側だけで確かめるため、holder 自体は編集を受け付ける状態にしておく
    const documentsHolder = new ErdDocumentsHolder([ERD_DOCUMENT], 0, updateDocument);
    render(
        <EditLockContext.Provider
            value={{ editLockStatus, updateEditLock: () => { /* 使わない */ }, trackEditing }}>
            <EditModeContext.Provider value={{ editMode: EditModeType.SELECT, dispatchEditMode: () => { /* 使わない */ } }}>
                <ErdDocumentsHolderContext.Provider value={documentsHolder}>
                    {initView(documentsHolder)}
                </ErdDocumentsHolderContext.Provider>
            </EditModeContext.Provider>
        </EditLockContext.Provider>
    );

    return updateDocument;
};

const findEnabledInputs = (): string[] => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"));
    return inputs
        .filter(input => (input.getAttribute("aria-hidden") !== "true") && (input.disabled === false)
            && (input.readOnly === false))
        .map(input => input.outerHTML);
};

const tableView = ERD_DOCUMENT.getTableViewModels().find(view => (view.tableModel.physicalName === "user"))!;
const renderTableEditView = (editLockStatus: EditLockStatus) => {
    return renderWith(editLockStatus, () =>
        <TableEditView isOpen tableViewModel={tableView} onClose={handleClose} />);
};

const relationView = ERD_DOCUMENT.getRelationViewModels()[0];
const findTableModel = (tableId: string) => ERD_DOCUMENT.findTableViewModel(tableId)!.tableModel;

const DIALOGS: { name: string, view: React.ReactNode }[] = [
    { name: "TableEditView", view: <TableEditView isOpen tableViewModel={tableView} onClose={handleClose} /> },
    {
        name: "RelationEditView",
        view: <RelationEditView isOpen relationViewModel={relationView}
            parentTableModel={findTableModel(relationView.relationModel.parentTableModelId)}
            childTableModel={findTableModel(relationView.relationModel.childTableModelId)} onClose={handleClose} />
    },
    { name: "PerspectiveView", view: <PerspectiveView isOpen onClose={handleClose} /> },
    {
        name: "PerspectiveSettingView",
        view: <PerspectiveSettingView isOpen targetId={tableView.tableId} onClose={handleClose} />
    },
    { name: "DbSchemaView", view: <DbSchemaView isOpen onClose={handleClose} /> },
    { name: "TableDdlTemplateView", view: <TableDdlTemplateView isOpen onClose={handleClose} /> },
    { name: "ColumnGroupView", view: <ColumnGroupView isOpen viewMode="edit" onClose={handleClose} /> },
    { name: "ImportFromDdlView", view: <ImportFromDdlView isOpen onClose={handleClose} /> },
    { name: "EditLockSettingView", view: <EditLockSettingView isOpen onClose={handleClose} /> }
];

describe("ロック中のダイアログ", () => {
    test.each(DIALOGS)("$name は入力欄がすべて非活性で、Ctrl + Enter でも確定しない", ({ view }) => {
        const updateDocument = renderWith("locked", () => view);

        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter", ctrlKey: true });

        expect(findEnabledInputs()).toEqual([]);
        expect(screen.getByText(/Editing is locked/)).toBeInTheDocument();
        expect(updateDocument).not.toHaveBeenCalled();
    });

    test("解除中は案内を出さず、通常どおり確定できる", () => {
        const updateDocument = renderTableEditView("unlocked");

        fireEvent.change(screen.getByLabelText(/PhysicalName/), { target: { value: "renamed" } });
        fireEvent.click(screen.getByRole("button", { name: "OK" }));

        expect(screen.queryByText(/Editing is locked/)).toBeNull();
        expect(updateDocument).toHaveBeenCalledTimes(1);
    });

    test("カラムはキー操作でも並び替え・削除できないが、カラムダイアログは閲覧用に開ける", () => {
        renderTableEditView("locked");
        const listColumnRows = () => within(screen.getAllByRole("table")[0]).getAllByRole("row")
            .map(row => (row.textContent ?? "").replace("✔", ""));
        const rowsBefore = listColumnRows();
        const firstRow = within(screen.getAllByRole("table")[0]).getAllByRole("row")[1];

        fireEvent.keyDown(firstRow, { key: "ArrowDown", ctrlKey: true });
        fireEvent.keyDown(firstRow, { key: "Delete" });
        expect(listColumnRows()).toEqual(rowsBefore);
        expect(firstRow).toHaveAttribute("draggable", "false");

        fireEvent.doubleClick(firstRow);
        const searchButton = screen.getByTestId("SearchIcon").closest("button");
        expect(screen.getByText("Edit table column")).toBeInTheDocument();
        expect(searchButton).toBeDisabled();
        expect(findEnabledInputs()).toEqual([]);
    });
});

describe("ExportDdlView", () => {
    const exportWithChangedSetting = (editLockStatus: EditLockStatus) => {
        const updateDocument = renderWith(editLockStatus, documentsHolder =>
            <ExportDdlView documentsHolder={documentsHolder} isViewOpen onClose={handleClose} />);

        const [firstCheckbox] = screen.getAllByRole("checkbox");
        fireEvent.click(firstCheckbox);
        fireEvent.click(screen.getByRole("button", { name: /Export/ }));

        return updateDocument;
    };

    test("ロック中も DDL を出力できるが、設定は保存しない", () => {
        const updateDocument = exportWithChangedSetting("locked");

        expect(download).toHaveBeenCalledTimes(1);
        expect(updateDocument).not.toHaveBeenCalled();
    });

    test("ロックしていなければ設定も保存する", () => {
        const updateDocument = exportWithChangedSetting("off");

        expect(download).toHaveBeenCalledTimes(1);
        expect(updateDocument).toHaveBeenCalledTimes(1);
    });
});
