import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Browser, Locator, Page } from "playwright";

export type CaptureEnvironment = {
    browser: Browser,
    baseUrl: string,
    outDir: string
};

type Viewport = { width: number, height: number };

type Margin = { top: number, right: number, bottom: number, left: number };

type CaptureSupport = {
    /** Runs `body` on a page in a fresh browser context, so no state (storage, theme, panel layout) leaks between screens. */
    withPage: (environment: CaptureEnvironment, viewport: Viewport, body: (page: Page) => Promise<void>) => Promise<void>,
    /** Opens the e-commerce sample diagram from the start screen and waits until its tables are drawn. */
    openSampleDiagram: (page: Page) => Promise<void>,
    /** Creates an empty diagram through the create dialog and waits until the canvas is shown. */
    createEmptyDiagram: (page: Page, diagramName: string, databaseName: string) => Promise<void>,
    /** Finds the table whose header shows `tableName` (physical name). */
    findTable: (page: Page, tableName: string) => Locator,
    /** Saves the union of the bounding boxes of `targets`, expanded by `margin`, as `<name>.png`. */
    saveRegion: (
        environment: CaptureEnvironment, page: Page, name: string, targets: readonly Locator[], margin: number | Margin
    ) => Promise<void>,
    /** Saves the whole viewport as `<name>.png`. */
    saveViewport: (environment: CaptureEnvironment, page: Page, name: string) => Promise<void>,
    /** Selects a display scale such as "50 %" from the scale panel at the bottom right. */
    setZoom: (page: Page, percent: number) => Promise<void>,
    /** Picks Light / Default / Dark from the theme button at the top right. */
    chooseTheme: (page: Page, themeLabel: "Light" | "Default" | "Dark") => Promise<void>,
    /** Returns the closest `position: fixed` ancestor of `inner`; it is the floating panel that contains `inner`. */
    findFixedPanel: (page: Page, inner: Locator) => Promise<Locator>,
    /** Drags the control panel by its handle so it no longer overlaps what is behind it. */
    movePanelBy: (page: Page, panel: Locator, deltaX: number, deltaY: number) => Promise<void>,
    /** Pans the canvas with the Grab mode (`G`), starting the drag on an empty spot of the canvas. */
    panCanvasBy: (page: Page, startX: number, startY: number, deltaX: number, deltaY: number) => Promise<void>,
    /** Selects the relation between two tables by clicking the middle of its line. */
    selectRelation: (page: Page, parentTableName: string, childTableName: string) => Promise<void>,
    /** Scrolls the canvas with the wheel so that the center of `target` comes to `center` (screen coordinates). */
    scrollToCenter: (page: Page, target: Locator, center: { x: number, y: number }) => Promise<void>,
    /**
     * Exports the open diagram through Export > Export image as > interactive HTML, opens the downloaded file in a
     * new page of the same context and runs `body` on it. The file is removed afterwards.
     */
    withExportedHtml: (
        page: Page, viewport: Viewport, body: (viewerPage: Page) => Promise<void>
    ) => Promise<void>,
    /** Clicks the middle of a relation line located by `relationPath` (its first matching `path`). */
    clickRelationLine: (page: Page, relationPath: Locator) => Promise<void>,
    /** Finds the dialog whose title is `title`; nested dialogs are told apart by their title. */
    findDialog: (page: Page, title: string) => Locator,
    /** Double-clicks the middle of the line of the relation between two tables, which opens its edit dialog. */
    openRelationDialog: (page: Page, parentTableName: string, childTableName: string) => Promise<void>,
    /** Moves the pointer away so no hover state or tooltip remains. */
    parkPointer: (page: Page) => Promise<void>
};

// 既存の wiki 画像 (2-01_start.png など) に縮尺を揃えるための基準
const VIEWER_VIEWPORT: Viewport = { width: 880, height: 548 };
const WIDE_VIEWPORT: Viewport = { width: 880, height: 558 };
// 操作パネルが縦に長く、558 ではタイトルパネルに重なるため、キャンバス全体の画面はこの高さにする
const TALL_VIEWPORT: Viewport = { width: 880, height: 700 };
const SAMPLE_TABLE_COUNT = 6;
const DEFAULT_TIMEOUT_MS = 10000;

