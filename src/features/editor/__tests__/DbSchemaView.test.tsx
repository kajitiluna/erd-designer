import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { render } from "~/components/i18n/__tests__/render";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import DbSchemaView from "~/features/editor/DbSchemaView";
import DbSchemaConfig from "~/models/DbSchemaConfig";
import DbSchemaModel from "~/models/database/DbSchemaModel";

const initHolder = (schemas: DbSchemaModel[]) => {
    const schemaConfig = DbSchemaConfig.create({ defaultSchemaId: "", schemas });
    return {
        current: () => { return { schemaConfig }; }
    } as unknown as ErdDocumentsHolder;
};

const renderView = (schemas: DbSchemaModel[]) => {
    render(
        <ErdDocumentsHolderContext.Provider value={initHolder(schemas)}>
            <DbSchemaView isOpen onClose={() => { }} />
        </ErdDocumentsHolderContext.Provider>
    );
};

const row = (name: string) => screen.getByRole("row", { name: new RegExp(name) });

describe("DbSchemaView 選択列", () => {
    test("選択した行にだけ ✔ を表示する", () => {
        renderView([DbSchemaModel.create("public", ""), DbSchemaModel.create("audit", "")]);
        expect(row("public").textContent).not.toContain("✔");

        fireEvent.click(within(row("public")).getByText("public"));

        expect(row("public").textContent).toContain("✔");
        expect(row("audit").textContent).not.toContain("✔");
    });

    test("スキーマが無いときは (No schemas) を表示する", () => {
        renderView([]);

        expect(screen.getByText("(No schemas)")).toHaveAttribute("colspan", "4");
    });
});
