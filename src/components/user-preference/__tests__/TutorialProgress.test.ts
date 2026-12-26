import { describe, test, expect } from "vitest";

import TutorialProgress from "~/components/user-preference/TutorialProgress";

describe("TutorialProgress", () => {
    test("serialize した値を復元できる", () => {
        const serialized = TutorialProgress.serialize(["shared-column"]);

        expect(TutorialProgress.toObject(serialized)).toEqual(["shared-column"]);
    });

    test.each([null, undefined, "", "unknown", 1, {}, ["shared-column"]])("不正値 %j は未読として扱う", (value) => {
        expect(TutorialProgress.toObject(value)).toEqual([]);
    });

    test("未知の ID は無視し、重複は 1 つにまとめる", () => {
        expect(TutorialProgress.toObject("unknown,shared-column,shared-column")).toEqual(["shared-column"]);
    });
});
