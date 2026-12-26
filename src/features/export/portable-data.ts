import TableNotation from "~/features/canvas/TableNotation";
import PortableDetail, { PortableTableDetail } from "~/features/export/portable-detail";
import ColorValue from "~/models/ColorValue";
import { ColumnRowEntry, expandColumnRows } from "~/models/column-row-expansion";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import ErdDocument from "~/models/ErdDocument";
import ColumnModel from "~/models/database/ColumnModel";
import RelationModel, {
    CardinalityType, RelationType, TableReferenceActionType
} from "~/models/database/RelationModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import TableModel from "~/models/database/TableModel";
import RelationViewModel from "~/models/RelationViewModel";
import TableViewModel from "~/models/TableViewModel";

/** A model color resolved for both themes, as `#RRGGBB`. */
export type ThemedColor = { light: string, dark: string };

/** Which key a column takes part in, as it decides the column's text color. */
type ColumnKeyKind = "primary" | "foreign" | "primaryForeign" | "none";

/** Display values of one column row, resolved to the text the canvas shows. */
export type PortableColumnRow = {
    rowId: string,
    columnModelId: string,
    /** Left indent in px that shows the STRUCT nesting depth. */
    indentWidth: number,
    name: string,
    columnType: string,
    option: string,
    keyKind: ColumnKeyKind,
    description: string,
    /** One entry per unique key of the table, in order: null when this column does not belong to it. */
    uniqueKeys: readonly (PortableKeyMembership | null)[],
    /** One entry per index of the table, in order: null when this column does not belong to it. */
    indexes: readonly (PortableKeyMembership | null)[]
};

/** A column's place in a unique key or an index. */
export type PortableKeyMembership = {
    keyName: string,
    /** 1-based position in the definition of the key. */
    order: number
};

/** Display names of one parent / child column pair of a relation. */
type PortableColumnNamePair = {
    parentColumnName: string,
    childColumnName: string
};

/** Everything the relation summary card shows, already resolved to display text. */
type PortableRelationSummary = {
    relationName: string,
    relationType: RelationType,
    parentTableName: string,
    childTableName: string,
    columnNamePairs: readonly PortableColumnNamePair[],
    parentCardinality: CardinalityType,
    childCardinality: CardinalityType,
    onUpdateAction: TableReferenceActionType,
    onDeleteAction: TableReferenceActionType
};

export type PortableTable = {
    id: string,
    name: string,
    description: string,
    background: ThemedColor,
    foreground: ThemedColor,
    /** Every column row, hidden ones included: the tooltip lists the whole table. */
    rows: readonly PortableColumnRow[],
    /** Full definition shown by the table and column dialogs. */
    detail: PortableTableDetail
};

export type PortableRelation = {
    id: string,
    line: ThemedColor,
    label: ThemedColor,
    /** Column model ids on both ends; their rows are highlighted while the relation is selected. */
    columnIds: readonly string[],
    summary: PortableRelationSummary
};

type PortableMemo = {
    id: string,
    background: ThemedColor,
    foreground: ThemedColor
};

/**
 * Model data an exported HTML / SVG file needs at view time, in plain JSON.
 * The export has no access to the models, so tooltips, cards and theme colors are resolved here.
 */
export type PortableDocument = {
    /** Mirrors the canvas: when some columns are hidden, the selected table always shows its tooltip. */
    tooltipAlways: boolean,
    tables: readonly PortableTable[],
    relations: readonly PortableRelation[],
    memos: readonly PortableMemo[]
};

type PortableData = {
    of: (erdDocument: ErdDocument) => PortableDocument,
    /** Display values of a column row; null when the shared definition the row refers to no longer exists. */
    columnRow: (erdDocument: ErdDocument, tableModel: TableModel, row: ColumnRowEntry) => PortableColumnRow | null
};

