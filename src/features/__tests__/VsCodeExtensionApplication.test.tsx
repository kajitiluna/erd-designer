import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ERD_MESSAGE_EVENT_SOURCE } from "~/components/constant";
import { render } from "~/components/i18n/__tests__/render";
import VsCodeExtensionApplication from "~/features/VsCodeExtensionApplication";

const sendInitMessage = (jsonContext: string) => {
    const message = new MessageEvent("message", {
        data: {
            eventSource: ERD_MESSAGE_EVENT_SOURCE, messageType: "init",
            documentUri: "file:///broken.erd", jsonContext
        }
    });

    fireEvent(window, message);
};

describe("VsCodeExtensionApplication", () => {
    test("壊れたファイルを最初に開くと、読み込み中のまま止まらず失敗を表示し、ファイルへ保存し返さない", () => {
        const postMessage = vi.fn();
        const vscodeApi = { postMessage, getState: vi.fn(), setState: vi.fn() } as unknown as VsCodeApi;

        render(<VsCodeExtensionApplication vscodeApi={vscodeApi} />);
        expect(screen.getByRole("progressbar")).toBeInTheDocument();

        sendInitMessage("{broken");

        expect(screen.getByText("Failed to load erd file.")).toBeInTheDocument();
        expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
        expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ messageType: "save" }));
    });
});
