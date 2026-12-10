import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

import ScreenCaptures from "./screens.ts";
import type { CaptureEnvironment } from "./support.ts";

// 使い方:
//   node capture.ts --out-dir <wiki の images ディレクトリ> [--base-url <url>] [<画面名の前方一致>...]
// dev サーバーは起動済みであることを前提にし、このスクリプトは起動も停止もしない。
// 出力先は環境ごとに異なる (wiki の clone 先) ため既定値を持たず、必ず明示させる。
type CaptureOptions = {
    baseUrl: string,
    outDir: string,
    targets: readonly string[]
};

// Vite の既定ポートとアプリの base パス。dev サーバーが別のポートで起動したときは --base-url で上書きする
const DEFAULT_BASE_URL = "http://localhost:5173/erd-designer/";

const main = async (): Promise<number> => {
    const options = parseOptions(process.argv.slice(2));
    if (options.outDir === "") {
        console.error("--out-dir is required: the images directory of the wiki clone.");
        return 1;
    }
    const screens = ScreenCaptures.select(options.targets);
    if (screens.length === 0) {
        console.error(`No screen matches: ${options.targets.join(", ")}`);
        console.error(`Available: ${ScreenCaptures.all().map(screen => screen.name).join(", ")}`);
        return 1;
    }

    mkdirSync(resolve(options.outDir), { recursive: true });

    const browser = await chromium.launch();
    const environment: CaptureEnvironment = {
        browser, baseUrl: options.baseUrl, outDir: resolve(options.outDir)
    };

    const failedNames: string[] = [];
    try {
        // 画面ごとに独立した browser context を使うため、失敗しても次の画面へ進める
        for (const screen of screens) {
            const failed = await runScreen(environment, screen.name, screen.capture);
            if (failed) {
                failedNames.push(screen.name);
            }
        }
    } finally {
        await browser.close();
    }

    if (failedNames.length > 0) {
        console.error(`Failed: ${failedNames.join(", ")}`);
        return 1;
    }
    return 0;
};

const runScreen = async (
    environment: CaptureEnvironment, name: string, capture: (environment: CaptureEnvironment) => Promise<void>
): Promise<boolean> => {
    try {
        await capture(environment);
        console.log(`OK    ${name}`);
        return false;
    } catch (error) {
        console.error(`FAIL  ${name}`);
        console.error(error);
        return true;
    }
};

const parseOptions = (args: readonly string[]): CaptureOptions => {
    const targets: string[] = [];
    let baseUrl = DEFAULT_BASE_URL;
    let outDir = "";

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === "--base-url") {
            index++;
            baseUrl = args[index];
        } else if (arg === "--out-dir") {
            index++;
            outDir = args[index];
        } else {
            targets.push(arg);
        }
    }

    return { baseUrl, outDir, targets };
};

process.exitCode = await main();
