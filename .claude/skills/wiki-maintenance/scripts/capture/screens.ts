import type { Locator, Page } from "playwright";

import DiagramFlows from "./flows.ts";
import CaptureSupport, {
    BACKDROP_VIEWPORT, DIALOG_VIEWPORT, TALL_VIEWPORT, VIEWER_VIEWPORT, WIDE_VIEWPORT
} from "./support.ts";
import type { CaptureEnvironment } from "./support.ts";

type ScreenCapture = {
    /** Output file name without extension; it matches the image name referenced from the wiki. */
    name: string,
    capture: (environment: CaptureEnvironment) => Promise<void>
};

type ScreenCaptures = {
    all: () => readonly ScreenCapture[],
    /** Returns screens whose name starts with any of `prefixes`; every screen when `prefixes` is empty. */
    select: (prefixes: readonly string[]) => readonly ScreenCapture[]
};

// 登録は関数経由にし、各画面の関数を呼び出し側の下に定義できるようにする (モジュール読込時に評価しない)
const listScreens = (): readonly ScreenCapture[] => {
    return [
        { name: "2-01_start", capture: capture2_01Start },
        { name: "2-01b_create-dialog", capture: capture2_01bCreateDialog },
        { name: "2-02_canvas", capture: capture2_02Canvas },
        { name: "2-03_add-table", capture: capture2_03AddTable },
        { name: "2-04_add-columns", capture: capture2_04AddColumns },
        { name: "2-05_click-search", capture: capture2_05ClickSearch },
        { name: "2-06_select-existed-column", capture: capture2_06SelectExistedColumn },
        { name: "2-07_reuse-column", capture: capture2_07ReuseColumn },
        { name: "2-09_edit-relation", capture: capture2_09EditRelation },
        { name: "3-01_title-panel", capture: capture3_01TitlePanel },
        { name: "3-02_action-panel", capture: capture3_02ActionPanel },
        { name: "3-03_column-constraint", capture: capture3_03ColumnConstraint },
        { name: "3-04_search-panel", capture: capture3_04SearchPanel },
        { name: "3-05_display-style", capture: capture3_05DisplayStyle },
        { name: "3-06_theme-menu", capture: capture3_06ThemeMenu },
        { name: "3-07_dark-canvas", capture: capture3_07DarkCanvas },
        { name: "3-08_control-panel-compact", capture: capture3_08ControlPanelCompact },
        { name: "3-09_zoomed-out-tooltip", capture: capture3_09ZoomedOutTooltip },
        { name: "4-01_shortcut-help", capture: capture4_01ShortcutHelp },
        { name: "5-01_struct-column", capture: capture5_01StructColumn },
        { name: "5-02_duplicate-button", capture: capture5_02DuplicateButton },
        { name: "6-01_unique-constraint-empty", capture: capture6_01UniqueConstraintEmpty },
        { name: "6-02_edit-unique-constraint", capture: capture6_02EditUniqueConstraint },
        { name: "7-01_relation-edit", capture: capture7_01RelationEdit },
        { name: "7-02_relation-summary-card", capture: capture7_02RelationSummaryCard },
        { name: "7-03_virtual-relation", capture: capture7_03VirtualRelation },
        { name: "8-01_orverride-column", capture: capture8_01OrverrideColumn },
        { name: "11-01_interactive-html", capture: capture11_01InteractiveHtml },
        { name: "11-02_html-theme-select", capture: capture11_02HtmlThemeSelect },
        { name: "11-03_html-relation-card", capture: capture11_03HtmlRelationCard },
        { name: "11-04_ddl-templates", capture: capture11_04DdlTemplates },
        { name: "11-05_ddl-template-edit", capture: capture11_05DdlTemplateEdit }
    ];
};

const selectScreens = (prefixes: readonly string[]): readonly ScreenCapture[] => {
    if (prefixes.length === 0) {
        return listScreens();
    }
    return listScreens().filter(screen => prefixes.some(prefix => screen.name.startsWith(prefix)));
};

const ScreenCaptures: ScreenCaptures = { all: listScreens, select: selectScreens };

export default ScreenCaptures;

