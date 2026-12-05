import ColumnModel from "~/models/database/ColumnModel";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import StructColumnShareModel from "~/models/database/StructColumnShareModel";
import TableModel from "~/models/database/TableModel";
import { overrideColumnName } from "~/models/database/support";
import ErdDocument from "~/models/ErdDocument";

/**
 * Notation of table and column text on the canvas.
 * The canvas, its tooltip and the HTML / SVG exports read the same text from here so that every rendering agrees.
 */
type TableNotation = {
    /** Table name, prefixed with its schema name. */
    tableName: (erdDocument: ErdDocument, tableModel: TableModel) => string,
    /** Column name with the column's own override applied over the shared definition. */
    columnName: (
        erdDocument: ErdDocument, columnModel: ColumnModel, share: ColumnShareModel | StructColumnShareModel
    ) => string,
    /** Type name, with the long "TIME ZONE" phrase shortened to "TZ". */
    columnType: (columnShare: ColumnShareModel, inChildRelation: boolean) => string,
    /** Option marks of a simple column, e.g. "(UNN)"; empty when none applies. */
    simpleOption: (columnModel: SimpleColumnModel) => string,
    /** Option mark of a STRUCT column: "(NN)" or empty. */
    structOption: (structColumn: StructColumnModel) => string,
    /** Left indent in px of a column nested `nestCount` levels deep in STRUCT columns. */
    indentWidth: (nestCount: number) => number
};

const toTableName = (erdDocument: ErdDocument, tableModel: TableModel): string => {
    const dbSchema = erdDocument.findSchema(tableModel.schemaId);
    const displayNameStyle = erdDocument.getDisplayNameStyle();

    const physicalName = (dbSchema != null)
        ? `${dbSchema.schemaName}.${tableModel.physicalName}`
        : tableModel.physicalName;

    return displayNameStyle.displayName(physicalName, tableModel.logicalName);
};

const toColumnName = (
    erdDocument: ErdDocument, columnModel: ColumnModel, share: ColumnShareModel | StructColumnShareModel
): string => {
    const overrideName = overrideColumnName(columnModel, share);

    return erdDocument.getDisplayNameStyle().displayName(overrideName.physicalName, overrideName.logicalName);
};

const toColumnType = (columnShare: ColumnShareModel, inChildRelation: boolean): string => {
    // 行幅を抑えるため、長い型名の定型句だけ短縮する
    return columnShare.specifiedColumnType(inChildRelation).replace("TIME ZONE", "TZ");
};

const toSimpleOption = (columnModel: SimpleColumnModel): string => {
    const columnOptions = [(columnModel.unique ? "U" : ""), (columnModel.notNull ? "NN" : "")].join("");

    return (columnOptions !== "") ? `(${columnOptions})` : "";
};

const toStructOption = (structColumn: StructColumnModel): string => {
    return structColumn.notNull ? "(NN)" : "";
};

const toIndentWidth = (nestCount: number): number => {
    return nestCount * STRUCT_INDENT_WIDTH;
};

// STRUCT のネスト階層を視覚化する 1 レベルあたりのインデント幅(px)。nestCount=0 で 0=インデント無し。
const STRUCT_INDENT_WIDTH = 10;

const TableNotation: TableNotation = {
    tableName: toTableName,
    columnName: toColumnName,
    columnType: toColumnType,
    simpleOption: toSimpleOption,
    structOption: toStructOption,
    indentWidth: toIndentWidth
} as const;

export default TableNotation;
