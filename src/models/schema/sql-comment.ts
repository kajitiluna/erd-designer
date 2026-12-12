/** Builds SQL comments whose user-supplied text cannot break out of the comment. */
type SqlComment = {
    /** Text placed after an existing `--` prefix. Line breaks become spaces so the text stays on the comment line. */
    inline: (text: string) => string,
    /** A `--` line comment. */
    line: (text: string) => string,
    /** A single-line block comment. Comment delimiters in the text are split with a space and line breaks become spaces. */
    block: (text: string) => string
};

const toLineComment = (text: string): string => {
    return `-- ${toInlineText(text)}`;
};

const toBlockComment = (text: string): string => {
    // 閉じ記号だけでなく開始記号も分断する。PostgreSQL はブロックコメントを入れ子として数えるため、
    // 本文に開始記号が残ると末尾の閉じ記号がその内側を閉じるだけになり、コメントが終わらない。
    const neutralized = toInlineText(text).replaceAll("*/", "* /").replaceAll("/*", "/ *");
    return `/* ${neutralized} */`;
};

const toInlineText = (text: string): string => {
    return text.replace(/\r\n|\r|\n/g, " ");
};

const SqlComment: SqlComment = { inline: toInlineText, line: toLineComment, block: toBlockComment } as const;

export default SqlComment;