const capture2_01Start = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, WIDE_VIEWPORT, async (page) => {
        await page.getByRole("button", { name: "Open sample diagram" }).waitFor();
        await page.evaluate(() => { return document.fonts.ready; });
        await CaptureSupport.saveViewport(environment, page, "2-01_start");
    });
};

const capture2_02Canvas = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveViewport(environment, page, "2-02_canvas");
    });
};

const capture3_01TitlePanel = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
        // 操作パネルが縦に長くメニューと重なるため、下へ退避させる
        const controlPanel = await CaptureSupport.findFixedPanel(page, page.getByRole("button", { name: "Undo" }));
        await CaptureSupport.movePanelBy(page, controlPanel, 600, 100);
        await page.getByRole("button", { name: "Preferences" }).click();
        const lastItem = page.getByRole("menuitem", { name: "Import from DDL" });
        await lastItem.waitFor();

        // メニュー表示中は背後の要素が aria-hidden になるため、includeHidden で探す
        const preferences = page.getByRole("button", { name: "Preferences", includeHidden: true });
        const titleInput = page.getByRole("textbox", { includeHidden: true }).first();
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "3-01_title-panel", [titleInput, preferences, lastItem], {
            top: 24, right: 24, bottom: 24, left: 60
        });
    });
};

const capture3_02ActionPanel = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
        const panel = await CaptureSupport.findFixedPanel(page, page.getByRole("button", { name: "Undo" }));
        await CaptureSupport.movePanelBy(page, panel, 0, 40);
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "3-02_action-panel", [panel], {
            top: 8, right: 16, bottom: 16, left: 16
        });
    });
};

const capture3_04SearchPanel = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        // 検索パネルの背後にテーブルが写らないよう、倍率を下げて図全体を下へずらし、画面上部を空白にする
        await CaptureSupport.setZoom(page, 50);
        await CaptureSupport.panCanvasBy(page, 650, 40, 0, 300);
        await page.getByRole("button", { name: "search" }).click();
        const searchInput = page.getByPlaceholder("Search...");
        await searchInput.fill("user_id");
        // 検索結果は入力の遅延後に反映されるため、件数が 1 件以上になるまで待つ
        await page.getByText(/^[1-9]\d* \/ \d+$/).waitFor();

        const panel = page.locator(".MuiPaper-root").filter({ has: searchInput }).last();
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "3-04_search-panel", [panel], 6);
    });
};

const capture3_05DisplayStyle = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        // メニューの背後にテーブルが写らないよう、何も配置していない図で撮る
        await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
        await page.getByRole("button", { name: "Preferences" }).click();
        await page.getByRole("menuitem", { name: "Display Style" }).click();
        const relationNames = page.getByText("Show Relation Names");
        await relationNames.waitFor();

        // 親メニューと Display Style のサブメニューは別の Menu のため、両方の外枠を含める
        const menus = await page.getByRole("menu", { includeHidden: true }).all();
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "3-05_display-style", menus, 16);
    });
};

const capture3_06ThemeMenu = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await page.getByRole("button", { name: "theme" }).click();

        const light = page.getByRole("button", { name: "Light", exact: true });
        const dark = page.getByRole("button", { name: "Dark", exact: true });
        await dark.waitFor();

        const searchButton = page.getByRole("button", { name: "search" });
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "3-06_theme-menu", [light, dark, searchButton], 20);
    });
};

const capture3_07DarkCanvas = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.chooseTheme(page, "Dark");
        await CaptureSupport.setZoom(page, 50);
        // 操作パネルの右側にテーブル全体が収まるよう、キャンバスを左上へずらす
        await CaptureSupport.panCanvasBy(page, 500, 150, -110, -140);
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveViewport(environment, page, "3-07_dark-canvas");
    });
};

const capture3_08ControlPanelCompact = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        const panel = await CaptureSupport.findFixedPanel(page, page.getByRole("button", { name: "Undo" }));
        await panel.locator("xpath=./*[1]").dblclick();
        await page.getByRole("button", { name: "Keyboard shortcuts" }).waitFor();
        await page.getByRole("button", { name: "Undo" }).waitFor();

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "3-08_control-panel-compact", [panel], 24);
    });
};

