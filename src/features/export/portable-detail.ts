import { expandColumnRows } from "~/models/column-row-expansion";
import ColumnModel from "~/models/database/ColumnModel";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import StructColumnShareModel from "~/models/database/StructColumnShareModel";
import { overrideColumnName } from "~/models/database/support";
import TableModel from "~/models/database/TableModel";
import ErdDocument from "~/models/ErdDocument";

/** A check box of a dialog, shown with its state. */
type PortableAttribute = { label: string, checked: boolean };

/** Physical and logical name; the logical one is null while the document does not display logical names. */
type PortableNames = { physicalName: string, logicalName: string | null };

type PortableColumnBase = {
    rowId: string,
    /** Depth in STRUCT columns, 0 = directly in the table. */
    nestCount: number,
    /** Column group that brings the column into the table; empty when it is defined directly. */
    groupName: string,
    /** Names in effect, with the column's own override applied over the shared definition. */
    names: PortableNames,
    /** The column's own names; an empty name means that the shared definition applies. */
    overrideNames: PortableNames,
    sharedNames: PortableNames,
    columnType: string,
    foreignKey: boolean,
    primaryKey: boolean,
    notNull: boolean,
    unique: boolean,
    attributes: readonly PortableAttribute[],
    description: string
};

type PortableSimpleColumnDetail = PortableColumnBase & {
    kind: "simple",
    typeName: string,
    precision: string | null,
    scale: string | null,
    typeAttributes: readonly PortableAttribute[],
    defaultValue: string,
    checkExpression: string,
    characterSet: string | null,
    collate: string | null,
    optionExpression: string
};

type PortableStructColumnDetail = PortableColumnBase & { kind: "struct" };

type PortableColumnDetail = PortableSimpleColumnDetail | PortableStructColumnDetail;

type PortableKeyColumn = {
    name: string,
    columnType: string,
    sortOrder: string | null,
    nullsOrder: string | null
};

type PortableKeyDetail = {
    name: string,
    description: string,
    /** Kind of the key, e.g. "UNIQUE", "BTREE", "CLUSTERED". */
    options: readonly string[],
    columns: readonly PortableKeyColumn[]
};

/**
 * Definition of a table as its view-only dialog shows it.
 * A null value is an item the database does not support, so that the viewer needs no knowledge of databases;
 * an empty string is a supported item that is not set.
 */
export type PortableTableDetail = {
    schemaName: string | null,
    names: PortableNames,
    /** Rows in canvas order: the members of a STRUCT column directly follow it with a larger `nestCount`. */
    columns: readonly PortableColumnDetail[],
    uniqueKeys: readonly PortableKeyDetail[] | null,
    indexes: readonly PortableKeyDetail[] | null,
    checkExpression: string,
    characterSet: string | null,
    collate: string | null,
    definitionExpression: string,
    optionExpression: string
};

type PortableDetail = {
    table: (erdDocument: ErdDocument, tableModel: TableModel) => PortableTableDetail
};

const toTableDetail = (erdDocument: ErdDocument, tableModel: TableModel): PortableTableDetail => {
    const database = erdDocument.getDatabase();
    const dbSchema = erdDocument.findSchema(tableModel.schemaId);
    const supportsSchema = database.supportsSchema && erdDocument.schemaConfig.hasSchemas();
    const supportsCharacterSet = database.supportsTableCollate && database.editableCharacterSet;

    return {
        schemaName: supportsSchema ? (dbSchema?.schemaName ?? "") : null,
        names: toNames(erdDocument, tableModel),
        columns: toColumnDetails(erdDocument, tableModel),
        uniqueKeys: database.uniqueKeySupport.supportsUniqueKey ? toUniqueKeyDetails(erdDocument, tableModel) : null,
        indexes: database.tableIndexSupport.supportsIndex ? toIndexDetails(erdDocument, tableModel) : null,
        checkExpression: tableModel.checkExpression,
        characterSet: supportsCharacterSet ? tableModel.characterSet : null,
        collate: database.supportsTableCollate ? tableModel.collate : null,
        definitionExpression: tableModel.definitionExpression,
        optionExpression: tableModel.optionExpression
    };
};

