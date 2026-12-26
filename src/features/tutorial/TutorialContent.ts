import type { TutorialId } from "~/components/user-preference/TutorialProgress";
import type { TutorialLanguageType } from "~/features/tutorial/TutorialLanguage";

type TutorialContentType = {
    title: string,
    /** One sentence shown with the title before the video and the points open. */
    summary: string,
    points: readonly string[],
    videoUrl: string,
    manualUrl: string,
    manualLabel: string,
    closeLabel: string
};

type TutorialContent = {
    find: (tutorialId: TutorialId, language: TutorialLanguageType) => TutorialContentType
};

const find = (tutorialId: TutorialId, language: TutorialLanguageType): TutorialContentType => {
    const text = TEXTS[tutorialId][language];

    return {
        ...text,
        ...COMMON_LABELS[language],
        // 公開済みの拡張機能も同じ URL を参照し続けるため、ファイル名は変えずに中身だけを差し替える
        videoUrl: `${videoBaseUrl()}/tutorial/${tutorialId}_${language}.mp4`,
        manualUrl: `https://github.com/kajitiluna/erd-designer/wiki/${text.manualPage}`
    };
};

// 拡張機能には動画を同梱しないため、VSCode では公開サイトのものを参照する。
const videoBaseUrl = (): string => {
    if (window.vscodeApi != null) {
        return "https://kajitiluna.github.io/erd-designer";
    }

    return import.meta.env.BASE_URL.replace(/\/$/, "");
};

type TutorialText = { title: string, summary: string, points: readonly string[], manualPage: string };

const TEXTS: Record<TutorialId, Record<TutorialLanguageType, TutorialText>> = {
    "shared-column": {
        ja: {
            title: "カラムの共有定義について",
            summary: "同じカラムは、共有して使い回せます。",
            points: [
                "「Reuse existing column」から、他のテーブルで作ったカラムを選べます。",
                "共有したカラムの名前や型を変えると、使っているすべてのテーブルに反映されます。",
                "1か所だけ名前を変えたいときは「Override Names」に入力します。"
            ],
            manualPage: "JP%E2%80%908.-Column-Share-and-Group"
        },
        en: {
            title: "About shared column definitions",
            summary: "Define a column once, reuse it everywhere.",
            points: [
                "\"Reuse existing column\" lets you pick a column you already made in another table.",
                "Changing the name or type of a shared column updates every table that uses it.",
                "To rename it in one place only, fill in \"Override Names\"."
            ],
            manualPage: "EN%E2%80%908.-Column-Share-and-Group"
        }
    }
} as const;

const COMMON_LABELS: Record<TutorialLanguageType, { manualLabel: string, closeLabel: string }> = {
    ja: { manualLabel: "マニュアルで詳しく見る", closeLabel: "閉じる" },
    en: { manualLabel: "Read more in the manual", closeLabel: "Got it" }
} as const;

const TutorialContent: TutorialContent = { find } as const;

export default TutorialContent;
