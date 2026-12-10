import type { Locator, Page } from "playwright";

import CaptureSupport from "./support.ts";

export type ColumnSpec = {
    physicalName: string,
    columnType: string,
    precision?: string,
    primaryKey?: boolean,
    notNull?: boolean,
    unique?: boolean,
    defaultValue?: string
};

type DiagramFlows = {
    /** Selects the Table mode and clicks the canvas at (x, y); returns the opened table edit dialog. */
    openNewTableDialog: (page: Page, x: number, y: number) => Promise<Locator>,
    /** Fills physical and logical table names with the same value. */
    fillTableName: (tableDialog: Locator, tableName: string) => Promise<void>,
    /** Clicks "Add column" in `ownerDialog` and returns the opened column dialog (not yet filled). */
    openColumnDialog: (page: Page, ownerDialog: Locator, dialogTitle?: string) => Promise<Locator>,
    /** Fills an opened column dialog from `spec`, leaving it open. */
    fillColumnDialog: (page: Page, columnDialog: Locator, spec: ColumnSpec) => Promise<void>,
    /** Opens the column dialog in `ownerDialog`, fills it and confirms it. */
    addColumn: (page: Page, ownerDialog: Locator, spec: ColumnSpec, dialogTitle?: string) => Promise<void>,
    /** Adds the six columns of the Quick Start `user` table to an opened table dialog. */
    addUserTableColumns: (page: Page, tableDialog: Locator) => Promise<void>,
    /** Draws the `user` table of the Quick Start (six columns) at (x, y). */
    drawUserTable: (page: Page, x: number, y: number) => Promise<void>,
    /** Clicks OK of the dialog and waits until it is gone. */
    confirmDialog: (dialog: Locator) => Promise<void>,
    /** Drags from the parent table to the child table in the Relation mode; returns the relation edit dialog. */
    openNewRelationDialog: (page: Page, parentTableName: string, childTableName: string) => Promise<Locator>
};

const USER_TABLE_COLUMNS: readonly ColumnSpec[] = [
    { physicalName: "user_id", columnType: "integer", primaryKey: true },
    { physicalName: "username", columnType: "varchar (n)", precision: "50", notNull: true, unique: true },
    { physicalName: "email", columnType: "varchar (n)", precision: "255", notNull: true, unique: true },
    { physicalName: "password_hash", columnType: "text", notNull: true },
    {
        physicalName: "created_at", columnType: "timestamp with time zone", notNull: true,
        defaultValue: "CURRENT_TIMESTAMP"
    },
    {
        physicalName: "updated_at", columnType: "timestamp with time zone", notNull: true,
        defaultValue: "CURRENT_TIMESTAMP"
    }
];

const openNewTableDialog = async (page: Page, x: number, y: number): Promise<Locator> => {
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.mouse.click(x, y);

    const tableDialog = CaptureSupport.findDialog(page, "Edit Table");
    await tableDialog.waitFor();
    return tableDialog;
};

const fillTableName = async (tableDialog: Locator, tableName: string): Promise<void> => {
    await tableDialog.getByLabel("PhysicalName").fill(tableName);
    await tableDialog.getByLabel("LogicalName").fill(tableName);
};

const openColumnDialog = async (
    page: Page, ownerDialog: Locator, dialogTitle: string = "Edit table column"
): Promise<Locator> => {
    await ownerDialog.getByRole("button", { name: "Add column", exact: true }).click();

    const columnDialog = CaptureSupport.findDialog(page, dialogTitle);
    await columnDialog.waitFor();
    return columnDialog;
};

const fillColumnDialog = async (page: Page, columnDialog: Locator, spec: ColumnSpec): Promise<void> => {
    // 折りたたまれた Override Names 内にも同名の入力があるため、role で可視の入力に絞る
    await columnDialog.getByRole("textbox", { name: "Physical Name" }).fill(spec.physicalName);
    await columnDialog.getByRole("textbox", { name: "Logical Name" }).fill(spec.physicalName);
    await columnDialog.getByRole("combobox", { name: "Column Type" }).fill(spec.columnType);
    await page.getByRole("option", { name: toExactIgnoreCase(spec.columnType) }).click();

    if (spec.precision != null) {
        await columnDialog.getByLabel("Precision").fill(spec.precision);
    }
    if (spec.primaryKey === true) {
        await columnDialog.getByRole("checkbox", { name: "Primary Key" }).check();
    }
    if (spec.notNull === true) {
        await columnDialog.getByRole("checkbox", { name: "Not Null" }).check();
    }
    if (spec.unique === true) {
        await columnDialog.getByRole("checkbox", { name: "Unique" }).check();
    }
    if (spec.defaultValue != null) {
        const defaultValueInput = columnDialog.getByLabel("Default Value");
        await defaultValueInput.fill(spec.defaultValue);
        // 候補の一覧が OK ボタンを覆うため、フォーカスを外して閉じる
        await defaultValueInput.press("Tab");
    }
};

// 型名の大文字小文字はデータベースごとに異なるため、完全一致で大小を無視する
const toExactIgnoreCase = (text: string): RegExp => {
    const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped}$`, "i");
};

const addColumn = async (
    page: Page, ownerDialog: Locator, spec: ColumnSpec, dialogTitle?: string
): Promise<void> => {
    const columnDialog = await openColumnDialog(page, ownerDialog, dialogTitle);
    await fillColumnDialog(page, columnDialog, spec);
    await confirmDialog(columnDialog);
};

const confirmDialog = async (dialog: Locator): Promise<void> => {
    await dialog.getByRole("button", { name: "OK", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
};

const addUserTableColumns = async (page: Page, tableDialog: Locator): Promise<void> => {
    // 列は 1 つずつ順番に追加する。ダイアログの遷移を待つため並列にはできない
    for (const spec of USER_TABLE_COLUMNS) {
        await addColumn(page, tableDialog, spec);
    }
};

const drawUserTable = async (page: Page, x: number, y: number): Promise<void> => {
    const tableDialog = await openNewTableDialog(page, x, y);
    await fillTableName(tableDialog, "user");
    await addUserTableColumns(page, tableDialog);
    await confirmDialog(tableDialog);
};

const openNewRelationDialog = async (page: Page, parentTableName: string, childTableName: string): Promise<Locator> => {
    await page.getByRole("button", { name: "Relation", exact: true }).click();

    const parentBox = await CaptureSupport.findTable(page, parentTableName).boundingBox();
    const childBox = await CaptureSupport.findTable(page, childTableName).boundingBox();
    if ((parentBox == null) || (childBox == null)) {
        throw new Error("The tables to connect are not visible.");
    }

    await page.mouse.move(parentBox.x + 20, parentBox.y + 10);
    await page.mouse.down();
    await page.mouse.move(childBox.x + 20, childBox.y + 10, { steps: 10 });
    await page.mouse.up();

    const relationDialog = CaptureSupport.findDialog(page, "Edit Relation");
    await relationDialog.waitFor();
    return relationDialog;
};

const DiagramFlows: DiagramFlows = {
    openNewTableDialog, fillTableName, openColumnDialog, fillColumnDialog, addColumn, addUserTableColumns,
    drawUserTable, confirmDialog, openNewRelationDialog
};

export default DiagramFlows;
