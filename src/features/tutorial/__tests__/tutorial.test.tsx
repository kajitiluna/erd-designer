import { act, fireEvent, screen } from "@testing-library/react";
import { t } from "@lingui/core/macro";
import { ThemeProvider } from "@mui/material/styles";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import DisplayMessages from "~/components/i18n/DisplayMessages";
import { render } from "~/components/i18n/__tests__/render";
import erdTheme from "~/components/ErdTheme";
import type SystemThemeResolver from "~/components/theme/SystemThemeResolver";
import UserPreferenceProvider from "~/components/user-preference/UserPreferenceProvider";
import type UserPreferenceStore from "~/components/user-preference/UserPreferenceStore";
import TutorialContent from "~/features/tutorial/TutorialContent";
import useTutorial from "~/features/tutorial/useTutorial";

const resolver: SystemThemeResolver = {
    resolve: () => "light",
    subscribe: () => { return () => { /* 使わない */ }; }
};

afterEach(() => {
    DisplayMessages.activate("en");
    delete window.vscodeApi;
});

describe("TutorialContent", () => {
    test("言語ごとの動画とマニュアルを指す", () => {
        const english = TutorialContent.find("shared-column");
        DisplayMessages.activate("ja");
        const japanese = TutorialContent.find("shared-column");

        expect(english.videoUrl).toMatch(/\/tutorial\/shared-column_en\.mp4$/);
        expect(english.manualUrl).toContain("/wiki/EN");
        expect(japanese.videoUrl).toMatch(/\/tutorial\/shared-column_ja\.mp4$/);
        expect(japanese.manualUrl).toContain("/wiki/JP");
    });

    test("日本語の説明文は、画面に表示されるボタン名を案内する", () => {
        DisplayMessages.activate("ja");
        const [reusePoint, , overridePoint] = TutorialContent.find("shared-column").points;

        expect(reusePoint).toContain(`「${t`Reuse existing column`}」`);
        expect(overridePoint).toContain("「名前の上書き」");
    });

    test("VSCode では公開サイトの動画を参照する", () => {
        window.vscodeApi = { postMessage: vi.fn(), getState: vi.fn(), setState: vi.fn() };

        expect(TutorialContent.find("shared-column").videoUrl)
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
    const initTree = (currentAutoOpen: boolean) => (
        <ThemeProvider theme={erdTheme} defaultMode="light" storageManager={null}>
            <UserPreferenceProvider store={store} resolver={resolver}>
                <TutorialProbe autoOpen={currentAutoOpen} />
            </UserPreferenceProvider>
        </ThemeProvider>
    );
    const { rerender, unmount } = render(initTree(autoOpen));
    const changeAutoOpen = (nextAutoOpen: boolean) => { rerender(initTree(nextAutoOpen)); };

    return { save, updateRef, changeAutoOpen, unmount };
};

const advance = (milliseconds: number) => { act(() => { vi.advanceTimersByTime(milliseconds); }); };
const isExpanded = () => (document.querySelector("video")!.closest(".MuiCollapse-hidden") == null);

describe("useTutorial", () => {
    const play = vi.fn(() => Promise.resolve());

    beforeEach(() => {
        vi.useFakeTimers();
        play.mockClear();
        // jsdom は動画の再生を実装していない
        vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    test("未読なら 0.5 秒待ってから自動で開き、閉じると既読を保存して再表示しない", () => {
        const { save } = renderProbe(true);

        advance(499);
        expect(screen.queryByRole("dialog")).toBeNull();

        advance(1);
        fireEvent.click(screen.getByRole("button", { name: "Got it" }));
        advance(2000);

        expect(screen.queryByRole("dialog")).toBeNull();
        expect(save).toHaveBeenCalledWith("tutorialProgress", "shared-column");
    });

    test("待機中に条件を満たさなくなったら開かず、未読のまま残す", () => {
        const { save, changeAutoOpen } = renderProbe(true);

        advance(300);
        changeAutoOpen(false);
        advance(2000);

        expect(screen.queryByRole("dialog")).toBeNull();
        expect(save).not.toHaveBeenCalled();
    });

    test("待機中に画面が閉じられたら、未読のまま残す", () => {
        const { save, unmount } = renderProbe(true);

        advance(300);
        unmount();
        advance(2000);

        expect(save).not.toHaveBeenCalled();
    });

    test("待機中にキー入力が始まったら開かず、未読のまま次の機会に開く", () => {
        const { save, changeAutoOpen } = renderProbe(true);

        advance(300);
        fireEvent.keyDown(document.body, { key: "u" });
        advance(2000);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(save).not.toHaveBeenCalled();

        changeAutoOpen(false);
        changeAutoOpen(true);
        advance(500);
        expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    test("自動で開いたときは、打鍵の途中で閉じないようボタンにフォーカスを置かない", () => {
        renderProbe(true);
        advance(1000);

        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Got it" })).not.toHaveFocus();
    });

    test("ヘルプから開いたときは、ボタンにフォーカスを置く", () => {
        renderProbe(true, "shared-column");

        fireEvent.click(screen.getByText("help"));
        advance(1000);

        expect(screen.getByRole("button", { name: "Got it" })).toHaveFocus();
    });

    test("既読なら自動では開かないが、ヘルプからは待たずに何度でも開ける", () => {
        const { save } = renderProbe(true, "shared-column");
        advance(2000);
        expect(screen.queryByRole("dialog")).toBeNull();

        fireEvent.click(screen.getByText("help"));
        expect(screen.getByRole("dialog")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Got it" }));
        expect(save).not.toHaveBeenCalled();
    });

    test("自動表示の条件を満たさなければ、未読でも開かない", () => {
        renderProbe(false);
        advance(2000);

        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("他のタブで見終えたら閉じる", () => {
        const { updateRef } = renderProbe(true);
        advance(500);
        expect(screen.getByRole("dialog")).toBeInTheDocument();

        act(() => { updateRef.current?.("shared-column"); });

        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("見出しを 0.5 秒見せてから動画を開き、開ききってから再生する", () => {
        renderProbe(true, "shared-column");
        fireEvent.click(screen.getByText("help"));
        expect(screen.getByText("About shared column definitions")).toBeInTheDocument();

        advance(300);
        advance(499);
        expect(isExpanded()).toBe(false);

        advance(1);
        expect(isExpanded()).toBe(true);
        expect(play).not.toHaveBeenCalled();

        advance(400);
        expect(play).toHaveBeenCalledTimes(1);
    });

    test("視差効果を減らす設定では、最初から全体を見せて自動再生しない", () => {
        vi.stubGlobal("matchMedia", (query: string) => {
            return { matches: query.includes("reduce"), addListener: vi.fn(), removeListener: vi.fn() };
        });
        renderProbe(true, "shared-column");

        fireEvent.click(screen.getByText("help"));
        expect(isExpanded()).toBe(true);
        advance(2000);

        expect(play).not.toHaveBeenCalled();
    });

    test("動画を読み込めないときは動画だけを消し、説明とマニュアルへのリンクは残す", () => {
        renderProbe(true);
        advance(500);

        fireEvent.error(document.querySelector("video")!);
        // 各段階のタイマーは前の段階の描画後に始まるため、分けて進める
        [300, 500, 400].forEach(milliseconds => advance(milliseconds));

        expect(document.querySelector("video")).toBeNull();
        expect(screen.getByText(/Reuse existing column/)).toBeVisible();
        expect(screen.getByRole("link", { name: "Read more in the manual" })).toBeInTheDocument();
    });
});