const toPortableDocument = (erdDocument: ErdDocument): PortableDocument => {
    const displayColumnStyle = erdDocument.getDisplayColumnStyle();
    const tables = erdDocument.getTableViewModels().map(tableView => toPortableTable(erdDocument, tableView));
    const relations = erdDocument.getRelationViewModels()
        .map(relationView => toPortableRelation(erdDocument, relationView))
        .filter(relation => relation != null);
    const { frontMemos, backMemos } = erdDocument.getMemoViewModels();
    const memos = [...backMemos, ...frontMemos].map(memoView => {
        return {
            id: memoView.memoId,
            background: toThemedColor(memoView.backgroundColor),
            foreground: toThemedColor(memoView.foregroundColor)
        };
    });

    return {
        tooltipAlways: (displayColumnStyle.equals(DisplayColumnStyle.ALL) === false),
        tables,
        relations,
        memos
    };
};

const toPortableTable = (erdDocument: ErdDocument, tableView: TableViewModel): PortableTable => {
    const tableModel = tableView.tableModel;
    const allColumns = erdDocument.toAllColumnsWithStruct(tableModel);
    const rows = expandColumnRows(erdDocument, allColumns)
        .map(row => toPortableColumnRow(erdDocument, tableModel, row))
        .filter(row => row != null);

    return {
        id: tableView.tableId,
        name: TableNotation.tableName(erdDocument, tableModel),
        description: tableModel.description,
        background: toThemedColor(tableView.headerColor.background),
        foreground: toThemedColor(tableView.headerColor.foreground),
        rows,
        detail: PortableDetail.table(erdDocument, tableModel)
    };
};

const toThemedColor = (color: ColorValue): ThemedColor => {
    return { light: color.toHex("light"), dark: color.toHex("dark") };
};

const toPortableColumnRow = (
    erdDocument: ErdDocument, tableModel: TableModel, row: ColumnRowEntry
): PortableColumnRow | null => {
    if (ColumnModel.isSimpleColumn(row.columnModel)) {
        return toSimpleColumnRow(erdDocument, tableModel, row, row.columnModel);
    }

    return toStructColumnRow(erdDocument, tableModel, row, row.columnModel);
};

const toSimpleColumnRow = (
    erdDocument: ErdDocument, tableModel: TableModel, row: ColumnRowEntry, columnModel: SimpleColumnModel
): PortableColumnRow | null => {
    const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId);
    if (columnShare == null) {
        return null;
    }

    const inChildRelation = erdDocument.inChildRelation(tableModel.tableModelId, columnModel.columnModelId);
    const uniqueKeys = tableModel.uniqueKeysModels.map(uniqueKeysModel => {
        const keyColumnIds = uniqueKeysModel.uniqueKeysColumnModels.map(keyColumn => keyColumn.columnModelId);
        return toKeyMembership(uniqueKeysModel.physicalName, keyColumnIds, columnModel);
    });
    const indexes = tableModel.tableIndexModels.map(tableIndex => {
        const indexColumnIds = tableIndex.indexColumnModels.map(indexColumn => indexColumn.columnModelId);
        return toKeyMembership(tableIndex.physicalName, indexColumnIds, columnModel);
    });

    return {
        rowId: row.rowId,
        columnModelId: columnModel.columnModelId,
        indentWidth: TableNotation.indentWidth(row.nestCount),
        name: TableNotation.columnName(erdDocument, columnModel, columnShare),
        columnType: TableNotation.columnType(columnShare, inChildRelation),
        option: TableNotation.simpleOption(columnModel),
        keyKind: toKeyKind(columnModel.primaryKey, inChildRelation),
        description: columnShare.description,
        uniqueKeys,
        indexes
    };
};

const toKeyMembership = (
    keyName: string, keyColumnIds: readonly string[], columnModel: SimpleColumnModel
): PortableKeyMembership | null => {
    const columnIndex = keyColumnIds.indexOf(columnModel.columnModelId);
    return (columnIndex >= 0) ? { keyName, order: columnIndex + 1 } : null;
};

const toKeyKind = (primaryKey: boolean, inChildRelation: boolean): ColumnKeyKind => {
    if (primaryKey && inChildRelation) {
        return "primaryForeign";
    }

    if (primaryKey) {
        return "primary";
    }

    return inChildRelation ? "foreign" : "none";
};

