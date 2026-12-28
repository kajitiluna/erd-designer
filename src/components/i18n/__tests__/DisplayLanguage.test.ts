import { afterEach, describe, expect, test, vi } from "vitest";

import DisplayLanguage from "~/components/i18n/DisplayLanguage";

describe("DisplayLanguage.resolve", () => {
    test.each([
        ["ja", "ja"], ["ja-JP", "ja"], ["JA_jp", "ja"],
        ["en", "en"], ["en-US", "en"], ["fr-FR", "en"], ["jav", "en"], ["", "en"], [undefined, "en"]
    ])("環境の言語が %s のときは %s で表示する", (environmentTag, expected) => {
        expect(DisplayLanguage.resolve(null, environmentTag)).toBe(expected);
    });

    test("指定された言語を環境の言語より優先する", () => {
        expect(DisplayLanguage.resolve("ja", "en-US")).toBe("ja");
        expect(DisplayLanguage.resolve("en", "ja-JP")).toBe("en");
    });

    test.each(["fr", ""])("未対応の指定 %j は無視して環境の言語に従う", (requestedTag) => {
        expect(DisplayLanguage.resolve(requestedTag, "ja-JP")).toBe("ja");
        expect(DisplayLanguage.resolve(requestedTag, "en-US")).toBe("en");
    });
});

describe("DisplayLanguage.current", () => {
    afterEach(() => {
        window.history.replaceState(null, "", "/");
        delete window.erdDisplayLanguage;
        vi.restoreAllMocks();
    });

    test("ブラウザの言語に従う", () => {
        vi.spyOn(window.navigator, "language", "get").mockReturnValue("ja-JP");

        expect(DisplayLanguage.current()).toBe("ja");
    });

    test("VSCode の表示言語をブラウザの言語より優先する", () => {
        vi.spyOn(window.navigator, "language", "get").mockReturnValue("ja-JP");
        window.erdDisplayLanguage = "en";

        expect(DisplayLanguage.current()).toBe("en");
    });

    test("クエリパラメータを最も優先する", () => {
        window.erdDisplayLanguage = "en";
        window.history.replaceState(null, "", "/erd-designer/gdrive?lang=ja");

        expect(DisplayLanguage.current()).toBe("ja");
    });
});
