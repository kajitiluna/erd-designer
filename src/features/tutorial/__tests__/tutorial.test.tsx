import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { afterEach, describe, expect, test, vi } from "vitest";

import erdTheme from "~/components/ErdTheme";
import type SystemThemeResolver from "~/components/theme/SystemThemeResolver";
import UserPreferenceProvider from "~/components/user-preference/UserPreferenceProvider";
import type UserPreferenceStore from "~/components/user-preference/UserPreferenceStore";
import TutorialContent from "~/features/tutorial/TutorialContent";
import TutorialLanguage from "~/features/tutorial/TutorialLanguage";
import useTutorial from "~/features/tutorial/useTutorial";

const resolver: SystemThemeResolver = {
    resolve: () => "light",
    subscribe: () => { return () => { /* 使わない */ }; }
};

afterEach(() => {
    delete window.erdDisplayLanguage;
    delete window.vscodeApi;
});

describe("TutorialLanguage", () => {
    test.each(["ja", "ja-JP", "JA", "ja_JP"])("%s は日本語", (languageTag) => {
        expect(TutorialLanguage.resolve(languageTag)).toBe("ja");
    });

    test.each([undefined, "", "en", "en-US", "fr", "jam", "und"])("%j は英語", (languageTag) => {
        expect(TutorialLanguage.resolve(languageTag)).toBe("en");
    });

    test("VSCode の表示言語をブラウザの言語より優先する", () => {
        window.erdDisplayLanguage = "ja";

        expect(TutorialLanguage.current()).toBe("ja");
    });
});

describe("TutorialContent", () => {
    test("言語ごとの動画とマニュアルを指す", () => {
        expect(TutorialContent.find("shared-column", "ja").videoUrl).toMatch(/\/tutorial\/shared-column_ja\.mp4$/);
        expect(TutorialContent.find("shared-column", "en").manualUrl).toContain("/wiki/EN");
    });

    test("VSCode では公開サイトの動画を参照する", () => {
        window.vscodeApi = { postMessage: vi.fn(), getState: vi.fn(), setState: vi.fn() };

        expect(TutorialContent.find("shared-column", "en").videoUrl)
            .toBe("https://kajitiluna.github.io/erd-designer/tutorial/shared-column_en.mp4");
    });
});

const TutorialProbe = ({ autoOpen }: { autoOpen: boolean }) => {
    const { tutorialDialog, openTutorial } = useTutorial({ tutorialId: "shared-column", autoOpen });

    return (<><button onClick={openTutorial}>help</button>{tutorialDialog}</>);
};

const renderProbe = (autoOpen: boolean, storedProgress?: string) => {
    const save = vi.fn<UserPreferenceStore["save"]>();
    const updateRef: { current?: (value: unknown) => void } = {};
    const store: UserPreferenceStore = {
        readInitial: key => (key === "tutorialProgress") ? storedProgress : undefined,
        save,
        subscribe: (key, update) => {
            if (key === "tutorialProgress") {
                updateRef.current = update;
            }
            return () => { /* 使わない */ };
        }
    };
    render(
        <ThemeProvider theme={erdTheme} defaultMode="light" storageManager={null}>
            <UserPreferenceProvider store={store} resolver={resolver}><TutorialProbe autoOpen={autoOpen} /></UserPreferenceProvider>
        </ThemeProvider>
    );

    return { save, updateRef };
};

describe("useTutorial", () => {
    test("未読なら自動で開き、閉じると既読を保存して再表示しない", async () => {
        const { save } = renderProbe(true);

        fireEvent.click(screen.getByRole("button", { name: "Got it" }));

        await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
        expect(save).toHaveBeenCalledWith("tutorialProgress", "shared-column");
    });

    test("既読なら自動では開かないが、ヘルプから何度でも開ける", () => {
        const { save } = renderProbe(true, "shared-column");
        expect(screen.queryByRole("dialog")).toBeNull();

        fireEvent.click(screen.getByText("help"));
        expect(screen.getByRole("dialog")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Got it" }));
        expect(save).not.toHaveBeenCalled();
    });

    test("自動表示の条件を満たさなければ、未読でも開かない", () => {
        renderProbe(false);

        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("他のタブで見終えたら閉じる", async () => {
        const { updateRef } = renderProbe(true);

        act(() => { updateRef.current?.("shared-column"); });

        await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
    });

    test("動画を読み込めないときは動画だけを消し、説明とマニュアルへのリンクは残す", () => {
        renderProbe(true);
        const videoElement = document.querySelector("video");
        expect(videoElement).not.toBeNull();

        fireEvent.error(videoElement!);

        expect(document.querySelector("video")).toBeNull();
        expect(screen.getByText(/Reuse existing column/)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Read more in the manual" })).toBeInTheDocument();
    });
});
