export type DisplayLanguageType = "ja" | "en";

/** Decides the language the UI is displayed in. */
type DisplayLanguage = {
    /**
     * Language of the running environment. The `lang` query parameter wins over the display language of VSCode,
     * which wins over the language of the browser.
     */
    current: () => DisplayLanguageType,
    /**
     * Uses the requested language if it is supported, and the language of the environment otherwise.
     * An environment in any language other than Japanese is displayed in English.
     */
    resolve: (requestedTag: string | null, environmentTag: string | undefined) => DisplayLanguageType
};

/** Name of the query parameter that overrides the language of the environment. */
export const LANGUAGE_QUERY_PARAMETER = "lang";

const current = (): DisplayLanguageType => {
    const requestedTag = new URLSearchParams(window.location.search).get(LANGUAGE_QUERY_PARAMETER);
    const environmentTag = window.erdDisplayLanguage ?? window.navigator.language;

    return resolve(requestedTag, environmentTag);
};

const resolve = (requestedTag: string | null, environmentTag: string | undefined): DisplayLanguageType => {
    return findSupported(requestedTag) ?? findSupported(environmentTag) ?? "en";
};

const findSupported = (languageTag: string | null | undefined): DisplayLanguageType | null => {
    if (languageTag == null) {
        return null;
    }

    const primaryLanguage = languageTag.toLowerCase().split(/[-_]/)[0];
    return ((primaryLanguage === "ja") || (primaryLanguage === "en")) ? primaryLanguage : null;
};

const DisplayLanguage: DisplayLanguage = { current, resolve } as const;

export default DisplayLanguage;
