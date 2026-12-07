import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import TableDdlTemplateView from "~/features/editor/TableDdlTemplateView";
import TableDdlTemplateModel from "~/models/TableDdlTemplateModel";

type FakeSetting = { tableDdlTemplates: TableDdlTemplateModel[], update: (args: { tableDdlTemplates: TableDdlTemplateModel[] }) => FakeSetting };

const initFakeSetting = (templates: TableDdlTemplateModel[]): FakeSetting => {
    return {
        tableDdlTemplates: templates,
        update: (args) => { return initFakeSetting(args.tableDdlTemplates); }
    };
};

const initTemplates = () => {
    return [
        TableDdlTemplateModel.toObject({
            templateId: "t1", name: "updated_at trigger", tableNamePattern: "^user", columnNamePattern: "updated_at",
            prologue: "CREATE FUNCTION f();", tableQuery: "CREATE TRIGGER trg_${simpleTable};"
        }),
        TableDdlTemplateModel.toObject({ templateId: "t2", name: "grant", enabled: false, tableQuery: "GRANT ${table};" }),
        TableDdlTemplateModel.toObject({ templateId: "t3", name: "third" })
    ];
};

const renderView = (templates: TableDdlTemplateModel[] = initTemplates()) => {
    const updateErdSetting = vi.fn();
    const holder = {
        current: () => { return { erdSettingModel: initFakeSetting(templates) }; },
        updateErdSetting
    } as unknown as ErdDocumentsHolder;
    const onClose = vi.fn();

    render(
        <ErdDocumentsHolderContext.Provider value={holder}>
            <TableDdlTemplateView isOpen onClose={onClose} />
        </ErdDocumentsHolderContext.Provider>
    );

    return { updateErdSetting, onClose };
};

const row = (name: string) => screen.getByRole("row", { name: new RegExp(name) });
const isSelected = (name: string) => row(name).textContent?.includes("✔") === true;
const lastSaved = (updateErdSetting: ReturnType<typeof vi.fn>): TableDdlTemplateModel[] => {
    const calls = updateErdSetting.mock.calls;
    return calls[calls.length - 1][0].tableDdlTemplates;
};

const flush = async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
};