const toStructColumnRow = (
    erdDocument: ErdDocument, tableModel: TableModel, row: ColumnRowEntry, structColumn: StructColumnModel
): PortableColumnRow | null => {
    const structShare = erdDocument.findStructColumnShareModel(structColumn.structShareModelId);
    if (structShare == null) {
        return null;
    }

    // STRUCT 自身はキーやインデックスの対象にならないため、マーカー列は常に空になる
    return {
        rowId: row.rowId,
        columnModelId: structColumn.columnModelId,
        indentWidth: TableNotation.indentWidth(row.nestCount),
        name: TableNotation.columnName(erdDocument, structColumn, structShare),
        columnType: structShare.simpleColumnType(),
        option: TableNotation.structOption(structColumn),
        keyKind: "none",
        description: structShare.description,
        uniqueKeys: tableModel.uniqueKeysModels.map(() => null),
        indexes: tableModel.tableIndexModels.map(() => null)
    };
};

const toPortableRelation = (erdDocument: ErdDocument, relationView: RelationViewModel): PortableRelation | null => {
    const summary = toRelationSummary(erdDocument, relationView);
    if (summary == null) {
        return null;
    }

    const columnIds = relationView.relationModel.relationPairs.flatMap(pair => {
        return [pair.parentColumnModelId, pair.childColumnModelId];
    });

    return {
        id: relationView.relationId,
        line: toThemedColor(relationView.lineViewModel.color),
        label: toThemedColor(relationView.labelViewModel.color),
        columnIds,
        summary
    };
};

const toRelationSummary = (
    erdDocument: ErdDocument, relationView: RelationViewModel
): PortableRelationSummary | null => {
    const relation = relationView.relationModel;

    const parentTableView = erdDocument.findTableViewModel(relation.parentTableModelId);
    const childTableView = erdDocument.findTableViewModel(relation.childTableModelId);
    if ((parentTableView == null) || (childTableView == null)) {
        return null;
    }

    const displayNameStyle = erdDocument.getDisplayNameStyle();
    const parentTable = parentTableView.tableModel;
    const childTable = childTableView.tableModel;

    return {
        relationType: relation.relationType,
        relationName: relation.relationName,
        parentTableName: displayNameStyle.displayName(parentTable.physicalName, parentTable.logicalName),
        childTableName: displayNameStyle.displayName(childTable.physicalName, childTable.logicalName),
        columnNamePairs: toColumnNamePairs(relation, parentTable, childTable, erdDocument),
        parentCardinality: relation.parentCardinality,
        childCardinality: relation.childCardinality,
        onUpdateAction: relation.onUpdateAction,
        onDeleteAction: relation.onDeleteAction
    };
};

const toColumnNamePairs = (
    relation: RelationModel, parentTable: TableModel, childTable: TableModel, erdDocument: ErdDocument
): PortableColumnNamePair[] => {
    const parentColumnMap = toColumnModelMap(parentTable, erdDocument);
    const childColumnMap = toColumnModelMap(childTable, erdDocument);

    return relation.relationPairs.map(pair => {
        const parentColumnName = toColumnDisplayName(pair.parentColumnModelId, parentColumnMap, erdDocument);
        const childColumnName = toColumnDisplayName(pair.childColumnModelId, childColumnMap, erdDocument);

        return { parentColumnName, childColumnName };
    });
};

const toColumnModelMap = (table: TableModel, erdDocument: ErdDocument) => {
    const columns = erdDocument.toAllColumnsExceptStruct(table);
    return new Map(columns.map(column => [column.columnModelId, column]));
};

const toColumnDisplayName = (
    columnModelId: string, columnMap: Map<string, SimpleColumnModel>, erdDocument: ErdDocument
): string => {
    const columnModel = columnMap.get(columnModelId);
    if (columnModel == null) {
        return "";
    }

    const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId);
    if (columnShare == null) {
        return "";
    }

    return TableNotation.columnName(erdDocument, columnModel, columnShare);
};

const PortableData: PortableData = { of: toPortableDocument, columnRow: toPortableColumnRow } as const;
export default PortableData;
