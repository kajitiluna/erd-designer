import { i18n } from "@lingui/core";
import { compileMessage } from "@lingui/message-utils/compileMessage";

import type { DisplayLanguageType } from "~/components/i18n/DisplayLanguage";
import { messages as japaneseMessages } from "~/locales/ja.po";

/** Switches the messages of the whole application. */
type DisplayMessages = {
    /** Must be called before the first render, because messages cannot be resolved without an active language. */
    activate: (language: DisplayLanguageType) => void
};

const activate = (language: DisplayLanguageType): void => {
    // 英語は翻訳ファイルを持たず、ソースコードの原文を実行時に解釈する。
    // 本番ビルドの Lingui は解釈処理を含まないため、明示的に渡さないと {tableName} などが置き換わらない。
    i18n.setMessagesCompiler(compileMessage);
    i18n.load({ en: {}, ja: japaneseMessages });
    i18n.activate(language);
};

const DisplayMessages: DisplayMessages = { activate } as const;

export default DisplayMessages;
