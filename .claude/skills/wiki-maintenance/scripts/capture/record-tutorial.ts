import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import type { Browser, Locator, Page } from "playwright";

import DiagramFlows from "./flows.ts";
import CaptureSupport, { markTutorialsSeen } from "./support.ts";

// アプリ内チュートリアルの動画を録画する。
//   node record-tutorial.ts --out-dir public/tutorial [--base-url <url>]
// dev サーバーは起動済み、ffmpeg は PATH にあることを前提にする。
// 公開済みの拡張機能も同じファイル名を参照するため、出力名 (<チュートリアル ID>_<言語>.mp4) は変えない。
type Captions = {
    reuse: string,
    search: string,
    linked: string,
    changeType: string,
    propagated: string,
    override: string,
    overridden: string
};

const CAPTIONS: Record<string, Captions> = {
    ja: {
        reuse: "post にも user_id が必要。新しく作らず再利用します",
        search: "「Reuse existing column」から、作成済みのカラムを選ぶ",
        linked: "名前も型も入力済み。user と同じ定義を共有しました",
        changeType: "user で型を bigint に変えると…",
        propagated: "post も同時に変わります",
        override: "このカラムだけ名前を変えるなら「Override Names」",
        overridden: "user はそのまま、post だけ author_id になりました"
    },
    en: {
        reuse: "post needs user_id too. Reuse it instead of retyping it",
        search: "Pick the column you already made: \"Reuse existing column\"",
        linked: "Name and type are filled in. Both tables share one definition",
        changeType: "Change the type to bigint in user…",
        propagated: "…and post changes with it",
        override: "To rename only this column, use \"Override Names\"",
        overridden: "Only post now says author_id. user is untouched"
    }
};

// 動画枠 (アプリ側で 8:5 を確保している) と比率を揃える
const VIDEO_SIZE = { width: 1120, height: 700 };
const DEFAULT_BASE_URL = "http://localhost:5173/erd-designer/";

const main = async (): Promise<void> => {
    const outDir = findOption("--out-dir");
    if (outDir == null) {
        throw new Error("--out-dir is required, for example: --out-dir public/tutorial");
    }

    const baseUrl = findOption("--base-url") ?? DEFAULT_BASE_URL;
    mkdirSync(resolve(outDir), { recursive: true });

    const browser = await chromium.launch();
    try {
        const recordings = Object.entries(CAPTIONS).map(([language, captions]) => {
            const outputPath = join(resolve(outDir), `shared-column_${language}.mp4`);
            return recordSharedColumn(browser, baseUrl, captions, outputPath);
        });
        await Promise.all(recordings);
    } finally {
        await browser.close();
    }
};

const findOption = (name: string): string | undefined => {
    const index = process.argv.indexOf(name);
    return (index < 0) ? undefined : process.argv[index + 1];
};

const recordSharedColumn = async (
    browser: Browser, baseUrl: string, captions: Captions, outputPath: string
): Promise<void> => {
    const workDir = mkdtempSync(join(tmpdir(), "tutorial-"));
    try {
        const context = await browser.newContext({
            viewport: VIDEO_SIZE, locale: "en-US", colorScheme: "light",
            recordVideo: { dir: workDir, size: VIDEO_SIZE }
        });
        context.setDefaultTimeout(10000);
        await context.addInitScript(markTutorialsSeen);
        await context.addInitScript(installOverlay);

        const page = await context.newPage();
        const recordingStartedAt = Date.now();
        await page.goto(baseUrl);
        await prepareTables(page);

        // 下準備の操作は見せないため、ここより前を切り落とす
        const skipSeconds = (Date.now() - recordingStartedAt) / 1000;
        await playReuse(page, captions);
        await playPropagation(page, captions);
        await playOverride(page, captions);
        const endSeconds = (Date.now() - recordingStartedAt) / 1000;

        await context.close();
        const recordedPath = await page.video()!.path();
        execFileSync("ffmpeg", [
            "-y", "-loglevel", "error", "-ss", String(skipSeconds), "-to", String(endSeconds), "-i", recordedPath,
            "-an", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", outputPath
        ]);
        console.log(`OK    ${outputPath}`);
    } finally {
        rmSync(workDir, { recursive: true, force: true });
    }
};

const prepareTables = async (page: Page): Promise<void> => {
    await CaptureSupport.createEmptyDiagram(page, "blog", "PostgreSQL");

    const userDialog = await DiagramFlows.openNewTableDialog(page, 330, 220);
    await DiagramFlows.fillTableName(userDialog, "user");
    await DiagramFlows.addColumn(page, userDialog, { physicalName: "user_id", columnType: "integer", primaryKey: true });
    await DiagramFlows.addColumn(page, userDialog, { physicalName: "email", columnType: "text" });
    await DiagramFlows.confirmDialog(userDialog);

    const postDialog = await DiagramFlows.openNewTableDialog(page, 720, 220);
    await DiagramFlows.fillTableName(postDialog, "post");
    await DiagramFlows.addColumn(page, postDialog, { physicalName: "post_id", columnType: "integer", primaryKey: true });
    await DiagramFlows.confirmDialog(postDialog);
    await page.waitForTimeout(400);
};