const toNames = (
    erdDocument: ErdDocument, named: { physicalName: string, logicalName: string }
): PortableNames => {
    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();

    return { physicalName: named.physicalName, logicalName: withLogicalName ? named.logicalName : null };
};

const toColumnDetails = (erdDocument: ErdDocument, tableModel: TableModel): PortableColumnDetail[] => {
    return tableModel.columnEntries.flatMap(columnEntry => {
        const entryTable = new TableModel({ columnEntries: [columnEntry] });
        const entryColumns = erdDocument.toAllColumnsWithStruct(entryTable);
        const columnGroup = (columnEntry.modelType === "group")
            ? erdDocument.findColumnGroupModel(columnEntry.columnGroupId) : null;
        const groupName = columnGroup?.groupName ?? "";

        return expandColumnRows(erdDocument, entryColumns)
            .map(row => {
                const position = { rowId: row.rowId, nestCount: row.nestCount, groupName };
                return ColumnModel.isSimpleColumn(row.columnModel)
                    ? toSimpleColumnDetail(erdDocument, tableModel, row.columnModel, position)
                    : toStructColumnDetail(erdDocument, row.columnModel, position);
            })
            .filter(column => column != null);
    });
};

type ColumnPosition = Pick<PortableColumnBase, "rowId" | "nestCount" | "groupName">;

const toSimpleColumnDetail = (
    erdDocument: ErdDocument, tableModel: TableModel, columnModel: SimpleColumnModel, position: ColumnPosition
): PortableSimpleColumnDetail | null => {
    const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId);
    if (columnShare == null) {
        return null;
    }

    const database = erdDocument.getDatabase();
    const columnType = columnShare.columnType;
    const isText = columnType.category === "text";
    const inChildRelation = erdDocument.inChildRelation(tableModel.tableModelId, columnModel.columnModelId);

    return {
        kind: "simple",
        ...position,
        ...toColumnNames(erdDocument, columnModel, columnShare),
        columnType: columnShare.specifiedColumnType(inChildRelation),
        foreignKey: inChildRelation,
        primaryKey: columnModel.primaryKey,
        notNull: columnModel.notNull,
        unique: columnModel.unique,
        attributes: toKeyAttributes(erdDocument, columnModel, columnShare, position.nestCount),
        description: columnShare.description,
        typeName: columnType.name,
        precision: columnType.withPrecision ? columnShare.precision : null,
        scale: columnType.withScale ? columnShare.scale : null,
        typeAttributes: [
            ...(columnType.withUnsigned ? [{ label: "unsigned", checked: columnShare.unsigned }] : []),
            ...(database.supportsArrayType ? [{ label: "isArray", checked: columnShare.isArray }] : [])
        ],
        defaultValue: columnModel.defaultValue,
        checkExpression: columnShare.checkExpression,
        characterSet: (isText && database.editableCharacterSet) ? columnShare.characterSet(database) : null,
        collate: isText ? columnShare.collate : null,
        optionExpression: columnShare.optionExpression
    };
};

const toColumnNames = (
    erdDocument: ErdDocument, columnModel: ColumnModel, share: ColumnShareModel | StructColumnShareModel
): Pick<PortableColumnBase, "names" | "overrideNames" | "sharedNames"> => {
    return {
        names: toNames(erdDocument, overrideColumnName(columnModel, share)),
        overrideNames: toNames(erdDocument, columnModel),
        sharedNames: toNames(erdDocument, share)
    };
};

// STRUCT のメンバーはキー制約を持てないため、Not Null だけを対象にする
const toKeyAttributes = (
    erdDocument: ErdDocument, columnModel: SimpleColumnModel, columnShare: ColumnShareModel, nestCount: number
): PortableAttribute[] => {
    const notNull = { label: "Not Null", checked: columnModel.notNull };
    if (nestCount > 0) {
        return [notNull];
    }

    const database = erdDocument.getDatabase();

    return [
        { label: "Primary Key", checked: columnModel.primaryKey },
        notNull,
        ...(database.uniqueKeySupport.supportsUniqueKey ? [{ label: "Unique", checked: columnModel.unique }] : []),
        ...(columnShare.columnType.withAutoIncrement
            ? [{ label: database.autoIncrementLabel(), checked: columnModel.autoIncrement }] : [])
    ];
};

