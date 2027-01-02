import { defineConfig } from "@lingui/cli";
import { formatter } from "@lingui/format-po";

export default defineConfig({
    sourceLocale: "en",
    // 英語はソースコードに書いた原文をそのまま表示するため、翻訳ファイルを持つのは日本語だけにする
    locales: ["ja"],
    // 行番号を出力すると、文言と無関係な編集でも翻訳ファイルに差分が出る
    format: formatter({ lineNumbers: false }),
    catalogs: [
        {
            path: "<rootDir>/src/locales/{locale}",
            include: ["src/components", "src/context", "src/features"],
            exclude: ["**/__tests__/**"]
        }
    ]
});