describe("TableDdlTemplateView 一覧", () => {
    test("空のときは (No items) と選択案内を表示する", () => {
        renderView([]);

        expect(screen.getByText("(No items)")).toBeInTheDocument();
        expect(screen.getByText("Select DDL template.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
    });

    test("名前・テーブル・カラムを表示し、未指定は (all) / (any) になる", () => {
        renderView();

        expect(row("updated_at trigger")).toHaveTextContent("^user");
        expect(row("updated_at trigger")).toHaveTextContent("updated_at");
        expect(row("grant")).toHaveTextContent("(all)");
        expect(row("grant")).toHaveTextContent("(any)");
    });

    test("行を選択すると ✔ と Prologue / Per-table query が表示される", () => {
        renderView();
        expect(isSelected("updated_at trigger")).toBe(false);

        fireEvent.click(row("updated_at trigger"));

        expect(isSelected("updated_at trigger")).toBe(true);
        expect(screen.getByLabelText("Prologue (output once)")).toHaveValue("CREATE FUNCTION f();");
        expect(screen.getByLabelText("Per-table query")).toHaveValue("CREATE TRIGGER trg_${simpleTable};");
    });

    test("Use チェックボックスは選択を変えずに enabled を保存する", () => {
        const { updateErdSetting } = renderView();

        const checkbox = within(row("grant")).getByRole("checkbox");
        expect(checkbox).not.toBeChecked();
        fireEvent.click(checkbox);

        expect(isSelected("grant")).toBe(false);
        expect(checkbox).toBeChecked();
        const saved = lastSaved(updateErdSetting);
        expect(saved.map(template => template.enabled)).toEqual([true, true, true]);
    });

    test("Alt ではなく Ctrl+ArrowDown で行を入れ替えて保存する", async () => {
        const { updateErdSetting } = renderView();
        await flush();

        fireEvent.keyDown(row("updated_at trigger"), { key: "ArrowDown", ctrlKey: true });

        expect(lastSaved(updateErdSetting).map(template => template.templateId)).toEqual(["t2", "t1", "t3"]);
        expect(isSelected("updated_at trigger")).toBe(true);
    });

    test("ドラッグ&ドロップで順序を入れ替えて保存する", () => {
        const { updateErdSetting } = renderView();
        const dataTransfer = { effectAllowed: "", dropEffect: "", setData: vi.fn() };

        fireEvent.dragStart(row("updated_at trigger"), { dataTransfer });
        fireEvent.dragOver(row("third"), { dataTransfer });
        fireEvent.drop(row("third"), { dataTransfer });

        expect(lastSaved(updateErdSetting).map(template => template.templateId)).toEqual(["t2", "t3", "t1"]);
    });

    test("Close ボタンで onClose を呼ぶ", () => {
        const { onClose } = renderView();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe("TableDdlTemplateView 追加・編集・削除", () => {
    test("Add で編集ダイアログから新規追加して保存する", () => {
        const { updateErdSetting } = renderView();

        fireEvent.click(screen.getByRole("button", { name: "Add" }));
        const okButton = screen.getByRole("button", { name: "OK" });
        expect(okButton).toBeDisabled();

        fireEvent.change(screen.getByRole("textbox", { name: /^Name/ }), { target: { value: "new one" } });
        fireEvent.change(screen.getByRole("textbox", { name: "Per-table query" }), { target: { value: "SELECT 1;" } });
        fireEvent.click(okButton);

        const saved = lastSaved(updateErdSetting);
        expect(saved).toHaveLength(4);
        expect(saved[3].name).toBe("new one");
        expect(saved[3].tableQuery).toBe("SELECT 1;");
        expect(isSelected("new one")).toBe(true);
    });

    test("Edit で内容を変更して保存する (templateId は維持)", () => {
        const { updateErdSetting } = renderView();

        fireEvent.doubleClick(row("grant"));
        fireEvent.change(screen.getByRole("textbox", { name: /^Name/ }), { target: { value: "grant all" } });
        fireEvent.click(screen.getByRole("button", { name: "OK" }));

        const saved = lastSaved(updateErdSetting);
        expect(saved.map(template => template.templateId)).toEqual(["t1", "t2", "t3"]);
        expect(saved[1].name).toBe("grant all");
        expect(isSelected("grant all")).toBe(true);
    });

    test("不正な正規表現は警告を表示し OK を無効にする", () => {
        renderView();

        fireEvent.click(screen.getByRole("button", { name: "Add" }));
        fireEvent.change(screen.getByRole("textbox", { name: /^Name/ }), { target: { value: "bad" } });
        expect(screen.getByRole("button", { name: "OK" })).toBeEnabled();

        fireEvent.change(screen.getByRole("textbox", { name: "Table name regex" }), { target: { value: "(" } });

        expect(screen.getByText(/Invalid regular expression:/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    });

    test("編集ダイアログにプレースホルダの説明を表示する", () => {
        renderView();

        fireEvent.click(screen.getByRole("button", { name: "Add" }));

        expect(screen.getByText("${simpleTable}")).toBeInTheDocument();
        expect(screen.getByText("Placeholders apply to Per-table query only.")).toBeInTheDocument();
    });

    test("Delete は確認後に削除して保存する", () => {
        const { updateErdSetting } = renderView();

        fireEvent.click(row("grant"));
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(screen.getByText(/Are you sure to delete the DDL template 'grant'/)).toBeInTheDocument();
        expect(updateErdSetting).not.toHaveBeenCalled();

        const confirmDialog = screen.getByRole("dialog", { name: "Delete DDL template?" });
        fireEvent.click(within(confirmDialog).getByRole("button", { name: "Delete" }));

        expect(lastSaved(updateErdSetting).map(template => template.templateId)).toEqual(["t1", "t3"]);
        expect(screen.queryByRole("row", { name: /grant/ })).toBeNull();
    });

    test("Delete の確認で Cancel すると削除しない", () => {
        const { updateErdSetting } = renderView();

        fireEvent.click(row("grant"));
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

        expect(updateErdSetting).not.toHaveBeenCalled();
        expect(row("grant")).toBeInTheDocument();
    });
});
