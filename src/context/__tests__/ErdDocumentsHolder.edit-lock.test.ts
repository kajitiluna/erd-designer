import { describe, expect, test, vi } from "vitest";

import { ErdDocumentsHolder } from "~/context/ErdDocumentsHolderContext";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import ErdDocument from "~/models/ErdDocument";
import ErdSettingModel from "~/models/ErdSettingModel";

const initDocument = (documentName: string): ErdDocument => {
    return ErdDocument.create({
        documentName,
        erdSettingModel: ErdSettingModel.create(documentName),
        databaseSettingModel: DatabaseSettingModel.create("postgres"),
        tableViewModels: [], columnModels: [], columnGroupModels: [], relationViewModels: []
    });
};

const initHolder = (editable: boolean) => {
    const documents = [initDocument("first"), initDocument("second"), initDocument("third")];
    const updateDocument = vi.fn();
    // 前後に履歴がある位置に置き、undo / redo のどちらも本来は可能な状態にする
    const holder = new ErdDocumentsHolder(documents, 1, updateDocument, editable);

    return { holder, updateDocument };
};

const updateSetting = (holder: ErdDocumentsHolder) => {
    const nextSetting = holder.current().erdSettingModel.update({ showRelationNames: false, editLockEnabled: true });
    holder.updateErdSetting(nextSetting, "test");
};

describe("ErdDocumentsHolder の編集ロック", () => {
    test("編集できるときは更新・undo・redo を反映する", () => {
        const { holder, updateDocument } = initHolder(true);

        updateSetting(holder);
        holder.undo();
        holder.redo();

        expect(holder.canUndo()).toBe(true);
        expect(holder.canRedo()).toBe(true);
        expect(updateDocument).toHaveBeenCalledTimes(3);
    });

    test("ロック中は更新・undo・redo を無視する", () => {
        const { holder, updateDocument } = initHolder(false);

        updateSetting(holder);
        holder.undo();
        holder.redo();
        const duplicatedIds = holder.duplicateTables(["any"]);

        expect(holder.canUndo()).toBe(false);
        expect(holder.canRedo()).toBe(false);
        expect(duplicatedIds).toEqual([]);
        expect(updateDocument).not.toHaveBeenCalled();
    });

    test("外部からの変更はロック中でも反映する", () => {
        const { holder, updateDocument } = initHolder(false);
        const external = initDocument("external");

        holder.update(external, "external");

        expect(updateDocument).toHaveBeenCalledTimes(1);
        const [documents, cursor] = updateDocument.mock.calls[0];
        expect(documents[cursor]).toBe(external);
    });
});
