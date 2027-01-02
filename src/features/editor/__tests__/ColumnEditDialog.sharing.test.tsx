import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { render } from "~/components/i18n/__tests__/render";
import { ColumnShareModelStorageContext } from "~/context/ColumnShareModelStorageContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import ColumnEditDialog from "~/features/editor/ColumnEditDialog";
import type { ColumnWrapModel } from "~/features/editor/support";
import ColorValue from "~/models/ColorValue";
import ColumnModelStorage from "~/models/ColumnModelStorage";
import ColumnShareModelStorage from "~/models/ColumnShareModelStorage";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import ErdDocument from "~/models/ErdDocument";
import TableViewModel from "~/models/TableViewModel";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import TableModel from "~/models/database/TableModel";

const DATABASE_SETTING = DatabaseSettingModel.create("mysql");
const findType = (typeName: string) => {
    return DATABASE_SETTING.columnTypes.find(columnType => (columnType.name.toLowerCase() === typeName))!;
};

const USER_ID = new ColumnShareModel({
    columnShareModelId: "share-user-id", physicalName: "user_id", logicalName: "User ID",
    columnType: findType("int"), description: "Identifies a user"
});

const initTableView = (tableName: string, columnModelId: string) => {
    const tableModel = new TableModel({
        tableModelId: `table-${tableName}`, physicalName: tableName,
        columnEntries: [{ modelType: "single", columnModelId }]
    });
    return new TableViewModel({
        tableModel, corner: { top: 0, left: 0 },
        headerColor: { background: ColorValue.WHITE, foreground: ColorValue.BLACK }
    });
};

const COLUMN_IN_USER = new SimpleColumnModel({ columnModelId: "column-user", columnShareModelId: "share-user-id" });
const COLUMN_IN_POST = new SimpleColumnModel({ columnModelId: "column-post", columnShareModelId: "share-user-id" });

const initDocument = (tableNames: ("user" | "post")[]) => {
    return ErdDocument.create({
        documentName: "test", databaseSettingModel: DATABASE_SETTING,
        tableViewModels: tableNames.map(tableName => initTableView(tableName, `column-${tableName}`)),
        columnModels: [COLUMN_IN_USER, COLUMN_IN_POST], columnShareModels: [USER_ID]
    });
};

const renderDialog = (
    columnModel: SimpleColumnModel, erdDocument: ErdDocument = initDocument(["user", "post"]),
    columnShareStorage: ColumnShareModelStorage = erdDocument.getColumnShareModelStorage(),
    editingTableModelId?: string
) => {
    const updateShareStorage = vi.fn<(storage: ColumnShareModelStorage) => void>();
    const updateWrapModels = vi.fn<(update: (previous: ColumnWrapModel[]) => ColumnWrapModel[]) => void>();
    const handleClose = vi.fn();
    render(
        <ErdDocumentsHolderContext.Provider value={new ErdDocumentsHolder([erdDocument], 0, vi.fn())}>
            <ColumnShareModelStorageContext.Provider value={{
                editingTableModelId, columnShareStorage, updateShareStorage,
                columnStorage: ColumnModelStorage.create(), updateColumnStorage: vi.fn()
            }}>
                <ColumnEditDialog isOpen columnModel={columnModel} availableKeyConstraints
                    isEditableColumnType={() => true} onUpdateWrapColumnModels={updateWrapModels}
                    onUpdateCheckExpression={vi.fn()} onClose={handleClose} />
            </ColumnShareModelStorageContext.Provider>
        </ErdDocumentsHolderContext.Provider>
    );

    const findRegistered = () => {
        const [registered] = updateWrapModels.mock.calls[0][0]([]);
        return (registered as Extract<ColumnWrapModel, { modelType: "single" }>).columnModel;
    };
    return { updateShareStorage, updateWrapModels, handleClose, findRegistered };
};

// role での検索はダイアログ全体の可視判定を伴い遅いため、入力はラベルで引く。必須印の有無で Override Names 側と区別する。
const findPhysicalNameInput = () => screen.getByLabelText(/^Physical Name\s\*/);

const fillColumn = (physicalName: string, typeName: string) => {
    fireEvent.change(findPhysicalNameInput(), { target: { value: physicalName } });
    const typeInput = screen.getByLabelText(/^Column Type/, { selector: "input" });
    fireEvent.change(typeInput, { target: { value: typeName } });
    fireEvent.click(within(screen.getByRole("listbox")).getByText(new RegExp(`^${typeName}$`, "i")));
};

const clickButton = (name: string) => { fireEvent.click(screen.getByText(name, { selector: "button" })); };
const findConfirmTitle = () => screen.queryByText("Use the existing column definition?");
const NEW_COLUMN = new SimpleColumnModel({ columnModelId: "column-new", columnShareModelId: "" });

