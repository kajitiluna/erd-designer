export type TutorialLanguageType = "ja" | "en";

/** Decides the language of tutorials, the only part of the UI that is translated. */
type TutorialLanguage = {
    /** Language of the running environment: VSCode's display language if embedded there, otherwise the browser's. */
    current: () => TutorialLanguageType,
    /** Japanese only for a Japanese language tag; anything else, including an unknown language, is English. */
    resolve: (languageTag: string | undefined) => TutorialLanguageType
};

const current = (): TutorialLanguageType => {
    return resolve(window.erdDisplayLanguage ?? window.navigator.language);
};

const resolve = (languageTag: string | undefined): TutorialLanguageType => {
    if (languageTag == null) {
        return "en";
    }

    const primaryLanguage = languageTag.toLowerCase().split(/[-_]/)[0];
    return (primaryLanguage === "ja") ? "ja" : "en";
};

const TutorialLanguage: TutorialLanguage = { current, resolve } as const;

export default TutorialLanguage;