const capture3_09ZoomedOutTooltip = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.setZoom(page, 25);

        const table = CaptureSupport.findTable(page, "user");
        await table.click();
        const tooltip = page.getByRole("tooltip");
        await tooltip.waitFor();
        const toolbar = page.getByRole("button", { name: "Edit" }).locator("xpath=..");

        // ツールチップはホバー中だけ表示されるため、ポインタはテーブル上に置いたままにする
        await CaptureSupport.saveRegion(environment, page, "3-09_zoomed-out-tooltip", [table, tooltip, toolbar], 30);
    });
};

const capture4_01ShortcutHelp = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, { width: TALL_VIEWPORT.width, height: 900 }, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await focusCanvas(page);
        await page.keyboard.press("/");
        const helpPanel = page.getByRole("region", { name: "Keyboard shortcuts" });
        await helpPanel.waitFor();

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "4-01_shortcut-help", [helpPanel], 16);
    });
};

const capture5_02DuplicateButton = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);

        const table = CaptureSupport.findTable(page, "user");
        await table.click();
        const duplicateButton = page.getByRole("button", { name: "Duplicate" });
        await duplicateButton.hover();
        const tooltip = page.getByRole("tooltip");
        await tooltip.waitFor();

        const deleteButton = page.getByRole("button", { name: "Delete" });
        await CaptureSupport.saveRegion(
            environment, page, "5-02_duplicate-button", [table, duplicateButton, deleteButton, tooltip], 24
        );
    });
};

const capture7_02RelationSummaryCard = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.setZoom(page, 50);
        await CaptureSupport.selectRelation(page, "user", "order");

        const editButton = page.getByRole("button", { name: "Edit relation" });
        await editButton.waitFor();
        // 要約カードは role も label も持たないため、末尾の ON UPDATE 表示の祖先として探す
        const card = page.getByLabel(/^ON UPDATE /).locator("xpath=../..");
        await card.waitFor();

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "7-02_relation-summary-card", [editButton, card], 24);
    });
};

const capture7_03VirtualRelation = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.setZoom(page, 50);
        await CaptureSupport.openRelationDialog(page, "user", "order");

        const relationDialog = CaptureSupport.findDialog(page, "Edit Relation");
        await relationDialog.waitFor();
        await relationDialog.getByLabel("Virtual").check();
        await DiagramFlows.confirmDialog(relationDialog);

        await CaptureSupport.selectRelation(page, "user", "order");
        const editButton = page.getByRole("button", { name: "Edit relation" });
        await editButton.waitFor();
        // 要約カードは role も label も持たないため、virtual の表示文言の祖先として探す
        const card = page.getByText("Virtual (no FK constraint)").locator("xpath=../..");
        await card.waitFor();

        const tables = [CaptureSupport.findTable(page, "user"), CaptureSupport.findTable(page, "order")];
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "7-03_virtual-relation", [...tables, editButton, card], 24);
    });
};

const focusCanvas = async (page: Page): Promise<void> => {
    // 空白部分をクリックして、ショートカットを受け取るキャンバスにフォーカスを置く
    await page.mouse.click(WIDE_VIEWPORT.width - 200, 120);
};

const capture2_01bCreateDialog = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        await page.getByRole("button", { name: "+ Create New ER Diagram" }).click();
        await page.getByLabel("Diagram name").fill("sample-db");
        await page.getByRole("combobox", { name: "Database" }).click();
        await page.getByRole("option", { name: "PostgreSQL", exact: true }).click();

        const dialog = page.getByRole("dialog");
        await page.getByRole("listbox").waitFor({ state: "detached" });
        await CaptureSupport.saveRegion(environment, page, "2-01b_create-dialog", [dialog], 0);
    });
};

const capture2_03AddTable = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
        const tableDialog = await DiagramFlows.openNewTableDialog(page, 400, 250);
        await DiagramFlows.fillTableName(tableDialog, "user");

        await CaptureSupport.saveRegion(environment, page, "2-03_add-table", [tableDialog], 0);
    });
};

