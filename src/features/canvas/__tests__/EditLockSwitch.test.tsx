import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { render } from "~/components/i18n/__tests__/render";
import EditLockContext from "~/context/EditLockContext";
import EditLockSwitch from "~/features/canvas/EditLockSwitch";
import EditLockStatus from "~/models/EditLockStatus";

// スイッチは編集の登録を使わない
const trackEditing = () => {
    return () => { /* 使わない */ };
};

const StatefulSwitch = ({ initialStatus }: { initialStatus: EditLockStatus }) => {
    const [editLockStatus, updateEditLock] = React.useState<EditLockStatus>(initialStatus);

    return (
        <EditLockContext.Provider value={{ editLockStatus, updateEditLock, trackEditing }}>
            <EditLockSwitch />
        </EditLockContext.Provider>
    );
};

const findSwitch = () => screen.getByRole("switch", { name: "Allow editing" });

describe("EditLockSwitch", () => {
    test("編集ロック機能が off のときは何も表示しない", () => {
        const { container } = render(<StatefulSwitch initialStatus="off" />);

        expect(container).toBeEmptyDOMElement();
    });

    test("ロック中は off、解除中は on を示し、スイッチで切り替わる", () => {
        render(<StatefulSwitch initialStatus="locked" />);
        expect(findSwitch()).not.toBeChecked();

        fireEvent.click(findSwitch());
        expect(findSwitch()).toBeChecked();

        fireEvent.click(findSwitch());
        expect(findSwitch()).not.toBeChecked();
    });

    test("アイコンを押すとその側の状態になり、現在側を押しても変わらない", () => {
        render(<StatefulSwitch initialStatus="locked" />);

        fireEvent.click(screen.getByTestId("EditOffIcon"));
        expect(findSwitch()).not.toBeChecked();

        fireEvent.click(screen.getByTestId("EditIcon"));
        expect(findSwitch()).toBeChecked();

        fireEvent.click(screen.getByTestId("EditIcon"));
        expect(findSwitch()).toBeChecked();
    });

    test.each([
        { status: "locked", iconId: "EditOffIcon", expected: /^Not editable \(current\)/ },
        { status: "locked", iconId: "EditIcon", expected: /^Editable.*unlock/ },
        { status: "unlocked", iconId: "EditOffIcon", expected: /^Not editable.*lock/ },
        { status: "unlocked", iconId: "EditIcon", expected: /^Editable \(current\)/ }
    ] as const)("$status で $iconId に乗せると、その側の意味を表示する", async ({ status, iconId, expected }) => {
        render(<StatefulSwitch initialStatus={status} />);

        fireEvent.mouseOver(screen.getByTestId(iconId));

        expect((await screen.findByRole("tooltip")).textContent).toMatch(expected);
    });
});