const toStructColumnDetail = (
    erdDocument: ErdDocument, structColumn: StructColumnModel, position: ColumnPosition
): PortableStructColumnDetail | null => {
    const structShare = erdDocument.findStructColumnShareModel(structColumn.structShareModelId);
    if (structShare == null) {
        return null;
    }

    return {
        kind: "struct",
        ...position,
        ...toColumnNames(erdDocument, structColumn, structShare),
        columnType: structShare.simpleColumnType(),
        foreignKey: false,
        primaryKey: false,
        notNull: structColumn.notNull,
        unique: false,
        attributes: [
            { label: "Not Null", checked: structColumn.notNull },
            { label: "isArray", checked: structShare.isArray }
        ],
        description: structShare.description
    };
};

const toUniqueKeyDetails = (erdDocument: ErdDocument, tableModel: TableModel): PortableKeyDetail[] => {
    const orderable = erdDocument.getDatabase().uniqueKeySupport.orderable;

    return tableModel.uniqueKeysModels.map(uniqueKeysModel => {
        const keyColumns = uniqueKeysModel.uniqueKeysColumnModels.map(keyColumn => {
            return {
                columnModelId: keyColumn.columnModelId,
                sortOrder: orderable ? keyColumn.sortOrderType : null,
                nullsOrder: null
            };
        });

        return {
            name: uniqueKeysModel.physicalName,
            description: uniqueKeysModel.description,
            options: [],
            columns: toKeyColumns(erdDocument, tableModel, keyColumns)
        };
    });
};

type KeyColumnSource = { columnModelId: string } & Pick<PortableKeyColumn, "sortOrder" | "nullsOrder">;

const toKeyColumns = (
    erdDocument: ErdDocument, tableModel: TableModel, keyColumns: readonly KeyColumnSource[]
): PortableKeyColumn[] => {
    const columnMap = new Map(erdDocument.toAllColumnsExceptStruct(tableModel)
        .map(columnModel => [columnModel.columnModelId, columnModel]));

    return keyColumns.flatMap(({ columnModelId, sortOrder, nullsOrder }) => {
        const columnModel = columnMap.get(columnModelId);
        const columnShare = (columnModel != null)
            ? erdDocument.findColumnShareModel(columnModel.columnShareModelId) : null;
        if ((columnModel == null) || (columnShare == null)) {
            return [];
        }

        const inChildRelation = erdDocument.inChildRelation(tableModel.tableModelId, columnModelId);

        return [{
            name: overrideColumnName(columnModel, columnShare).physicalName,
            columnType: columnShare.specifiedColumnType(inChildRelation),
            sortOrder,
            nullsOrder
        }];
    });
};

const toIndexDetails = (erdDocument: ErdDocument, tableModel: TableModel): PortableKeyDetail[] => {
    const indexSupport = erdDocument.getDatabase().tableIndexSupport;

    return tableModel.tableIndexModels.map(tableIndex => {
        const keyColumns = tableIndex.indexColumnModels.map(indexColumn => {
            return {
                columnModelId: indexColumn.columnModelId,
                sortOrder: indexColumn.sortOrderType,
                nullsOrder: indexSupport.nullsOrder ? indexColumn.nullsOrderType : null
            };
        });
        const clustered = (indexSupport.supportsClustered && tableIndex.clustered) ? "CLUSTERED" : "";

        return {
            name: tableIndex.physicalName,
            description: tableIndex.description,
            options: [tableIndex.indexOption, tableIndex.indexType, clustered].filter(option => option !== ""),
            columns: toKeyColumns(erdDocument, tableModel, keyColumns)
        };
    });
};

const PortableDetail: PortableDetail = { table: toTableDetail } as const;
export default PortableDetail;