const capture2_04AddColumns = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
        const tableDialog = await DiagramFlows.openNewTableDialog(page, 400, 250);
        await DiagramFlows.fillTableName(tableDialog, "user");
        await DiagramFlows.addUserTableColumns(page, tableDialog);

        await CaptureSupport.saveRegion(environment, page, "2-04_add-columns", [tableDialog], 0);
    });
};

const capture2_05ClickSearch = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        const columnDialog = await openUserIdReuseDialog(page);

        await CaptureSupport.saveRegion(environment, page, "2-05_click-search", [columnDialog], 0);
    });
};

const capture2_06SelectExistedColumn = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        const columnDialog = await openUserIdReuseDialog(page);
        const searchDialog = await searchUserIdColumnModel(page, columnDialog);

        await CaptureSupport.saveRegion(environment, page, "2-06_select-existed-column", [searchDialog], 0);
    });
};

const capture2_07ReuseColumn = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        const columnDialog = await openUserIdReuseDialog(page);
        const searchDialog = await searchUserIdColumnModel(page, columnDialog);
        await DiagramFlows.confirmDialog(searchDialog);
        await columnDialog.getByRole("checkbox", { name: "Not Null" }).check();
        await columnDialog.getByText("Associated with :").waitFor();

        await CaptureSupport.saveRegion(environment, page, "2-07_reuse-column", [columnDialog], 0);
    });
};

const capture2_09EditRelation = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        const columnDialog = await openUserIdReuseDialog(page);
        const searchDialog = await searchUserIdColumnModel(page, columnDialog);
        await DiagramFlows.confirmDialog(searchDialog);
        await columnDialog.getByRole("checkbox", { name: "Not Null" }).check();
        await DiagramFlows.confirmDialog(columnDialog);
        await DiagramFlows.confirmDialog(CaptureSupport.findDialog(page, "Edit Table"));

        const relationDialog = await DiagramFlows.openNewRelationDialog(page, "user", "post");
        await CaptureSupport.saveRegion(environment, page, "2-09_edit-relation", [relationDialog], 0);
    });
};

// Quick Start の user テーブルを作り、post テーブルの「列の追加」ダイアログを開いた状態にする
const openUserIdReuseDialog = async (page: Page): Promise<Locator> => {
    await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
    await DiagramFlows.drawUserTable(page, 330, 120);

    const postDialog = await DiagramFlows.openNewTableDialog(page, 330, 420);
    await DiagramFlows.fillTableName(postDialog, "post");
    return await DiagramFlows.openColumnDialog(page, postDialog);
};

const searchUserIdColumnModel = async (page: Page, columnDialog: Locator): Promise<Locator> => {
    await columnDialog.getByRole("button", { name: "Search for column model to be associated" }).click();

    const searchDialog = CaptureSupport.findDialog(page, "Search column model");
    await searchDialog.getByLabel("keywords").fill("user_id");
    await searchDialog.getByRole("cell", { name: "user_id" }).first().click();
    return searchDialog;
};

const capture3_03ColumnConstraint = async (environment: CaptureEnvironment): Promise<void> => {
    // 2 つのテーブルと要約カードが操作パネルに重ならず収まるよう、他より広い viewport を使う
    await CaptureSupport.withPage(environment, { width: 1240, height: 640 }, async (page) => {
        await CaptureSupport.openSampleDiagram(page);

        // キー・制約マーカーのあるテーブルと、リレーション選択時の要約カードを 1 枚に収める。
        // 操作パネルの右側に両テーブルが入るよう、倍率を下げてから左上寄りへ寄せる
        await CaptureSupport.setZoom(page, 75);
        await CaptureSupport.scrollToCenter(page, CaptureSupport.findTable(page, "shop"), { x: 370, y: 380 });

        // 要約カードと選択ツールバーがテーブルの行に重ならないよう、子テーブルを右へ離す
        const childHeader = await CaptureSupport.findTable(page, "shop_item").boundingBox();
        if (childHeader == null) {
            throw new Error("The shop_item table is not visible.");
        }
        await page.mouse.move(childHeader.x + 60, childHeader.y + 12);
        await page.mouse.down();
        await page.mouse.move(childHeader.x + 230, childHeader.y + 12, { steps: 8 });
        await page.mouse.up();
        await page.mouse.click(1200, 40);

        await CaptureSupport.selectRelation(page, "shop", "shop_item");

        const editButton = page.getByRole("button", { name: "Edit relation" });
        await editButton.waitFor();
        const card = page.getByLabel(/^ON UPDATE /).locator("xpath=../..");
        await card.waitFor();

        const shopTable = CaptureSupport.findTable(page, "shop");
        const shopItemTable = CaptureSupport.findTable(page, "shop_item");
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(
            environment, page, "3-03_column-constraint", [shopTable, shopItemTable, card, editButton], 16
        );
    });
};

