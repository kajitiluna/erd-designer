import { i18n } from "@lingui/core";
import { t } from "@lingui/core/macro";

import type { TutorialId } from "~/components/user-preference/TutorialProgress";

type TutorialContentType = {
    title: string,
    /** One sentence shown with the title before the video and the points open. */
    summary: string,
    points: readonly string[],
    videoUrl: string,
    manualUrl: string
};

type TutorialContent = {
    /** Returns the content in the display language. */
    find: (tutorialId: TutorialId) => TutorialContentType
};

const find = (tutorialId: TutorialId): TutorialContentType => {
    const { manualPages, ...text } = TEXT_INITIALIZERS[tutorialId]();
    const language = (i18n.locale === "ja") ? "ja" : "en";

    return {
        ...text,
        // 公開済みの拡張機能も同じ URL を参照し続けるため、ファイル名は変えずに中身だけを差し替える
        videoUrl: `${videoBaseUrl()}/tutorial/${tutorialId}_${language}.mp4`,
        manualUrl: `https://github.com/kajitiluna/erd-designer/wiki/${manualPages[language]}`
    };
};

// 拡張機能には動画を同梱しないため、VSCode では公開サイトのものを参照する。
const videoBaseUrl = (): string => {
    if (window.vscodeApi != null) {
        return "https://kajitiluna.github.io/erd-designer";
    }

    return import.meta.env.BASE_URL.replace(/\/$/, "");
};

type TutorialText = {
    title: string,
    summary: string,
    points: readonly string[],
    manualPages: { ja: string, en: string }
};

const initSharedColumnText = (): TutorialText => {
    return {
        title: t`About shared column definitions`,
        summary: t`Define a column once, reuse it everywhere.`,
        points: [
            t`"Reuse existing column" lets you pick a column you already made in another table.`,
            t`Changing the name or type of a shared column updates every table that uses it.`,
            t`To rename it in one place only, fill in "Override Names".`
        ],
        manualPages: {
            ja: "JP%E2%80%908.-Column-Share-and-Group",
            en: "EN%E2%80%908.-Column-Share-and-Group"
        }
    };
};

// 表示言語が決まる前に文言を確定させないよう、関数のまま保持する
const TEXT_INITIALIZERS: Record<TutorialId, () => TutorialText> = {
    "shared-column": initSharedColumnText
} as const;

const TutorialContent: TutorialContent = { find } as const;

export default TutorialContent;
