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

describe("EditLockStatus.reconcileExternalChange", () => {
    test.each([
        { current: "off", editLockEnabled: false, isEditing: false, expected: "off" },
        { current: "off", editLockEnabled: false, isEditing: true, expected: "off" },
        { current: "off", editLockEnabled: true, isEditing: false, expected: "locked" },
        { current: "off", editLockEnabled: true, isEditing: true, expected: "unlocked" },
        { current: "locked", editLockEnabled: false, isEditing: false, expected: "off" },
        { current: "locked", editLockEnabled: false, isEditing: true, expected: "off" },
        { current: "locked", editLockEnabled: true, isEditing: false, expected: "locked" },
        { current: "locked", editLockEnabled: true, isEditing: true, expected: "locked" },
        { current: "unlocked", editLockEnabled: false, isEditing: false, expected: "off" },
        { current: "unlocked", editLockEnabled: false, isEditing: true, expected: "off" },
        { current: "unlocked", editLockEnabled: true, isEditing: false, expected: "unlocked" },
        { current: "unlocked", editLockEnabled: true, isEditing: true, expected: "unlocked" }
    ] as const)(
        "$current / 機能 $editLockEnabled / 編集中 $isEditing → $expected",
        ({ current, editLockEnabled, isEditing, expected }) => {
            expect(EditLockStatus.reconcileExternalChange(current, editLockEnabled, isEditing)).toBe(expected);
        }
    );
});