const capture5_01StructColumn = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        await CaptureSupport.createEmptyDiagram(page, "sample-bq", "BigQuery");
        const tableDialog = await DiagramFlows.openNewTableDialog(page, 400, 250);
        await DiagramFlows.fillTableName(tableDialog, "events");
        await tableDialog.getByRole("button", { name: "Add struct column", exact: true }).click();

        const structDialog = CaptureSupport.findDialog(page, "Edit struct column");
        await structDialog.waitFor();
        await structDialog.getByRole("textbox", { name: "Physical Name" }).fill("event_params");
        await structDialog.getByRole("textbox", { name: "Logical Name" }).fill("イベントパラメータ");
        await structDialog.getByRole("checkbox", { name: "isArray" }).check();

        const nestedColumns = [
            { physicalName: "key", columnType: "string" },
            { physicalName: "string_value", columnType: "string" }
        ];
        for (const nestedColumn of nestedColumns) {
            await DiagramFlows.addColumn(page, structDialog, nestedColumn, "Edit single column");
        }

        await CaptureSupport.saveRegion(environment, page, "5-01_struct-column", [structDialog], 0);
    });
};

const capture6_01UniqueConstraintEmpty = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, BACKDROP_VIEWPORT, async (page) => {
        await openUserTableUniqueTab(page);

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveViewport(environment, page, "6-01_unique-constraint-empty");
    });
};

const capture6_02EditUniqueConstraint = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, BACKDROP_VIEWPORT, async (page) => {
        const tableDialog = await openUserTableUniqueTab(page);
        await tableDialog.getByRole("button", { name: "Add unique constraint" }).click();

        const constraintDialog = CaptureSupport.findDialog(page, "Edit unique key constraint");
        await constraintDialog.waitFor();
        await constraintDialog.getByRole("row", { name: /username/ }).dblclick();
        await constraintDialog.getByRole("row", { name: /password_hash/ }).dblclick();

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveViewport(environment, page, "6-02_edit-unique-constraint");
    });
};

// user テーブルを作ってから開き直し、UNIQUE CONSTRAINT タブを表示する
const openUserTableUniqueTab = async (page: Page): Promise<Locator> => {
    await CaptureSupport.createEmptyDiagram(page, "sample-db", "PostgreSQL");
    await DiagramFlows.drawUserTable(page, 330, 120);
    await CaptureSupport.findTable(page, "user").dblclick();

    const tableDialog = CaptureSupport.findDialog(page, "Edit Table");
    await tableDialog.waitFor();
    await tableDialog.getByRole("tab", { name: /Unique constraint/i }).click();
    return tableDialog;
};

const capture7_01RelationEdit = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.setZoom(page, 50);
        await CaptureSupport.openRelationDialog(page, "user", "user_sign_in");

        const relationDialog = CaptureSupport.findDialog(page, "Edit Relation");
        await relationDialog.waitFor();
        await CaptureSupport.saveRegion(environment, page, "7-01_relation-edit", [relationDialog], 0);
    });
};

const capture8_01OrverrideColumn = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, BACKDROP_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.findTable(page, "order").dblclick();

        const tableDialog = CaptureSupport.findDialog(page, "Edit Table");
        await tableDialog.waitFor();
        await tableDialog.getByRole("row", { name: /user_id/ }).dblclick();

        const columnDialog = CaptureSupport.findDialog(page, "Edit table column");
        await columnDialog.waitFor();
        await columnDialog.getByText("Override Names (optional)").click();
        // 展開した Override Names の入力は、列定義本体の入力より DOM 上で前にある
        await columnDialog.getByRole("textbox", { name: "Physical Name" }).first().fill("created_user_id");
        await columnDialog.getByRole("textbox", { name: "Logical Name" }).first().fill("作成ユーザID");

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveViewport(environment, page, "8-01_orverride-column");
    });
};

