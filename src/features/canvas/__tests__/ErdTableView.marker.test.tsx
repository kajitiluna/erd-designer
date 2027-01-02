import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { render } from "~/components/i18n/__tests__/render";
import ViewportContext, { CanvasViewport } from "~/context/ViewportContext";
import EditModeContext from "~/context/EditModeContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import { SelectEntityContext } from "~/context/SelectEntityContext";
import ErdTableView from "~/features/canvas/ErdTableView";
import ColorValue from "~/models/ColorValue";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";
import { EditModeType } from "~/models/EditMode";
import ErdDocument from "~/models/ErdDocument";
import ErdSettingModel from "~/models/ErdSettingModel";
import SelectState from "~/models/SelectState";
import TableViewModel from "~/models/TableViewModel";
import { findDatabaseColumns } from "~/models/database/columns";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import TableIndexModel, { IndexColumnModel } from "~/models/database/TableIndexModel";
import TableModel from "~/models/database/TableModel";
import TableUniqueKeysModel, { UniqueKeysColumnModel } from "~/models/database/TableUniqueKeysModel";

const [columnType] = findDatabaseColumns("postgres");
const columnIds = ["id", "code", "status"];

// 定義順をカラムの並びと変え、PK (id) はどちらのキーでも先頭にしない。
const tableModel = new TableModel({
    tableModelId: "table-1", physicalName: "users", logicalName: "",
    columnEntries: columnIds.map(columnId => { return { modelType: "single", columnModelId: columnId }; }),
    uniqueKeysModels: [new TableUniqueKeysModel({
        tableUniqueKeysModelId: "unique-1", physicalName: "uq_users",
        uniqueKeysColumnModels: ["code", "id"].map(columnModelId => {
            return new UniqueKeysColumnModel({ columnModelId, sortOrderType: "" });
        })
    })],
    tableIndexModels: [new TableIndexModel({
        tableIndexModelId: "index-1", physicalName: "ix_users",
        indexColumnModels: ["status", "code", "id"].map(columnModelId => new IndexColumnModel({ columnModelId }))
    })]
});
const tableView = new TableViewModel({
    tableModel, corner: { top: 0, left: 0 }, headerColor: { background: ColorValue.WHITE, foreground: ColorValue.BLACK }
});

const renderTable = (
    displayMarkerStyle: DisplayMarkerStyle, displayColumnStyle: DisplayColumnStyle,
    selectState: SelectState = SelectState.NONE
): HTMLElement => {
    const erdDocument = ErdDocument.create({
        documentName: "test-document",
        erdSettingModel: ErdSettingModel.create("test-document").update({ displayMarkerStyle, displayColumnStyle }),
        databaseSettingModel: DatabaseSettingModel.create("postgres"),
        tableViewModels: [tableView],
        columnModels: columnIds.map(columnId => {
            return new SimpleColumnModel({
                columnModelId: columnId, columnShareModelId: `share-${columnId}`, primaryKey: (columnId === "id")
            });
        }),
        columnShareModels: columnIds.map(columnId => {
            return new ColumnShareModel({
                columnShareModelId: `share-${columnId}`, physicalName: columnId, logicalName: "", columnType
            });
        })
    });
    const viewport = {
        isMounted: () => true,
        toPhysicalPosition: (position: { x: number, y: number }) => position,
        getLogicalPosition: () => { return { x: 0, y: 0 }; },
        ensureVisible: vi.fn()
    } as unknown as CanvasViewport;

    const { container } = render(
        <ErdDocumentsHolderContext.Provider value={new ErdDocumentsHolder([erdDocument], 0, vi.fn())}>
            <EditModeContext.Provider value={{ editMode: EditModeType.SELECT, dispatchEditMode: vi.fn() }}>
                <SelectEntityContext.Provider value={{ selectState, dispatchSelectAction: vi.fn() }}>
                    <ViewportContext.Provider value={{ viewport, scaleState: { scale: 1, phase: "idle" } }}>
                        <ErdTableView tableView={tableView} onEditAction={vi.fn()} onDragAction={vi.fn()} />
                    </ViewportContext.Provider>
                </SelectEntityContext.Provider>
            </EditModeContext.Provider>
        </ErdDocumentsHolderContext.Provider>
    );

    return container;
};

const MARKER_CELL_START = 5;

const toMarkers = (element: HTMLElement): Record<string, string[]> => {
    const rows = Array.from(element.querySelectorAll<HTMLTableRowElement>("tr[data-column-id]"));
    const entries = rows.map(row => {
        const markerCells = Array.from(row.cells).slice(MARKER_CELL_START);
        return [row.dataset.columnId, markerCells.map(cell => cell.textContent)];
    });
    return Object.fromEntries(entries);
};

const NUMBERED_MARKERS = { id: ["+2", "*3"], code: ["+1", "*2"], status: ["", "*1"] };

describe("ErdTableView のキーマーカー", () => {
    test("numbered は定義順の番号を付ける", () => {
        const container = renderTable(DisplayMarkerStyle.NUMBERED, DisplayColumnStyle.ALL);

        expect(toMarkers(container)).toEqual(NUMBERED_MARKERS);
    });

    test("mark は記号だけを表示する", () => {
        const container = renderTable(DisplayMarkerStyle.MARK, DisplayColumnStyle.ALL);

        expect(toMarkers(container)).toEqual({ id: ["+", "*"], code: ["+", "*"], status: ["", "*"] });
    });

    test("none はマーカー列ごと表示しない", () => {
        const container = renderTable(DisplayMarkerStyle.NONE, DisplayColumnStyle.ALL);

        expect(toMarkers(container)).toEqual({ id: [], code: [], status: [] });
    });

    test("一部のカラムだけを表示しても、番号は非表示のカラムを含めて数える", () => {
        const container = renderTable(DisplayMarkerStyle.NUMBERED, DisplayColumnStyle.ONLY_PK);

        expect(toMarkers(container)).toEqual({ id: ["+2", "*3"] });
    });

    test.each([DisplayMarkerStyle.MARK, DisplayMarkerStyle.NONE])(
        "設定が $key でもツールチップは連番を付ける", async (markerStyle) => {
            const selectState = { ...SelectState.NONE, status: "selected" as const, tableIds: new Set(["table-1"]) };
            const container = renderTable(markerStyle, DisplayColumnStyle.NONE, selectState);

            const tableElement = container.querySelector<HTMLElement>("#table-1");
            tableElement?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
            const tooltip = await screen.findByRole("tooltip");

            expect(toMarkers(tooltip)).toEqual(NUMBERED_MARKERS);
        }
    );
});