const withPage = async (
    environment: CaptureEnvironment, viewport: Viewport, body: (page: Page) => Promise<void>
): Promise<void> => {
    // 文言を英語に固定し、アニメーション由来の揺れを避ける。保存先 (localStorage / IndexedDB) は context ごとに分離される。
    const context = await environment.browser.newContext({
        viewport, deviceScaleFactor: 1, locale: "en-US", colorScheme: "light", reducedMotion: "reduce"
    });

    try {
        context.setDefaultTimeout(DEFAULT_TIMEOUT_MS);
        await context.addInitScript(markTutorialsSeen);
        const page = await context.newPage();
        await page.goto(environment.baseUrl);
        await body(page);
    } finally {
        await context.close();
    }
};

// 初回だけ自動で開くチュートリアルが画面を覆うため、既読にしてから操作する。ブラウザ内で評価される
const markTutorialsSeen = (): void => {
    localStorage.setItem("erdDesigner.tutorialProgress", "shared-column");
};

const openSampleDiagram = async (page: Page): Promise<void> => {
    await page.getByRole("button", { name: "Open sample diagram" }).click();
    await findAnyTable(page).first().waitFor();
    await waitForTableCount(page, SAMPLE_TABLE_COUNT);
};

const createEmptyDiagram = async (page: Page, diagramName: string, databaseName: string): Promise<void> => {
    await page.getByRole("button", { name: "+ Create New ER Diagram" }).click();
    await page.getByLabel("Diagram name").fill(diagramName);
    await page.getByRole("combobox", { name: "Database" }).click();
    await page.getByRole("option", { name: databaseName, exact: true }).click();
    await page.getByRole("button", { name: "Start design ER Diagram." }).click();
    await page.getByRole("button", { name: "Preferences" }).waitFor();
};

const findAnyTable = (page: Page): Locator => {
    return page.locator("[data-entity-id][tabindex]");
};

const waitForTableCount = async (page: Page, count: number): Promise<void> => {
    await page.waitForFunction(isTableCountReached, count);
};

// ブラウザ内で評価されるため、外側の変数は参照せず引数で受け取る
const isTableCountReached = (count: number): boolean => {
    return document.querySelectorAll("[data-entity-id][tabindex]").length >= count;
};

const findTable = (page: Page, tableName: string): Locator => {
    return findAnyTable(page).filter({ hasText: new RegExp(`(^|/\\s*)${tableName}\\b`) }).first();
};

const saveRegion = async (
    environment: CaptureEnvironment, page: Page, name: string, targets: readonly Locator[], margin: number | Margin
): Promise<void> => {
    await settleAnimations(page);

    const boxes = await Promise.all(targets.map(target => target.boundingBox()));
    const existingBoxes = boxes.filter(box => box != null);
    if (existingBoxes.length !== targets.length) {
        throw new Error(`Some capture targets are not visible for ${name}.`);
    }

    const edge = (typeof margin === "number") ? { top: margin, right: margin, bottom: margin, left: margin } : margin;
    const left = Math.min(...existingBoxes.map(box => box.x)) - edge.left;
    const top = Math.min(...existingBoxes.map(box => box.y)) - edge.top;
    const right = Math.max(...existingBoxes.map(box => box.x + box.width)) + edge.right;
    const bottom = Math.max(...existingBoxes.map(box => box.y + box.height)) + edge.bottom;

    // viewport からはみ出した領域は撮れないため、収まるように切り詰める
    const viewport = page.viewportSize();
    const clipLeft = Math.max(left, 0);
    const clipTop = Math.max(top, 0);
    const clipRight = (viewport != null) ? Math.min(right, viewport.width) : right;
    const clipBottom = (viewport != null) ? Math.min(bottom, viewport.height) : bottom;
    const clip = { x: clipLeft, y: clipTop, width: clipRight - clipLeft, height: clipBottom - clipTop };

    await page.screenshot({ path: toOutputPath(environment, name), clip });
};