const playReuse = async (page: Page, captions: Captions): Promise<void> => {
    await showCaption(page, captions.reuse, 2600);

    const tableDialog = await openTableDialog(page, "post");
    await clickSlowly(page, tableDialog.getByRole("button", { name: "Add column", exact: true }));
    const columnDialog = CaptureSupport.findDialog(page, "Edit table column");
    await columnDialog.waitFor();

    await showCaption(page, captions.search, 1600);
    await clickSlowly(page, columnDialog.getByRole("button", { name: "Reuse existing column" }));
    const searchDialog = CaptureSupport.findDialog(page, "Search column model");
    await clickSlowly(page, searchDialog.getByRole("row", { name: /user_id/ }));
    await clickSlowly(page, searchDialog.getByRole("button", { name: "OK", exact: true }));

    await showCaption(page, captions.linked, 2800);
    await confirmBoth(page, columnDialog, tableDialog);
};

const playPropagation = async (page: Page, captions: Captions): Promise<void> => {
    await showCaption(page, captions.changeType, 1200);

    const { tableDialog, columnDialog } = await openUserIdDialog(page, "user");
    const typeInput = columnDialog.getByRole("combobox", { name: "Column Type" });
    await moveSlowly(page, typeInput);
    await typeInput.fill("bigint");
    await clickSlowly(page, page.getByRole("option", { name: /^bigint$/i }));
    await confirmBoth(page, columnDialog, tableDialog);

    await showCaption(page, captions.propagated, 3000);
};

const playOverride = async (page: Page, captions: Captions): Promise<void> => {
    await showCaption(page, captions.override, 1200);

    const { tableDialog, columnDialog } = await openUserIdDialog(page, "post");
    await clickSlowly(page, columnDialog.getByText("Override Names (optional)"));
    const overrideInput = columnDialog.getByRole("textbox", { name: "Physical Name" }).first();
    await clickSlowly(page, overrideInput);
    await overrideInput.pressSequentially("author_id", { delay: 90 });
    await page.waitForTimeout(700);
    await confirmBoth(page, columnDialog, tableDialog);

    await showCaption(page, captions.overridden, 3200);
};

const openTableDialog = async (page: Page, tableName: string): Promise<Locator> => {
    const table = CaptureSupport.findTable(page, tableName);
    await moveSlowly(page, table);
    await table.dblclick();

    const tableDialog = CaptureSupport.findDialog(page, "Edit Table");
    await tableDialog.waitFor();
    await page.waitForTimeout(400);
    return tableDialog;
};

const openUserIdDialog = async (
    page: Page, tableName: string
): Promise<{ tableDialog: Locator, columnDialog: Locator }> => {
    const tableDialog = await openTableDialog(page, tableName);
    const row = tableDialog.getByRole("row", { name: /user_id/ });
    await moveSlowly(page, row);
    await row.dblclick();

    const columnDialog = CaptureSupport.findDialog(page, "Edit table column");
    await columnDialog.waitFor();
    await page.waitForTimeout(500);
    return { tableDialog, columnDialog };
};

const confirmBoth = async (page: Page, columnDialog: Locator, tableDialog: Locator): Promise<void> => {
    await clickSlowly(page, columnDialog.getByRole("button", { name: "OK", exact: true }));
    await clickSlowly(page, tableDialog.getByRole("button", { name: "OK", exact: true }));
};

const moveSlowly = async (page: Page, target: Locator): Promise<void> => {
    await target.waitFor();
    // ダイアログの開閉で位置が動く間に測ると、カーソルが対象を外れる
    await page.waitForTimeout(250);
    const box = await target.boundingBox();
    if (box == null) {
        throw new Error("The target to point at is not visible.");
    }

    await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2), { steps: 18 });
    await page.waitForTimeout(200);
};

const clickSlowly = async (page: Page, target: Locator): Promise<void> => {
    await moveSlowly(page, target);
    await target.click();
    await page.waitForTimeout(300);
};

const showCaption = async (page: Page, caption: string, readingMs: number): Promise<void> => {
    await page.evaluate(replaceCaption, caption);
    await page.waitForTimeout(readingMs);
};

// ブラウザ内で評価されるため、外側の変数は参照できない
const replaceCaption = (caption: string): void => {
    const captionElement = document.getElementById("tutorial-caption");
    if (captionElement != null) {
        captionElement.textContent = caption;
        captionElement.style.display = "block";
    }
};

// 録画には OS のカーソルが写らないため、代わりの印と字幕をページに重ねる。ブラウザ内で評価される
const installOverlay = (): void => {
    window.addEventListener("DOMContentLoaded", () => {
        const cursorElement = document.createElement("div");
        cursorElement.style.cssText = "position:fixed;left:-50px;z-index:99999;width:22px;height:22px;margin:-11px;"
            + "border-radius:50%;background:#f5005755;border:2px solid #f50057;pointer-events:none;"
            + "transition:transform .15s";

        // ダイアログの入力欄やボタンは下側に多いため、字幕は上端に置く
        const captionElement = document.createElement("div");
        captionElement.id = "tutorial-caption";
        captionElement.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:99998;"
            + "display:none;padding:9px 22px;border-radius:10px;background:#1b1330f2;color:#fff;"
            + "font:600 21px 'IPAPGothic','Noto Sans CJK JP',sans-serif;white-space:nowrap;pointer-events:none";
        document.body.append(cursorElement, captionElement);

        window.addEventListener("mousemove", event => {
            cursorElement.style.left = `${event.clientX}px`;
            cursorElement.style.top = `${event.clientY}px`;
        }, true);
        window.addEventListener("mousedown", () => { cursorElement.style.transform = "scale(1.7)"; }, true);
        window.addEventListener("mouseup", () => { cursorElement.style.transform = ""; }, true);
    });
};

await main();
