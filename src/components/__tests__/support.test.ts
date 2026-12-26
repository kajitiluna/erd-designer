import { afterEach, describe, expect, test } from "vitest";

import { isTextInputFocused } from "~/components/support";

afterEach(() => { document.body.innerHTML = ""; });

const focusElement = (html: string) => {
    document.body.innerHTML = html;
    (document.body.firstElementChild as HTMLElement).focus();
};

describe("isTextInputFocused", () => {
    test.each(["<input>", "<input type='number'>", "<textarea></textarea>"])("文字を入力できる %s は対象", html => {
        focusElement(html);
        expect(isTextInputFocused()).toBe(true);
    });

    test.each(["<input type='checkbox'>", "<input type='radio'>", "<button></button>"])("%s は対象外", html => {
        focusElement(html);
        expect(isTextInputFocused()).toBe(false);
    });
});