const saveViewport = async (environment: CaptureEnvironment, page: Page, name: string): Promise<void> => {
    await settleAnimations(page);
    await page.screenshot({ path: toOutputPath(environment, name) });
};

// MUI のダイアログ・ツールチップは遷移中に半透明となるため、終了していない有限アニメーションを待ってから撮る
const settleAnimations = async (page: Page): Promise<void> => {
    await page.evaluate(waitForFiniteAnimations);
};

const waitForFiniteAnimations = async (): Promise<void> => {
    const finiteAnimations = document.getAnimations().filter(animation => {
        return animation.effect?.getComputedTiming().iterations !== Infinity;
    });
    await Promise.allSettled(finiteAnimations.map(animation => animation.finished));
    await new Promise(resolve => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); });
};

const toOutputPath = (environment: CaptureEnvironment, name: string): string => {
    return join(resolve(environment.outDir), `${name}.png`);
};

const setZoom = async (page: Page, percent: number): Promise<void> => {
    await page.locator("#select-display-scale").click();
    await page.getByRole("option", { name: `${percent} %`, exact: true }).click();
    // 選択肢の一覧は閉じる遷移の間も操作を遮るため、DOM から取り除かれるまで待つ
    await page.locator(".MuiPopover-root").waitFor({ state: "detached" });
};

const chooseTheme = async (page: Page, themeLabel: "Light" | "Default" | "Dark"): Promise<void> => {
    await page.getByRole("button", { name: "theme" }).click();
    await page.getByRole("button", { name: themeLabel, exact: true }).click();
    await page.getByRole("button", { name: "theme" }).waitFor();
};

const PANEL_MARK_ATTRIBUTE = "data-wiki-capture-panel";

const findFixedPanel = async (page: Page, inner: Locator): Promise<Locator> => {
    // 固定配置のパネルには専用の属性も role も無いため、祖先を辿って目印を付けてから選び直す
    await inner.evaluate(markFixedAncestor, PANEL_MARK_ATTRIBUTE);
    return page.locator(`[${PANEL_MARK_ATTRIBUTE}]`);
};

const markFixedAncestor = (element: Element, attributeName: string): void => {
    let current: Element | null = element;
    while (current != null) {
        if (getComputedStyle(current).position === "fixed") {
            current.setAttribute(attributeName, "");
            return;
        }
        current = current.parentElement;
    }
    throw new Error("No fixed ancestor found.");
};

const movePanelBy = async (page: Page, panel: Locator, deltaX: number, deltaY: number): Promise<void> => {
    const handleBox = await panel.locator("xpath=./*[1]").boundingBox();
    if (handleBox == null) {
        throw new Error("The control panel handle is not visible.");
    }

    const startX = handleBox.x + (handleBox.width / 2);
    const startY = handleBox.y + (handleBox.height / 2);
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
    await page.mouse.up();
};

const panCanvasBy = async (
    page: Page, startX: number, startY: number, deltaX: number, deltaY: number
): Promise<void> => {
    // 空白部分をクリックしてキャンバスへフォーカスを移し、G キーを受け取らせる (ボタン操作だとフォーカス枠が写る)
    await page.mouse.click(startX, startY);
    await page.keyboard.press("g");
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press("Escape");
};

const selectRelation = async (page: Page, parentTableName: string, childTableName: string): Promise<void> => {
    const middlePoint = await findRelationMiddlePoint(page, parentTableName, childTableName);
    await page.mouse.click(middlePoint.x, middlePoint.y);
};

const openRelationDialog = async (page: Page, parentTableName: string, childTableName: string): Promise<void> => {
    const middlePoint = await findRelationMiddlePoint(page, parentTableName, childTableName);
    await page.mouse.dblclick(middlePoint.x, middlePoint.y);
};

