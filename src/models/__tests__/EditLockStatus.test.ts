import { describe, expect, test } from "vitest";

import EditLockStatus from "~/models/EditLockStatus";

describe("EditLockStatus.reconcile", () => {
    test.each([
        { current: "off", editLockEnabled: false, expected: "off" },
        { current: "locked", editLockEnabled: false, expected: "off" },
        { current: "unlocked", editLockEnabled: false, expected: "off" },
        { current: "off", editLockEnabled: true, expected: "locked" },
        { current: "locked", editLockEnabled: true, expected: "locked" },
        { current: "unlocked", editLockEnabled: true, expected: "unlocked" }
    ] as const)("$current / 機能 $editLockEnabled → $expected", ({ current, editLockEnabled, expected }) => {
        expect(EditLockStatus.reconcile(current, editLockEnabled)).toBe(expected);
    });
});
