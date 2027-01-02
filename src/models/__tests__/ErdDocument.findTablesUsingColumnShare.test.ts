import { describe, expect, test } from "vitest";

import ColorValue from "~/models/ColorValue";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import ErdDocument from "~/models/ErdDocument";
import TableViewModel from "~/models/TableViewModel";
import type ColumnEntry from "~/models/database/ColumnEntry";
import ColumnGroupModel from "~/models/database/ColumnGroupModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import StructColumnShareModel from "~/models/database/StructColumnShareModel";
import TableModel from "~/models/database/TableModel";

const initTableView = (tableName: string, columnEntries: ColumnEntry[]) => {
    return new TableViewModel({
        tableModel: new TableModel({ tableModelId: tableName, physicalName: tableName, columnEntries }),
        corner: { top: 0, left: 0 },
        headerColor: { background: ColorValue.WHITE, foreground: ColorValue.BLACK }
    });
};
const single = (columnModelId: string): ColumnEntry => { return { modelType: "single", columnModelId }; };
const target = (columnModelId: string) => new SimpleColumnModel({ columnModelId, columnShareModelId: "target" });

const ERD_DOCUMENT = ErdDocument.create({
    documentName: "test", databaseSettingModel: DatabaseSettingModel.create("bigquery"),
    tableViewModels: [
        initTableView("direct", [single("direct-1"), single("direct-2")]),
        initTableView("by_group", [{ modelType: "group", columnGroupId: "group" }]),
        initTableView("by_struct", [single("outer")]),
        initTableView("unrelated", [single("other")])
    ],
    columnGroupModels: [new ColumnGroupModel({ columnGroupId: "group", groupName: "group", columnModelIds: ["grouped"] })],
    structShareModels: [
        new StructColumnShareModel({
            structShareModelId: "outer-share", physicalName: "outer", columnEntries: [single("inner")]
        }),
        // inner は自身を含む循環定義。走査が終わることも合わせて確かめる
        new StructColumnShareModel({
            structShareModelId: "inner-share", physicalName: "inner", columnEntries: [single("inner"), single("nested")]
        })
    ],
    columnModels: [
        target("direct-1"), target("direct-2"), target("grouped"), target("nested"),
        new StructColumnModel({ columnModelId: "outer", structShareModelId: "outer-share" }),
        new StructColumnModel({ columnModelId: "inner", structShareModelId: "inner-share" }),
        new SimpleColumnModel({ columnModelId: "other", columnShareModelId: "other-share" })
    ]
});

describe("ErdDocument.findTablesUsingColumnShare", () => {
    test("直接・グループ・入れ子の struct 経由の利用を、テーブルごとに 1 回だけ数える", () => {
        const tableNames = ERD_DOCUMENT.findTablesUsingColumnShare("target").map(table => table.physicalName);

        expect([...tableNames].sort()).toEqual(["by_group", "by_struct", "direct"]);
    });

    test("使われていない定義は空", () => {
        expect(ERD_DOCUMENT.findTablesUsingColumnShare("unknown")).toEqual([]);
    });
});