const findRelationMiddlePoint = async (
    page: Page, parentTableName: string, childTableName: string
): Promise<{ x: number, y: number }> => {
    const parentId = await findTable(page, parentTableName).getAttribute("data-entity-id");
    const childId = await findTable(page, childTableName).getAttribute("data-entity-id");
    const relationPath = page.locator(
        `[data-erd-relation-parent-table-id="${parentId}"][data-erd-relation-child-table-id="${childId}"] path`
    ).first();

    // 線は細く当たり判定は透明な太線にあるため、線の中点を画面座標へ変換してクリックする
    return await relationPath.evaluate(toScreenMiddlePoint);
};

// ブラウザ内で評価されるため、外側の関数は参照できない
const toScreenMiddlePoint = (element: Element): { x: number, y: number } => {
    const path = element as SVGGeometryElement;
    const localPoint = path.getPointAtLength(path.getTotalLength() / 2);
    const matrix = path.getScreenCTM();
    if (matrix == null) {
        throw new Error("The relation path has no screen transform.");
    }

    const screenPoint = localPoint.matrixTransform(matrix);
    return { x: screenPoint.x, y: screenPoint.y };
};

const scrollToCenter = async (page: Page, target: Locator, center: { x: number, y: number }): Promise<void> => {
    const box = await target.boundingBox();
    if (box == null) {
        throw new Error("The scroll target has no bounding box.");
    }

    // ホイールの移動量はそのままキャンバスの移動量になり、Shift を押すと横方向へ動く
    const deltaX = (box.x + (box.width / 2)) - center.x;
    const deltaY = (box.y + (box.height / 2)) - center.y;
    await page.mouse.move(500, 100);
    await page.mouse.wheel(0, deltaY);
    await page.keyboard.down("Shift");
    await page.mouse.wheel(0, deltaX);
    await page.keyboard.up("Shift");
    await settleAnimations(page);
};

const withExportedHtml = async (
    page: Page, viewport: Viewport, body: (viewerPage: Page) => Promise<void>
): Promise<void> => {
    const directory = await mkdtemp(join(tmpdir(), "wiki-capture-"));
    try {
        await page.getByRole("button", { name: "Export" }).click();
        await page.getByRole("menuitem", { name: "Export image as" }).hover();

        const downloadPromise = page.waitForEvent("download");
        await page.getByRole("menuitem", { name: "interactive HTML" }).click();
        const download = await downloadPromise;

        const filePath = join(directory, "diagram.html");
        await download.saveAs(filePath);

        const viewerPage = await page.context().newPage();
        await viewerPage.setViewportSize(viewport);
        await viewerPage.goto(pathToFileUrl(filePath));
        await body(viewerPage);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
};

const pathToFileUrl = (filePath: string): string => {
    return new URL(`file://${filePath}`).href;
};

const clickRelationLine = async (page: Page, relationPath: Locator): Promise<void> => {
    const middlePoint = await relationPath.first().evaluate(toScreenMiddlePoint);
    await page.mouse.click(middlePoint.x, middlePoint.y);
};

const findDialog = (page: Page, title: string): Locator => {
    return page.getByRole("dialog").filter({ has: page.getByText(title, { exact: true }) });
};

const parkPointer = async (page: Page): Promise<void> => {
    await page.mouse.move(0, 0);
};

const CaptureSupport: CaptureSupport = {
    withPage, openSampleDiagram, createEmptyDiagram, findTable, saveRegion, saveViewport, setZoom, chooseTheme, findFixedPanel,
    movePanelBy, panCanvasBy, selectRelation, scrollToCenter, withExportedHtml, clickRelationLine, findDialog, openRelationDialog, parkPointer
};

// 全幅 (fullWidth, maxWidth lg) のダイアログは viewport 幅 - 64px になるため、幅 880 の既存画像に合わせて 944 とする
const DIALOG_VIEWPORT: Viewport = { width: 944, height: 900 };
// 背景ごと撮る既存画像 (1198x899 前後) に合わせる
const BACKDROP_VIEWPORT: Viewport = { width: 1200, height: 900 };

export { markTutorialsSeen, VIEWER_VIEWPORT, WIDE_VIEWPORT, TALL_VIEWPORT, DIALOG_VIEWPORT, BACKDROP_VIEWPORT };
export default CaptureSupport;