const capture11_01InteractiveHtml = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.withExportedHtml(page, VIEWER_VIEWPORT, async (viewerPage) => {
            await viewerPage.locator("#theme-select").waitFor();
            await CaptureSupport.saveViewport(environment, viewerPage, "11-01_interactive-html");
        });
    });
};

// ブラウザ標準の select の選択肢一覧は撮影できないため、Dark を選び終えた状態を撮る
const capture11_02HtmlThemeSelect = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.withExportedHtml(page, VIEWER_VIEWPORT, async (viewerPage) => {
            await viewerPage.locator("#theme-select").selectOption("dark");
            await CaptureSupport.saveViewport(environment, viewerPage, "11-02_html-theme-select");
        });
    });
};

const capture11_03HtmlRelationCard = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, TALL_VIEWPORT, async (page) => {
        await CaptureSupport.openSampleDiagram(page);
        await CaptureSupport.withExportedHtml(page, VIEWER_VIEWPORT, async (viewerPage) => {
            await CaptureSupport.clickRelationLine(viewerPage, viewerPage.locator("[data-erd-relation-id] path"));
            await viewerPage.locator(".erd-relation-card").waitFor();

            await CaptureSupport.parkPointer(viewerPage);
            await CaptureSupport.saveViewport(environment, viewerPage, "11-03_html-relation-card");
        });
    });
};

const capture11_04DdlTemplates = async (environment: CaptureEnvironment): Promise<void> => {
    await CaptureSupport.withPage(environment, DIALOG_VIEWPORT, async (page) => {
        const listDialog = await openDdlTemplatesWithExample(page);

        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "11-04_ddl-templates", [listDialog], 0);
    });
};

const capture11_05DdlTemplateEdit = async (environment: CaptureEnvironment): Promise<void> => {
    // プレースホルダの説明まで入力欄と一緒に写すため、ダイアログ内がスクロールしない高さにする
    await CaptureSupport.withPage(environment, { width: DIALOG_VIEWPORT.width, height: 1100 }, async (page) => {
        const listDialog = await openDdlTemplatesWithExample(page);
        await listDialog.getByRole("button", { name: "Edit", exact: true }).click();

        const editDialog = CaptureSupport.findDialog(page, "Edit DDL Template");
        await editDialog.waitFor();
        await CaptureSupport.parkPointer(page);
        await CaptureSupport.saveRegion(environment, page, "11-05_ddl-template-edit", [editDialog], 0);
    });
};

// 保存したテンプレートは一覧で選択された状態になり、右側にプレビューが出る
const openDdlTemplatesWithExample = async (page: Page): Promise<Locator> => {
    await CaptureSupport.openSampleDiagram(page);
    await page.getByRole("button", { name: "Preferences" }).click();
    await page.getByRole("menuitem", { name: "DDL Templates" }).click();
    const listDialog = CaptureSupport.findDialog(page, "DDL Templates");
    await listDialog.getByRole("button", { name: "Add", exact: true }).click();

    const addDialog = CaptureSupport.findDialog(page, "Add DDL Template");
    await addDialog.waitFor();
    await addDialog.getByLabel("Name", { exact: false }).first().fill("updated_at trigger");
    await addDialog.getByLabel("Column name regex").fill("updated_at");
    await addDialog.getByLabel(/^Prologue/).fill(EXAMPLE_TEMPLATE_PROLOGUE);
    await addDialog.getByLabel("Per-table query").fill(EXAMPLE_TEMPLATE_QUERY);
    await DiagramFlows.confirmDialog(addDialog);
    return listDialog;
};

const EXAMPLE_TEMPLATE_PROLOGUE = `CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;`;

// DDL テンプレートの placeholder をそのまま入力するため、\${...} をエスケープして展開させない
const EXAMPLE_TEMPLATE_QUERY = `CREATE TRIGGER trg_\${simpleTable}_updated_at
BEFORE UPDATE ON \${table}
FOR EACH ROW EXECUTE FUNCTION set_updated_at();`;