describe("同一定義の確認", () => {
    test("物理名と型が同じなら登録前に確認し、使用中のテーブルを示す", () => {
        const { updateWrapModels } = renderDialog(NEW_COLUMN);

        fillColumn("user_id", "int");
        clickButton("OK");

        expect(findConfirmTitle()).not.toBeNull();
        expect(screen.getByText("Used in: user, post")).toBeInTheDocument();
        expect(updateWrapModels).not.toHaveBeenCalled();
    });

    test("共有を選ぶと既存の定義に関連付け、制約の入力は保持する", () => {
        const { updateShareStorage, handleClose, findRegistered } = renderDialog(NEW_COLUMN);

        fireEvent.click(screen.getByLabelText("Not Null"));
        fillColumn("user_id", "int");
        clickButton("OK");
        clickButton("Use shared definition");

        expect(findRegistered().columnShareModelId).toBe("share-user-id");
        expect(findRegistered().notNull).toBe(true);
        expect(updateShareStorage.mock.calls[0][0].getColumnShareModels()).toEqual([USER_ID]);
        expect(handleClose).toHaveBeenCalledTimes(1);
    });

    test("別に登録を選ぶと新しい定義を追加する", () => {
        const { updateShareStorage, findRegistered } = renderDialog(NEW_COLUMN);

        fillColumn("user_id", "int");
        clickButton("OK");
        clickButton("Register separately");

        expect(findRegistered().columnShareModelId).not.toBe("share-user-id");
        expect(updateShareStorage.mock.calls[0][0].getColumnShareModels()).toHaveLength(2);
    });

    test("キャンセルすると入力を保ったまま編集に戻る", async () => {
        const { updateWrapModels, handleClose } = renderDialog(NEW_COLUMN);

        fillColumn("user_id", "int");
        clickButton("OK");
        const confirmDialog = findConfirmTitle()!.closest<HTMLElement>("[role=dialog]")!;
        fireEvent.click(within(confirmDialog).getByText("Cancel"));

        expect(findConfirmTitle()).toBeNull();
        expect(findPhysicalNameInput()).toHaveValue("user_id");
        expect(updateWrapModels).not.toHaveBeenCalled();
        expect(handleClose).not.toHaveBeenCalled();
    });

    test("失われる入力があれば項目名を知らせる", () => {
        renderDialog(NEW_COLUMN);

        fillColumn("user_id", "int");
        fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Another" } });
        clickButton("OK");

        expect(screen.getByText(/values you entered for Description are/)).toBeInTheDocument();
    });

    test.each([["user_id", "bigint"], ["author_id", "int"]])("%s %s は定義が異なるため確認しない", (name, typeName) => {
        const { handleClose } = renderDialog(NEW_COLUMN);

        fillColumn(name, typeName);
        clickButton("OK");

        expect(findConfirmTitle()).toBeNull();
        expect(handleClose).toHaveBeenCalledTimes(1);
    });

    test("Unlink した元の定義は勧めない", () => {
        const { findRegistered } = renderDialog(COLUMN_IN_POST);

        fireEvent.click(screen.getByTestId("CancelIcon"));
        clickButton("Unlink");
        clickButton("OK");

        expect(findConfirmTitle()).toBeNull();
        expect(findRegistered().columnShareModelId).not.toBe("share-user-id");
    });

    test("図に保存されていない定義は勧めない", () => {
        const emptyDocument = ErdDocument.create({ documentName: "test", databaseSettingModel: DATABASE_SETTING });
        const { handleClose } = renderDialog(NEW_COLUMN, emptyDocument, ColumnShareModelStorage.create([USER_ID]));

        fillColumn("user_id", "int");
        clickButton("OK");

        expect(findConfirmTitle()).toBeNull();
        expect(handleClose).toHaveBeenCalledTimes(1);
    });
});

describe("共有定義の案内", () => {
    const renderInTable = (tableName: string, columnModel: SimpleColumnModel, erdDocument: ErdDocument) => {
        renderDialog(columnModel, erdDocument, erdDocument.getColumnShareModelStorage(), `table-${tableName}`);
    };

    test("編集中のテーブルを除いた、他の利用テーブル数を示す", () => {
        renderInTable("post", COLUMN_IN_POST, initDocument(["user", "post"]));

        expect(screen.getByText("Other tables using this definition: 1")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Change" })).toBeEnabled();
    });

    test("関連付けが未保存のテーブルでも、利用中のテーブルが 1 つあれば示す", () => {
        const linkedColumn = new SimpleColumnModel({ columnModelId: "column-new", columnShareModelId: "share-user-id" });
        renderInTable("order", linkedColumn, initDocument(["user"]));

        expect(screen.getByText("Other tables using this definition: 1")).toBeInTheDocument();
    });

    test("カラムグループの編集中は、利用中のテーブルをすべて数える", () => {
        renderDialog(COLUMN_IN_POST);

        expect(screen.getByText("Other tables using this definition: 2")).toBeInTheDocument();
    });

    test("編集中のテーブルだけが使っているなら示さない", () => {
        renderInTable("user", COLUMN_IN_USER, initDocument(["user"]));

        expect(screen.queryByText(/Other tables using/)).toBeNull();
    });

    test("再利用できる定義が無ければボタンを無効にする", () => {
        const emptyDocument = ErdDocument.create({ documentName: "test", databaseSettingModel: DATABASE_SETTING });
        renderDialog(NEW_COLUMN, emptyDocument);

        expect(screen.getByRole("button", { name: "Reuse existing column" })).toBeDisabled();
    });
});
