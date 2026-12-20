import { Database, DatabaseType } from "~/models/database";
import ColumnModel from "~/models/database/ColumnModel";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import StructColumnShareModel from "~/models/database/StructColumnShareModel";
import RelationModel from "~/models/database/RelationModel";
import { overrideColumnName } from "~/models/database/support";
import TableModel from "~/models/database/TableModel";
import TableUniqueKeysModel from "~/models/database/TableUniqueKeysModel";
import ErdDocument from "~/models/ErdDocument";
import { initDdlComment } from "~/models/schema/ddl-comment";
import SqlComment from "~/models/schema/sql-comment";
import { DdlCommentStyle } from "~/models/ExportDdlSettingModel";
import { buildStructTypeExpression } from "~/models/struct-type-expression";
import TableDdlTemplateModel, { PatternCompilation } from "~/models/TableDdlTemplateModel";
import RelationViewModel from "~/models/RelationViewModel";
import TableViewModel from "~/models/TableViewModel";

/**
 * How a table reference is schema-qualified when the table has no assigned schema.
 * "assignedSchema" qualifies only with an assigned schema, as the design is drawn (export-ddl).
 * "residentSchema" falls back to the dialect's default schema, which is where the table is created
 * and what SchemaSnapshot reports (migrate-ddl).
 */
export type TableQualification = "assignedSchema" | "residentSchema";

type DdlOption = {
    withTable: boolean,
    withIndex: boolean,
    withForeignKey: boolean,
    withSchema: boolean,
    withComment: boolean,
    withTableTemplate: boolean,
    commentStyle: DdlCommentStyle,
    commentSeparator: string,
    tableQualification: TableQualification
};

export const createDdl = (erdDocument: ErdDocument, option: Omit<DdlOption, "tableQualification">) => {
    const database: Database = erdDocument.getDatabase();
    const ddlCreator = exportConfigs[database.databaseType];
    // export は設計に描かれたスキーマ割り当てのとおりに出力し、既定スキーマを補わない。
    const ddlOption: DdlOption = { ...option, tableQualification: "assignedSchema" };

    return ddlCreator.create(erdDocument, ddlOption);
};

/**
 * Table of a DDL template expansion.
 * `schemaName` matches SchemaSnapshot: the dialect's default schema for a table without an assigned schema,
 * and empty when the dialect has no schema.
 * `query` has placeholders resolved and no surrounding whitespace.
 */
type TemplateExpandedTable = {
    schemaName: string,
    tableName: string,
    query: string
};

/**
 * Result of expanding one enabled DDL template.
 * `prologue` has no surrounding whitespace, and `tables` is empty when the template matches no table.
 */
type TemplateExpansion = {
    templateId: string,
    name: string,
    status: "invalidPattern",
    message: string
} | {
    templateId: string,
    name: string,
    status: "expanded",
    prologue: string,
    tables: TemplateExpandedTable[]
};

type DdlTemplateExpander = {
    /**
     * Expands the enabled DDL templates. `tableQualification` decides how `${table}` and `${schema}` qualify
     * a table without an assigned schema; the `schemaName` of each table always matches SchemaSnapshot.
     */
    expand: (erdDocument: ErdDocument, tableQualification: TableQualification) => readonly TemplateExpansion[]
};

const expandDdlTemplates = (
    erdDocument: ErdDocument, tableQualification: TableQualification
): readonly TemplateExpansion[] => {
    const database: Database = erdDocument.getDatabase();
    const ddlCreator = exportConfigs[database.databaseType];

    return ddlCreator.expandTableTemplates(erdDocument, tableQualification);
};

export const DdlTemplateExpander: DdlTemplateExpander = { expand: expandDdlTemplates } as const;

/** Identifies a table by the same (schemaName, tableName) pair that SchemaSnapshot uses. */
type DdlTableKey = {
    schemaName: string,
    tableName: string
};

/** Statements that create one table, split so that a caller can order them across tables. */
type DdlTableStatements = {
    schemaName: string,
    tableName: string,
    /** CREATE TABLE statement. Dialects that embed comments in the table definition keep them here. */
    createTable: string,
    indexes: readonly string[],
    /** Foreign keys whose child is this table. The parent may be any table. */
    foreignKeys: readonly string[],
    /** Comment statements that cannot be embedded in CREATE TABLE. */
    comments: readonly string[]
};

type DdlTableCreatorOption = {
    withIndex: boolean,
    withForeignKey: boolean,
    withComment: boolean
};

type DdlTableCreator = {
    /**
     * Creates executable statements for the given tables only, in document order.
     * On a dialect with schemas every table reference is schema-qualified: a table without an assigned schema
     * is qualified with the dialect's default schema, the schema SchemaSnapshot reports for it.
     * DDL templates are never expanded; comment style comes from the document's export setting.
     */
    create: (
        erdDocument: ErdDocument, tables: readonly DdlTableKey[], option: DdlTableCreatorOption
    ) => readonly DdlTableStatements[],
    /** Creates `CREATE SCHEMA` statements with the dialect's identifier escaping. Empty when the dialect has no schema. */
    createSchemas: (erdDocument: ErdDocument, schemaNames: readonly string[]) => readonly string[]
};

const createTableStatements = (
    erdDocument: ErdDocument, tables: readonly DdlTableKey[], option: DdlTableCreatorOption
): readonly DdlTableStatements[] => {
    const ddlCreator = exportConfigs[erdDocument.getDatabase().databaseType];

    return ddlCreator.createTableStatements(erdDocument, tables, option);
};

const createSchemaStatements = (erdDocument: ErdDocument, schemaNames: readonly string[]): readonly string[] => {
    const ddlCreator = exportConfigs[erdDocument.getDatabase().databaseType];

    return ddlCreator.createSchemaStatements(erdDocument, schemaNames);
};

export const DdlTableCreator: DdlTableCreator = {
    create: createTableStatements, createSchemas: createSchemaStatements
} as const;

type OverrideName = {
    physicalName: string;
    logicalName: string;
};

type IndexQueryArgs = {
    indexOption: string;
    indexName: string;
    tableName: string;
    indexTypeQuery: string;
    columnQueries: string[];
};

type ForeignKeyQueryArgs = {
    childTableName: string;
    parentTableName: string;
    childColumnNames: string[];
    parentColumnNames: string[];
    onUpdateAction: string;
    onDeleteAction: string;
};

type DatabaseDdlCreatorArgs = {
    tableQueryWithOption: (query: string, tableModel: TableModel, option: DdlOption) => string,
    columnQueryWithOption?: (
        query: string, columnShare: ColumnShareModel, overrideName: OverrideName, option: DdlOption
    ) => string,
    structColumnQueryWithOption?: (
        query: string, structShare: StructColumnShareModel, overrideName: OverrideName, option: DdlOption
    ) => string,
    indexQuery: (args: IndexQueryArgs) => string,
    foreignKeyQuery?: (args: ForeignKeyQueryArgs) => string,
    primaryKeyQuery?: (columns: string[]) => string,
    supportsUniqueKey?: boolean,
    commentQuery: (
        erdDocument: ErdDocument, tableViewModel: TableViewModel, tableReference: string, option: DdlOption,
        escape: (value: string) => string
    ) => string[],
    autoIncrementKeyword: string,
    reservedWords: string[],
    escapeString: (value: string) => string,
    escapeCollate?: (value: string) => string
};

class DatabaseDdlCreator {

    private readonly tableQueryWithOption: (query: string, tableModel: TableModel, option: DdlOption) => string;

    private readonly columnQueryWithOption: (
        query: string, columnShare: ColumnShareModel, overrideName: OverrideName, option: DdlOption
    ) => string;

    private readonly structColumnQueryWithOption: (
        query: string, structShare: StructColumnShareModel, overrideName: OverrideName, option: DdlOption
    ) => string;

    private readonly primaryKeyQuery: (columns: string[]) => string;
    private readonly supportsUniqueKey: boolean;
    private readonly autoIncrementKeyword: string;
    private readonly indexQuery: (args: IndexQueryArgs) => string;
    private readonly foreignKeyQuery: (args: ForeignKeyQueryArgs) => string;

    private readonly commentQuery: (
        erdDocument: ErdDocument, tableViewModel: TableViewModel, tableReference: string, option: DdlOption,
        escape: (value: string) => string
    ) => string[];

    private readonly reservedWords: Set<string>;
    private readonly escapeString: (value: string) => string;
    private readonly escapeCollate: ((value: string) => string);

    constructor({
        tableQueryWithOption, columnQueryWithOption = (query: string) => query,
        structColumnQueryWithOption = (query: string) => query,
        primaryKeyQuery = primaryKeyQueryForConstraint,
        supportsUniqueKey = true, autoIncrementKeyword, indexQuery, foreignKeyQuery = foreignKeyQueryForAlter,
        commentQuery, reservedWords, escapeString, escapeCollate = (value: string) => value
    }: DatabaseDdlCreatorArgs) {
        this.tableQueryWithOption = tableQueryWithOption;
        this.columnQueryWithOption = columnQueryWithOption;
        this.structColumnQueryWithOption = structColumnQueryWithOption;
        this.primaryKeyQuery = primaryKeyQuery;
        this.supportsUniqueKey = supportsUniqueKey;
        this.autoIncrementKeyword = autoIncrementKeyword;
        this.indexQuery = indexQuery;
        this.foreignKeyQuery = foreignKeyQuery;
        this.commentQuery = commentQuery;
        this.reservedWords = new Set(reservedWords);
        this.escapeString = escapeString;
        this.escapeCollate = escapeCollate;
    }

    public create(erdDocument: ErdDocument, option: DdlOption) {
        const schemaQueries = this.createSchemaDdl(erdDocument, option);
        const tableQueries = this.createTableDdl(erdDocument, option);
        const indexQueries = this.createIndexDdl(erdDocument, option);
        const foreignKeyQueries = this.createForeignKeyDdl(erdDocument, option);
        const tableTemplateQueries = this.createTableTemplateDdl(erdDocument, option);
        const commentQueries = this.createCommentDdl(erdDocument, option);

        return [
            ...schemaQueries, ...tableQueries, ...indexQueries,
            ...foreignKeyQueries, ...tableTemplateQueries, ...commentQueries
        ].join("\n");
    }

    createSchemaDdl(erdDocument: ErdDocument, option: DdlOption): string[] {
        if (option.withSchema === false) {
            return [];
        }

        const database = erdDocument.getDatabase();
        if (database.supportsSchema === false) {
            return [];
        }

        const schemaModels = erdDocument.schemaConfig.getSchemas();
        const schemaNames = schemaModels.map(schema => schema.schemaName);
        const queries = this.createSchemaStatements(erdDocument, schemaNames);

        return (queries.length > 0) ? ["/* create schemas. */", ...queries, "\n"] : [];
    }

    public createSchemaStatements(erdDocument: ErdDocument, schemaNames: readonly string[]): string[] {
        const database = erdDocument.getDatabase();
        if (database.supportsSchema === false) {
            return [];
        }

        return schemaNames.map(schemaName => `CREATE SCHEMA ${this.escape(schemaName)};`);
    }

    public createTableStatements(
        erdDocument: ErdDocument, tables: readonly { schemaName: string, tableName: string }[],
        tableOption: { withIndex: boolean, withForeignKey: boolean, withComment: boolean }
    ) {
        const { exportDdlSetting } = erdDocument.erdSettingModel;
        // migrate-ddl の ALTER 文は SchemaSnapshot のスキーマ名で修飾されるため、作成側も同じ所在で修飾して揃える。
        // DDL テンプレートは別経路で扱う。
        const option: DdlOption = {
            withTable: true, withSchema: true, withTableTemplate: false, ...tableOption,
            commentStyle: exportDdlSetting.commentStyle, commentSeparator: exportDdlSetting.commentSeparator,
            tableQualification: "residentSchema"
        };

        const targetKeys = new Set(tables.map(table => toDdlTableKey(table.schemaName, table.tableName)));
        const targetViewModels = erdDocument.getTableViewModels()
            .filter(tableViewModel => targetKeys.has(this.toTableKey(erdDocument, tableViewModel.tableModel)));

        return targetViewModels.map(tableViewModel => {
            return this.createStatementsForTable(erdDocument, tableViewModel, option);
        });
    }

    // SchemaSnapshot のスキーマ名と一致させる: スキーマ未割り当てのテーブルは方言の既定スキーマ扱いになる。
    private toTableKey(erdDocument: ErdDocument, tableModel: TableModel): string {
        return toDdlTableKey(this.toSchemaName(erdDocument, tableModel), tableModel.physicalName);
    }

    private toSchemaName(erdDocument: ErdDocument, tableModel: TableModel): string {
        const database = erdDocument.getDatabase();
        if (database.supportsSchema === false) {
            return "";
        }

        const schemaModel = erdDocument.findSchema(tableModel.schemaId);
        return (schemaModel != null) ? schemaModel.schemaName : database.defaultSchemaName;
    }

    private createStatementsForTable(erdDocument: ErdDocument, tableViewModel: TableViewModel, option: DdlOption) {
        const tableModel: TableModel = tableViewModel.tableModel;

        const createTable = this.createTableStatement(erdDocument, tableViewModel, option);
        const indexes = (option.withIndex === true)
            ? this.createIndexStatements(erdDocument, tableViewModel, option.tableQualification) : [];
        const foreignKeys = (option.withForeignKey === true)
            ? this.createForeignKeyStatementsOfChild(erdDocument, tableModel, option.tableQualification) : [];
        const comments = this.createCommentStatements(erdDocument, tableViewModel, option);

        return {
            schemaName: this.toSchemaName(erdDocument, tableModel), tableName: tableModel.physicalName,
            createTable, indexes, foreignKeys, comments
        };
    }

    private createForeignKeyStatementsOfChild(
        erdDocument: ErdDocument, tableModel: TableModel, tableQualification: TableQualification
    ): string[] {
        return toForeignKeyRelationViews(erdDocument)
            .filter(relationViewModel => (relationViewModel.relationModel.childTableModelId === tableModel.tableModelId))
            .map(relationViewModel => {
                return this.createForeignKeyStatement(erdDocument, relationViewModel, tableQualification).trimEnd();
            });
    }

    createTableDdl(erdDocument: ErdDocument, option: DdlOption): string[] {
        if (option.withTable === false) {
            return [];
        }

        const tableViewModels = erdDocument.getTableViewModels();
        const queries = tableViewModels.map(tableViewModel => {
            return `${this.createTableStatement(erdDocument, tableViewModel, option)}\n`;
        });

        return (queries.length > 0) ? ["/* create tables. */", ...queries, ""] : [];
    }

    private createTableStatement(erdDocument: ErdDocument, tableViewModel: TableViewModel, option: DdlOption): string {
        const tableModel: TableModel = tableViewModel.tableModel;

        const columnQueries = this.initTableDefinitionQuery(erdDocument, tableViewModel, option);
        const tableReference = this.tableReference(erdDocument, tableModel, option.tableQualification);

        return `${this.tableQuery(tableModel, tableReference, columnQueries, option)};`;
    }

    private tableQuery(tableModel: TableModel, tableReference: string, columnQueries: string[], option: DdlOption) {
        const query = `CREATE TABLE ${tableReference} (\n    ${columnQueries.join(",\n    ")}\n)`;

        return this.tableQueryWithOption(query, tableModel, option);
    }

    private tableReference(
        erdDocument: ErdDocument, tableModel: TableModel, tableQualification: TableQualification
    ): string {
        const tableName = this.escape(tableModel.physicalName);
        const schemaName = this.qualifyingSchemaName(erdDocument, tableModel, tableQualification);

        return (schemaName !== "") ? `${this.escape(schemaName)}.${tableName}` : tableName;
    }

    // 割り当て済みスキーマは方言を問わず常に使う。既定スキーマで補うかだけを出力先の方針で切り替える。
    private qualifyingSchemaName(
        erdDocument: ErdDocument, tableModel: TableModel, tableQualification: TableQualification
    ): string {
        const schemaModel = erdDocument.findSchema(tableModel.schemaId);
        if (schemaModel != null) {
            return schemaModel.schemaName;
        }

        const database = erdDocument.getDatabase();
        return ((tableQualification === "residentSchema") && database.supportsSchema) ? database.defaultSchemaName : "";
    }

    private initTableDefinitionQuery(erdDocument: ErdDocument, tableViewModel: TableViewModel, option: DdlOption) {
        const tableModel: TableModel = tableViewModel.tableModel;
        const database = erdDocument.getDatabase();

        // PK・UNIQUE・INDEX・FK・CHECK式の解決は従来どおりフラット化カラム基準で行う
        const allColumnModels = erdDocument.toAllColumnsExceptStruct(tableModel);
        const columnPairs = allColumnModels.map(columnModel => {
            const columnShareModel = erdDocument.findColumnShareModel(columnModel.columnShareModelId) as ColumnShareModel;
            const inChildRelation = erdDocument.inChildRelation(tableModel.tableModelId, columnModel.columnModelId);

            return { columnModel, columnShareModel, inChildRelation };
        });

        // カラム行の生成は tableModel.columns のエントリ順(single/group)で走査する。
        const allColumns = erdDocument.toAllColumnsWithStruct(tableModel);
        const columnQueries = allColumns
            .map(columnModel => this.columnEntryQuery(erdDocument, tableModel, columnModel, database, option))
            .filter((columnQuery): columnQuery is string => (columnQuery != null));

        const primaryKeys = columnPairs
            .filter(columnPair => (columnPair.columnModel.primaryKey === true))
            .map(columnPair => {
                const { columnModel, columnShareModel } = columnPair;
                const overrideName = overrideColumnName(columnModel, columnShareModel);
                return this.escape(overrideName.physicalName);
            });

        if (primaryKeys.length > 0) {
            columnQueries.push(this.primaryKeyQuery(primaryKeys));
        }

        if ((tableModel.uniqueKeysModels.length > 0) && (this.supportsUniqueKey === true)) {
            const uniqueKeyConstraints = this.initUniqueConstraintQuery(tableModel.uniqueKeysModels, columnPairs);
            columnQueries.push(...uniqueKeyConstraints);
        }

        if (tableModel.checkExpression !== "") {
            const resolvedExpression = this.initTableCheckExpression(tableModel.checkExpression, columnPairs);
            columnQueries.push(`CHECK (${resolvedExpression})`);
        }

        if (tableModel.definitionExpression !== "") {
            columnQueries.push(tableModel.definitionExpression);
        }

        return columnQueries;
    }

    private columnEntryQuery(
        erdDocument: ErdDocument, tableModel: TableModel, columnModel: ColumnModel,
        database: Database, option: DdlOption
    ): string | null {
        if (ColumnModel.isStructColumn(columnModel)) {
            return this.structColumnQuery(erdDocument, columnModel, option);
        }

        const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId) as ColumnShareModel;
        const inChildRelation = erdDocument.inChildRelation(tableModel.tableModelId, columnModel.columnModelId);

        return this.columnQuery(columnModel, columnShare, inChildRelation, database, option);
    }

    private structColumnQuery(
        erdDocument: ErdDocument, columnModel: StructColumnModel, option: DdlOption
    ): string | null {
        const structModel = erdDocument.findStructColumnShareModel(columnModel.structShareModelId);
        if (structModel == null) {
            return null;
        }

        const typeExpression = buildStructTypeExpression(
            erdDocument, structModel, { escape: (value: string) => this.escape(value) }
        );
        const overrideName = overrideColumnName(columnModel, structModel);

        const notNullSuffix = (columnModel.notNull === true) ? " NOT NULL" : "";
        const baseQuery = `${this.escape(overrideName.physicalName)} ${typeExpression}${notNullSuffix}`;

        return this.structColumnQueryWithOption(baseQuery, structModel, overrideName, option);
    }

    private initTableCheckExpression(checkExpression: string, columnPairs: ColumnModelPair[]): string {
        const nameMap = new Map(columnPairs.map(pair => {
            const overrideName = overrideColumnName(pair.columnModel, pair.columnShareModel);
            return [overrideName.physicalName, this.escape(overrideName.physicalName)];
        }));

        return checkExpression.replace(/\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, name) => {
            return nameMap.get(name) ?? `\${${name}}`;
        });
    }

    private columnQuery(
        columnModel: SimpleColumnModel, columnShareModel: ColumnShareModel, inChildRelation: boolean,
        database: Database, option: DdlOption
    ) {
        const attributes = [columnShareModel.specifiedColumnType(inChildRelation)];

        const characterSet = columnShareModel.characterSet(database);
        if (characterSet !== "") {
            attributes.push(`CHARACTER SET ${characterSet}`);
        }
        if (columnShareModel.collate !== "") {
            attributes.push(`COLLATE ${this.escapeCollate(columnShareModel.collate)}`);
        }
        if (columnShareModel.unsigned && columnShareModel.columnType.withUnsigned) {
            attributes.push("UNSIGNED");
        }

        if (columnShareModel.optionExpression !== "") {
            attributes.push(columnShareModel.optionExpression);
        }

        if (columnModel.notNull) {
            attributes.push("NOT NULL");
        }
        if (columnModel.autoIncrement && columnShareModel.columnType.withAutoIncrement) {
            attributes.push(this.autoIncrementKeyword);
        }

        const overrideName = overrideColumnName(columnModel, columnShareModel);

        if (columnModel.unique && (this.supportsUniqueKey === true)) {
            attributes.push("UNIQUE");
        }
        if (columnModel.defaultValue) {
            attributes.push("DEFAULT " + columnModel.defaultValue);
        }

        const checkExpression = this.initColumnCheckExpression(columnShareModel, overrideName);

        const query = `${this.escape(overrideName.physicalName)} ` + attributes.join(" ")
        return this.columnQueryWithOption(query, columnShareModel, overrideName, option) + checkExpression;
    }

    private initColumnCheckExpression(columnShare: ColumnShareModel, overrideName: { physicalName: string }) {
        if (columnShare.checkExpression === "") {
            return "";
        }

        const escapedName = this.escape(overrideName.physicalName);
        const resolved = columnShare.checkExpression.replace(/\$\{this\}/g, escapedName);

        return ` CHECK (${resolved})`;
    }

    private initUniqueConstraintQuery(uniqueKeysModels: readonly TableUniqueKeysModel[], columnPairs: ColumnModelPair[]) {
        const columnPairMapping = new Map(columnPairs.map(pair => [pair.columnModel.columnModelId, pair]));

        return uniqueKeysModels
            .filter(uniqueKeysModel => (uniqueKeysModel.uniqueKeysColumnModels.length > 0))
            .map(uniqueKeysModel => {
                const constraintName = (uniqueKeysModel.physicalName !== "")
                    ? `CONSTRAINT ${this.escape(uniqueKeysModel.physicalName)} ` : "";

                const constraintDefinitions = uniqueKeysModel.uniqueKeysColumnModels
                    .map(uniqueDefinition => {
                        const pair = columnPairMapping.get(uniqueDefinition.columnModelId)!;
                        return (pair != null) ? { uniqueDefinition, ...pair } : null;
                    })
                    .filter(pair => (pair != null))
                    .map(pair => {
                        const { uniqueDefinition, columnModel, columnShareModel } = pair;
                        const overrideName = overrideColumnName(columnModel, columnShareModel);

                        const order = (uniqueDefinition.sortOrderType != "")
                            ? ` ${uniqueDefinition.sortOrderType}` : "";
                        return `${this.escape(overrideName.physicalName)}${order}`;
                    });

                if (constraintDefinitions.length === 0) {
                    return null;
                }

                return `${constraintName}UNIQUE (${constraintDefinitions.join(", ")})`;
            })
            .filter(constraint => (constraint != null));
    }

    createIndexDdl(erdDocument: ErdDocument, option: DdlOption): string[] {
        if (option.withIndex === false) {
            return [];
        }

        const tableViewModels = erdDocument.getTableViewModels();
        const queries = tableViewModels.flatMap(tableViewModel => {
            return this.createIndexStatements(erdDocument, tableViewModel, option.tableQualification);
        });

        return (queries.length > 0) ? ["/* create indexes. */", ...queries, ""] : [];
    }

    private createIndexStatements(
        erdDocument: ErdDocument, tableViewModel: TableViewModel, tableQualification: TableQualification
    ): string[] {
        const tableModel: TableModel = tableViewModel.tableModel;
        const tableName = this.tableReference(erdDocument, tableModel, tableQualification);

        return tableModel.tableIndexModels.map(indexModel => {
            const columnQueries = indexModel.indexColumnModels.map(indexColumn => {
                // INDEX は simple カラムに限定されるため、構造上 struct が混入することはない
                const columnModel = erdDocument.findColumnModel(indexColumn.columnModelId) as SimpleColumnModel;
                const columnShareModel = erdDocument.findColumnShareModel(columnModel.columnShareModelId) as ColumnShareModel;

                const overrideName = overrideColumnName(columnModel, columnShareModel);
                const columnName = this.escape(overrideName.physicalName);
                const sortQuery = indexColumn.querySort();

                return columnName + (sortQuery ? ` ${sortQuery}` : "");
            });

            const indexOptionValues = [indexModel.indexOption, (indexModel.clustered ? "CLUSTERED" : "")]
                .filter(value => (value !== ""));

            const indexOption = (indexOptionValues.length > 0) ? `${indexOptionValues.join(" ")} ` : ""
            const indexTypeQuery = indexModel.indexType ? ` USING ${indexModel.indexType}` : "";
            const indexName = this.escape(indexModel.physicalName);
            return this.indexQuery({ indexOption, indexName, tableName, indexTypeQuery, columnQueries });
        });
    }

    createForeignKeyDdl(erdDocument: ErdDocument, option: DdlOption) {
        if (option.withForeignKey === false) {
            return [];
        }

        const relationViewModels = toForeignKeyRelationViews(erdDocument);
        const queries = relationViewModels.map(relationViewModel => {
            return this.createForeignKeyStatement(erdDocument, relationViewModel, option.tableQualification);
        });

        return (queries.length > 0) ? ["/* create foreign keys. */", ...queries, ""] : [];
    }

    private createForeignKeyStatement(
        erdDocument: ErdDocument, relationViewModel: RelationViewModel, tableQualification: TableQualification
    ): string {
        const relationModel: RelationModel = relationViewModel.relationModel;

        const childTableViewModel = erdDocument.findTableViewModel(relationModel.childTableModelId) as TableViewModel;
        const childTableModel = childTableViewModel.tableModel;

        const parentTableViewModel = erdDocument.findTableViewModel(relationModel.parentTableModelId) as TableViewModel;
        const parentTableModel = parentTableViewModel.tableModel;

        const pairColumnNames = relationModel.relationPairs.map(relationPair => {
            // FK の親子カラムは PK 由来の simple カラムに限定される
            const childColumnModel = erdDocument.findColumnModel(relationPair.childColumnModelId) as SimpleColumnModel;
            const childColumnShareModel = erdDocument.findColumnShareModel(childColumnModel.columnShareModelId) as ColumnShareModel;

            const parentColumnModel = erdDocument.findColumnModel(relationPair.parentColumnModelId) as SimpleColumnModel;
            const parentColumnShareModel = (parentColumnModel.columnShareModelId === childColumnModel.columnShareModelId)
                ? childColumnShareModel : erdDocument.findColumnShareModel(parentColumnModel.columnShareModelId) as ColumnShareModel;

            const parentColumnName = overrideColumnName(parentColumnModel, parentColumnShareModel);
            const childColumnName = overrideColumnName(childColumnModel, childColumnShareModel);

            return {
                parent: this.escape(parentColumnName.physicalName),
                child: this.escape(childColumnName.physicalName)
            };
        });

        const parentTableName = this.tableReference(erdDocument, parentTableModel, tableQualification);
        const childTableName = this.tableReference(erdDocument, childTableModel, tableQualification);

        return this.foreignKeyQuery({
            childTableName,
            parentTableName,
            childColumnNames: pairColumnNames.map(pair => pair.child),
            parentColumnNames: pairColumnNames.map(pair => pair.parent),
            onUpdateAction: relationModel.onUpdateAction,
            onDeleteAction: relationModel.onDeleteAction
        });
    }

    private createTableTemplateDdl(erdDocument: ErdDocument, option: DdlOption): string[] {
        if (option.withTableTemplate === false) {
            return [];
        }

        const expansions = this.expandTableTemplates(erdDocument, option.tableQualification);
        const queries = expansions.flatMap(expansion => this.toTemplateDdlLines(expansion));

        return (queries.length > 0) ? ["/* table templates. */\n", ...queries] : [];
    }

    private toTemplateDdlLines(expansion: TemplateExpansion): string[] {
        // 不正なパターンは対象なし扱いにせず、出力上で気づけるようにする
        if (expansion.status === "invalidPattern") {
            // 構文エラーのメッセージはパターン自体を /.../ で囲んで含むため、コメントの区切り記号が現れ得る
            const warning = SqlComment.block(`invalid pattern in template '${expansion.name}': ${expansion.message}`);
            return [warning, ""];
        }

        // prologue は対象テーブルのクエリの前提であり、対象が無ければ単独で出力しない
        if (expansion.tables.length === 0) {
            return [];
        }

        const nameLine = SqlComment.line(expansion.name);
        const prologueLines = (expansion.prologue !== "") ? [expansion.prologue, ""] : [];
        const tableQueries = expansion.tables.map(table => `${table.query}\n`);

        return [nameLine, ...prologueLines, ...tableQueries, ""];
    }

    public expandTableTemplates(erdDocument: ErdDocument, tableQualification: TableQualification): TemplateExpansion[] {
        const enabledTemplates = erdDocument.erdSettingModel.tableDdlTemplates
            .filter(template => (template.enabled === true));

        return enabledTemplates.map(template => this.expandTemplate(erdDocument, template, tableQualification));
    }

    private expandTemplate(
        erdDocument: ErdDocument, template: TableDdlTemplateModel, tableQualification: TableQualification
    ): TemplateExpansion {
        const tablePattern = TableDdlTemplateModel.compilePattern(template.tableNamePattern);
        const columnPattern = TableDdlTemplateModel.compilePattern(template.columnNamePattern);

        const invalidPattern = [tablePattern, columnPattern]
            .find((pattern): pattern is { status: "invalid", message: string } => (pattern.status === "invalid"));
        if (invalidPattern != null) {
            return {
                templateId: template.templateId, name: template.name,
                status: "invalidPattern", message: invalidPattern.message
            };
        }

        const matchedTables = erdDocument.getTableViewModels()
            .map(tableView => tableView.tableModel)
            .filter(table => this.matchesTable(table, tablePattern))
            .map(table => {
                const columnName = this.findMatchedColumnName(erdDocument, table, columnPattern);
                return { table, columnName };
            })
            .filter(matched => (columnPattern.status === "none") || (matched.columnName != null));

        const tables = matchedTables.map(matched => {
            const placeholders = this.initTemplatePlaceholders(
                erdDocument, matched.table, matched.columnName, tableQualification
            );

            // 前後の空白だけの違いが、比較やマイグレーションで変更扱いされないようにする
            const query = resolvePlaceholders(template.tableQuery, placeholders).trim();
            return {
                schemaName: this.toSchemaName(erdDocument, matched.table),
                tableName: matched.table.physicalName,
                query
            };
        });

        return {
            templateId: template.templateId, name: template.name,
            status: "expanded", prologue: template.prologue.trim(), tables
        };
    }

    private matchesTable(tableModel: TableModel, tablePattern: PatternCompilation): boolean {
        return (tablePattern.status !== "valid") || tablePattern.regex.test(tableModel.physicalName);
    }

    // 対象はテーブル直下のカラムのみ(STRUCT の子フィールドは対象外)
    private findMatchedColumnName(
        erdDocument: ErdDocument, table: TableModel, columnPattern: PatternCompilation
    ): string | null {
        if (columnPattern.status !== "valid") {
            return null;
        }

        const columnNames = erdDocument.toAllColumnsWithStruct(table).flatMap(column => {
            const shareModel = ColumnModel.isStructColumn(column)
                ? erdDocument.findStructColumnShareModel(column.structShareModelId)
                : erdDocument.findColumnShareModel(column.columnShareModelId);
            if (shareModel == null) {
                return [];
            }

            return [overrideColumnName(column, shareModel).physicalName];
        });

        const matchedName = columnNames.find(columnName => columnPattern.regex.test(columnName));
        return matchedName ?? null;
    }

    private initTemplatePlaceholders(
        erdDocument: ErdDocument, tableModel: TableModel, columnName: string | null,
        tableQualification: TableQualification
    ): Map<string, string> {
        const schemaName = this.qualifyingSchemaName(erdDocument, tableModel, tableQualification);
        const placeholders = new Map<string, string>([
            ["table", this.tableReference(erdDocument, tableModel, tableQualification)],
            // 識別子の組み立て用途のため、スキーマ修飾・エスケープを行わない
            ["simpleTable", tableModel.physicalName],
            ["schema", (schemaName !== "") ? this.escape(schemaName) : ""]
        ]);

        if (columnName != null) {
            placeholders.set("column", this.escape(columnName));
        }

        return placeholders;
    }

    createCommentDdl(erdDocument: ErdDocument, option: DdlOption): string[] {
        if (option.withTable === false) {
            return [];
        }

        const tableViewModels = erdDocument.getTableViewModels();
        const queries = tableViewModels.flatMap(tableViewModel => {
            const commentQueries = this.createCommentStatements(erdDocument, tableViewModel, option);

            return (commentQueries.length > 0) ? [...commentQueries, ""] : [];
        });

        return (queries.length > 0) ? ["/* create comments. */", ...queries, ""] : [];
    }

    private createCommentStatements(erdDocument: ErdDocument, tableViewModel: TableViewModel, option: DdlOption): string[] {
        const escape = (org: string) => this.escape(org);
        const tableReference = this.tableReference(erdDocument, tableViewModel.tableModel, option.tableQualification);

        return this.commentQuery(erdDocument, tableViewModel, tableReference, option, escape);
    }

    private escape(org: string): string {
        if (this.reservedWords.has(org.toUpperCase()) === false) {
            return org;
        }

        return this.escapeString(org);
    }
}

// virtual リレーションは canvas 上の表現だけで、DB に外部キー制約を持たない。
const toForeignKeyRelationViews = (erdDocument: ErdDocument): RelationViewModel[] => {
    return erdDocument.getRelationViewModels()
        .filter(relationView => (relationView.relationModel.relationType === "real"));
};

type ColumnModelPair = { columnModel: ColumnModel, columnShareModel: ColumnShareModel, inChildRelation: boolean };

const toDdlTableKey = (schemaName: string, tableName: string): string => {
    return `${schemaName} ${tableName}`;
};

const primaryKeyQueryForConstraint = (columns: string[]): string => {
    return `PRIMARY KEY (${columns.join(", ")})`;
};

const foreignKeyQueryForAlter = (args: ForeignKeyQueryArgs): string => {
    const alterQueries = [
        `ADD FOREIGN KEY (${args.childColumnNames.join(", ")})`,
        `REFERENCES ${args.parentTableName} (${args.parentColumnNames.join(", ")})`,
        `ON UPDATE ${args.onUpdateAction}`,
        `ON DELETE ${args.onDeleteAction}`
    ];

    return `ALTER TABLE ${args.childTableName}\n    ${alterQueries.join("\n    ")};\n`;
};

const resolvePlaceholders = (query: string, placeholders: Map<string, string>): string => {
    return query.replace(/\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, name) => {
        return placeholders.get(name) ?? `\${${name}}`;
    });
};

// cSpell:disable

const commonReservedWords = [
    "ALL", "AND", "ANY", "AS", "ASC", "BETWEEN", "BY", "CASE", "CHECK", "COLUMN", "CONSTRAINT", "CREATE",
    "CROSS", "CURRENT_DATE", "CURRENT_TIME", "CURRENT_TIMESTAMP", "CURRENT_USER", "DATABASE", "DEFAULT",
    "DELETE", "DESC", "DISTINCT", "DROP", "ELSE", "END", "EXISTS", "FALSE", "FETCH", "FOR", "FOREIGN",
    "FROM", "FULL", "GRANT", "GROUP", "HAVING", "IF", "IN", "INNER", "INSERT", "INTERSECT", "INTO", "IS",
    "JOIN", "KEY", "LEFT", "LIKE", "LIMIT", "NATURAL", "NOT", "NULL", "ON", "OR", "ORDER", "OUTER",
    "PRIMARY", "REFERENCES", "RETURN", "RIGHT", "SCHEMA", "SELECT", "SET", "TABLE", "THEN", "TO", "TRUE",
    "UNION", "UNIQUE", "UPDATE", "USER", "USING", "VALUES", "WHEN", "WHERE", "WITH"
];

const postgresReservedWords = [
    "ABORT", "ABSOLUTE", "ACCESS", "ACTION", "ADMIN", "AFTER", "AGGREGATE", "ALSO", "ALTER", "ALWAYS",
    "ANALYSE", "ANALYZE", "ARRAY", "ASSERTION", "ASSIGNMENT", "ASYMMETRIC", "AT", "ATOMIC", "ATTACH",
    "ATTRIBUTE", "AUTHORIZATION", "BACKWARD", "BEFORE", "BEGIN", "BIGINT", "BINARY", "BIT", "BOOLEAN",
    "BOTH", "BREADTH", "CACHE", "CALL", "CALLED", "CASCADE", "CASCADED", "CAST", "CATALOG", "CHAIN",
    "CHAR", "CHARACTER", "CHARACTERISTICS", "CHECKPOINT", "CLASS", "CLOSE", "CLUSTER", "COALESCE",
    "COLLATE", "COLLATION", "COLUMNS", "COMMENT", "COMMENTS", "COMMIT", "COMMITTED", "CONCURRENTLY",
    "CONFIGURATION", "CONFLICT", "CONNECTION", "CONSTRAINTS", "CONTENT", "CONTINUE", "CONVERSION", "COPY",
    "COST", "CSV", "CUBE", "CURRENT", "CURRENT_CATALOG", "CURRENT_ROLE", "CURRENT_SCHEMA", "CURSOR",
    "CYCLE", "DATA", "DAY", "DEALLOCATE", "DEC", "DECIMAL", "DECLARE", "DEFERRABLE", "DEFERRED",
    "DEFINER", "DELIMITER", "DELIMITERS", "DEPENDS", "DEPTH", "DEREFERENCE", "DETACH", "DICTIONARY",
    "DISABLE", "DISCARD", "DISTRIBUTED", "DO", "DOCUMENT", "DOMAIN", "DOUBLE", "EACH", "ENABLE",
    "ENCODING", "ENCRYPTED", "ENUM", "ESCAPE", "EVENT", "EXCEPT", "EXCLUDE", "EXCLUDING", "EXCLUSIVE",
    "EXECUTE", "EXPLAIN", "EXPRESSION", "EXTENSION", "EXTERNAL", "EXTRACT", "FAMILY", "FILTER",
    "FINALIZE", "FIRST", "FLOAT", "FOLLOWING", "FORCE", "FORWARD", "FREEZE", "FUNCTION", "FUNCTIONS",
    "GENERATED", "GLOBAL", "GRANTED", "GREATEST", "GROUPING", "GROUPS", "HANDLER", "HEADER", "HOLD",
    "HOUR", "IDENTITY", "ILIKE", "IMMEDIATE", "IMMUTABLE", "IMPLICIT", "IMPORT", "INCLUDE", "INCLUDING",
    "INCREMENT", "INDENT", "INDEX", "INDEXES", "INHERIT", "INHERITS", "INITIALLY", "INLINE", "INOUT",
    "INPUT", "INSENSITIVE", "INSTEAD", "INT", "INTEGER", "INTERVAL", "INVOKER", "ISNULL", "ISOLATION",
    "LABEL", "LANGUAGE", "LARGE", "LAST", "LATERAL", "LEADING", "LEAKPROOF", "LEAST", "LEVEL", "LISTEN",
    "LOAD", "LOCAL", "LOCALTIME", "LOCALTIMESTAMP", "LOCATION", "LOCK", "LOCKED", "LOGGED", "MAPPING",
    "MATCH", "MATERIALIZED", "MAXVALUE", "METHOD", "MINUTE", "MINVALUE", "MODE", "MONTH", "MOVE", "NAME",
    "NAMES", "NATIONAL", "NCHAR", "NEW", "NEXT", "NFC", "NFD", "NFKC", "NFKD", "NO", "NONE", "NORMALIZE",
    "NORMALIZED", "NOTHING", "NOTIFY", "NOTNULL", "NOWAIT", "NULLIF", "NULLS", "NUMERIC", "OBJECT", "OF",
    "OFF", "OFFSET", "OIDS", "OLD", "ONLY", "OPERATOR", "OPTION", "OPTIONS", "ORDINALITY", "OTHERS",
    "OUT", "OVER", "OVERLAPS", "OVERLAY", "OVERRIDING", "OWNED", "OWNER", "PARALLEL", "PARSER", "PARTIAL",
    "PARTITION", "PASSING", "PASSWORD", "PLANS", "POLICY", "POSITION", "PRECEDING", "PRECISION",
    "PREPARE", "PREPARED", "PRESERVE", "PRIOR", "PRIVILEGES", "PROCEDURAL", "PROCEDURE", "PROCEDURES",
    "PROGRAM", "PUBLICATION", "QUOTE", "RANGE", "READ", "REAL", "REASSIGN", "RECHECK", "RECURSIVE",
    "REF", "REFERENCING", "REFRESH", "REINDEX", "RELATIVE", "RELEASE", "RENAME", "REPEATABLE", "REPLACE",
    "REPLICA", "RESET", "RESTART", "RESTRICT", "RETURNING", "RETURNS", "REVOKE", "ROLE", "ROLLBACK",
    "ROLLUP", "ROUTINE", "ROUTINES", "ROW", "ROWS", "RULE", "SAVEPOINT", "SCHEMAS", "SCROLL", "SEARCH",
    "SECOND", "SECURITY", "SEQUENCE", "SEQUENCES", "SERIALIZABLE", "SERVER", "SESSION", "SESSION_USER",
    "SETOF", "SETS", "SHARE", "SHOW", "SIMILAR", "SIMPLE", "SKIP", "SMALLINT", "SNAPSHOT", "SOME", "SQL",
    "STABLE", "STANDALONE", "START", "STATEMENT", "STATISTICS", "STDIN", "STDOUT", "STORAGE", "STORED",
    "STRICT", "STRIP", "SUBSTRING", "SYMMETRIC", "SYSID", "SYSTEM", "TABLES", "TABLESAMPLE",
    "TABLESPACE", "TEMP", "TEMPLATE", "TEMPORARY", "TEXT", "TIES", "TIME", "TIMESTAMP", "TRAILING",
    "TRANSACTION", "TRANSFORM", "TREAT", "TRIGGER", "TRIM", "TYPE", "TYPES", "UESCAPE", "UNBOUNDED",
    "UNCOMMITTED", "UNENCRYPTED", "UNKNOWN", "UNLISTEN", "UNLOGGED", "UNTIL", "VACUUM", "VALID",
    "VALIDATE", "VALIDATOR", "VALUE", "VARCHAR", "VARIADIC", "VARYING", "VERBOSE", "VERSION", "VIEW",
    "VIEWS", "VOLATILE", "WHITESPACE", "WINDOW", "WITHIN", "WITHOUT", "WORK", "WRAPPER", "WRITE", "XML",
    "XMLATTRIBUTES", "XMLCONCAT", "XMLELEMENT", "XMLEXISTS", "XMLFOREST", "XMLNAMESPACES", "XMLPARSE",
    "XMLPI", "XMLROOT", "XMLSERIALIZE", "XMLTABLE", "YEAR", "YES", "ZONE"
];

const mysqlReservedWords = [
    "ACCESSIBLE", "ACCOUNT", "ACTIVE", "ADD", "ADMIN", "AFTER", "AGAINST", "AGGREGATE", "ALGORITHM",
    "ALTER", "ALWAYS", "ANALYZE", "ASENSITIVE", "AT", "AUTOCOMMIT", "AUTOEXTEND_SIZE", "AUTO_INCREMENT",
    "AVG", "AVG_ROW_LENGTH", "BACKUP", "BEFORE", "BEGIN", "BIGINT", "BINARY", "BINLOG", "BIT", "BLOB",
    "BLOCK", "BOOL", "BOOLEAN", "BOTH", "BTREE", "BUFFER", "BYTE", "CACHE", "CALL", "CASCADE", "CASCADED",
    "CAST", "CATALOG_NAME", "CHAIN", "CHANGE", "CHANGED", "CHANNEL", "CHAR", "CHARACTER", "CHARSET",
    "CHECKSUM", "CIPHER", "CLASS_ORIGIN", "CLIENT", "CLONE", "CLOSE", "COALESCE", "CODE", "COLLATE",
    "COLLATION", "COLUMN_FORMAT", "COLUMN_NAME", "COLUMNS", "COMMENT", "COMMIT", "COMMITTED",
    "COMPLETION", "COMPONENT", "COMPRESSED", "COMPRESSION", "CONCURRENT", "CONDITION", "CONNECTION",
    "CONSISTENT", "CONSTRAINT_CATALOG", "CONSTRAINT_NAME", "CONSTRAINT_SCHEMA", "CONTAINS", "CONTEXT",
    "CONTINUE", "CONVERT", "CPU", "CREATE", "CUBE", "CUME_DIST", "CURRENT", "CURSOR", "CURSOR_NAME",
    "DATA", "DATABASES", "DATAFILE", "DATE", "DATETIME", "DAY", "DAY_HOUR", "DAY_MICROSECOND",
    "DAY_MINUTE", "DAY_SECOND", "DEALLOCATE", "DEC", "DECIMAL", "DECLARE", "DEFAULT", "DEFAULT_AUTH",
    "DEFINER", "DEFINITION", "DELAYED", "DELAY_KEY_WRITE", "DENSE_RANK", "DESCRIBE", "DESCRIPTION",
    "DES_KEY_FILE", "DETAIL", "DETERMINISTIC", "DIAGNOSTICS", "DIRECTORY", "DISABLE", "DISCARD", "DISK",
    "DISTINCT", "DISTINCTROW", "DIV", "DO", "DOUBLE", "DROP", "DUAL", "DUMPFILE", "DUPLICATE", "DYNAMIC",
    "EACH", "ELSEIF", "EMPTY", "ENABLE", "ENCLOSED", "ENCRYPTION", "ENDS", "ENGINE", "ENGINES", "ENUM",
    "ERROR", "ERRORS", "ESCAPE", "ESCAPED", "EVENT", "EVERY", "EXCEPT", "EXCHANGE", "EXCLUDE", "EXECUTE",
    "EXPANSION", "EXPIRE", "EXPLAIN", "EXPORT", "EXTENDED", "EXTENT_SIZE", "FAST", "FAULTS", "FETCH",
    "FIELDS", "FILE", "FILE_BLOCK_SIZE", "FILTER", "FIRST", "FIRST_VALUE", "FIXED", "FLOAT", "FLOAT4",
    "FLOAT8", "FLUSH", "FOLLOWING", "FOLLOWS", "FORCE", "FORMAT", "FOUND", "GENERAL", "GENERATED",
    "GEOMETRY", "GEOMETRYCOLLECTION", "GET", "GLOBAL", "GRANTS", "GROUPING", "GROUPS", "HANDLER", "HASH",
    "HELP", "HIGH_PRIORITY", "HISTOGRAM", "HISTORY", "HOST", "HOSTS", "HOUR", "HOUR_MICROSECOND",
    "HOUR_MINUTE", "HOUR_SECOND", "IDENTIFIED", "IGNORE", "IGNORE_SERVER_IDS", "IMPORT",
    "IMPORT_TABLESPACE", "INACTIVE", "INDEXES", "INFILE", "INITIAL_SIZE", "INOUT", "INSENSITIVE",
    "INSERT_METHOD", "INSTALL", "INSTANCE", "INT", "INT1", "INT2", "INT3", "INT4", "INT8", "INTEGER",
    "INTERVAL", "INTO", "INVISIBLE", "INVOKER", "IO", "IO_AFTER_GTIDS", "IO_BEFORE_GTIDS", "IO_THREAD",
    "IPC", "ISOLATION", "ISSUER", "ITERATE", "JSON", "JSON_TABLE", "KEYS", "KEY_BLOCK_SIZE", "KILL",
    "LAG", "LANGUAGE", "LAST", "LAST_VALUE", "LATERAL", "LEAD", "LEADING", "LEAVE", "LEAVES", "LESS",
    "LEVEL", "LINEAR", "LINES", "LINESTRING", "LIST", "LOAD", "LOCAL", "LOCALTIME", "LOCALTIMESTAMP",
    "LOCK", "LOCKED", "LOGS", "LONG", "LONGBLOB", "LONGTEXT", "LOOP", "LOW_PRIORITY", "MASTER",
    "MASTER_AUTO_POSITION", "MASTER_BIND", "MASTER_CONNECT_RETRY", "MASTER_DELAY",
    "MASTER_HEARTBEAT_PERIOD", "MASTER_HOST", "MASTER_LOG_FILE", "MASTER_LOG_POS", "MASTER_PASSWORD",
    "MASTER_PORT", "MASTER_RETRY_COUNT", "MASTER_SERVER_ID", "MASTER_SSL", "MASTER_SSL_CA",
    "MASTER_SSL_CAPATH", "MASTER_SSL_CERT", "MASTER_SSL_CIPHER", "MASTER_SSL_CRL", "MASTER_SSL_CRLPATH",
    "MASTER_SSL_KEY", "MASTER_SSL_VERIFY_SERVER_CERT", "MASTER_TLS_VERSION", "MASTER_USER", "MATCH",
    "MAXVALUE", "MEDIUMBLOB", "MEDIUMINT", "MEDIUMTEXT", "MEMBER", "MEMORY", "MERGE", "MESSAGE_TEXT",
    "MICROSECOND", "MIDDLEINT", "MIGRATE", "MINUTE", "MINUTE_MICROSECOND", "MINUTE_SECOND", "MODE",
    "MODIFIES", "MODIFY", "MONTH", "MULTILINESTRING", "MULTIPOINT", "MULTIPOLYGON", "MUTEX",
    "MYSQL_ERRNO", "NAME", "NAMES", "NATIONAL", "NCHAR", "NDB", "NDBCLUSTER", "NESTED",
    "NETWORK_NAMESPACE", "NEVER", "NEW", "NEXT", "NO", "NODEGROUP", "NONE", "NOWAIT", "NO_WAIT",
    "NO_WRITE_TO_BINLOG", "NULLS", "NUMBER", "NUMERIC", "NVARCHAR", "OF", "OFF", "OFFSET", "OJ", "OLD",
    "ONE", "ONLY", "OPEN", "OPTIMIZE", "OPTIMIZER_COSTS", "OPTION", "OPTIONAL", "OPTIONALLY", "OPTIONS",
    "ORDINALITY", "ORGANIZATION", "OTHERS", "OUT", "OUTFILE", "OVER", "OWNER", "PACK_KEYS", "PAGE",
    "PARSER", "PARSE_GCOL_EXPR", "PARTIAL", "PARTITION", "PARTITIONING", "PARTITIONS", "PASSWORD", "PATH",
    "PERSIST", "PERSIST_ONLY", "PHASE", "PLUGIN", "PLUGINS", "PLUGIN_DIR", "POINT", "POLYGON", "PORT",
    "PRECEDES", "PRECEDING", "PRECISION", "PREPARE", "PRESERVE", "PREV", "PRIVILEGES", "PROCEDURE",
    "PROCESS", "PROCESSLIST", "PROFILE", "PROFILES", "PROXY", "PURGE", "QUARTER", "QUERY", "QUICK",
    "RANGE", "RANK", "READ", "READS", "READ_ONLY", "READ_WRITE", "REAL", "REBUILD", "RECOVER",
    "RECURSIVE", "REDOFILE", "REDO_BUFFER_SIZE", "REDUNDANT", "REFERENCE", "REGEXP", "RELAY", "RELAYLOG",
    "RELAY_LOG_FILE", "RELAY_LOG_POS", "RELAY_THREAD", "RELEASE", "RELOAD", "REMOTE", "REMOVE", "RENAME",
    "REORGANIZE", "REPAIR", "REPEAT", "REPEATABLE", "REPLACE", "REPLICATE_DO_DB", "REPLICATE_DO_TABLE",
    "REPLICATE_IGNORE_DB", "REPLICATE_IGNORE_TABLE", "REPLICATE_REWRITE_DB", "REPLICATE_WILD_DO_TABLE",
    "REPLICATE_WILD_IGNORE_TABLE", "REPLICATION", "REQUIRE", "RESET", "RESIGNAL", "RESOURCE", "RESPECT",
    "RESTART", "RESTORE", "RESTRICT", "RESUME", "RETURNED_SQLSTATE", "RETURNS", "REUSE", "REVERSE",
    "REVOKE", "ROLE", "ROLLBACK", "ROLLUP", "ROTATE", "ROUTINE", "ROW", "ROWS", "ROW_COUNT", "ROW_FORMAT",
    "ROW_NUMBER", "RTREE", "SAVEPOINT", "SCHEDULE", "SCHEMA", "SCHEMA_NAME", "SECOND", "SECONDARY",
    "SECONDARY_ENGINE", "SECONDARY_LOAD", "SECONDARY_UNLOAD", "SECOND_MICROSECOND", "SECURITY",
    "SENSITIVE", "SEPARATOR", "SERIAL", "SERIALIZABLE", "SERVER", "SESSION", "SHARE", "SHOW", "SHUTDOWN",
    "SIGNAL", "SIGNED", "SIMPLE", "SLAVE", "SLOW", "SMALLINT", "SNAPSHOT", "SOCKET", "SOME", "SONAME",
    "SOUNDS", "SOURCE", "SPATIAL", "SPECIFIC", "SQL", "SQLEXCEPTION", "SQLSTATE", "SQLWARNING",
    "SQL_AFTER_GTIDS", "SQL_AFTER_MTS_GAPS", "SQL_BEFORE_GTIDS", "SQL_BIG_RESULT", "SQL_BUFFER_RESULT",
    "SQL_CACHE", "SQL_CALC_FOUND_ROWS", "SQL_NO_CACHE", "SQL_SMALL_RESULT", "SQL_THREAD", "SQL_TSI_DAY",
    "SQL_TSI_HOUR", "SQL_TSI_MINUTE", "SQL_TSI_MONTH", "SQL_TSI_QUARTER", "SQL_TSI_SECOND",
    "SQL_TSI_WEEK", "SQL_TSI_YEAR", "SSL", "STACKED", "START", "STARTING", "STARTS", "STATS_AUTO_RECALC",
    "STATS_PERSISTENT", "STATS_SAMPLE_PAGES", "STATUS", "STOP", "STORAGE", "STORED", "STRAIGHT_JOIN",
    "STRING", "SUBCLASS_ORIGIN", "SUBJECT", "SUBPARTITION", "SUBPARTITIONS", "SUPER", "SUSPEND", "SWAPS",
    "SWITCHES", "SYSTEM", "TABLES", "TABLESPACE", "TABLE_CHECKSUM", "TABLE_NAME", "TEMPORARY",
    "TEMPTABLE", "TERMINATED", "TEXT", "THAN", "THREAD_PRIORITY", "TIES", "TIME", "TIMESTAMP",
    "TIMESTAMPADD", "TIMESTAMPDIFF", "TINYBLOB", "TINYINT", "TINYTEXT", "TO", "TRAILING", "TRANSACTION",
    "TRIGGER", "TRIGGERS", "TRUE", "TRUNCATE", "TYPE", "TYPES", "UNCOMMITTED", "UNDEFINED", "UNDO",
    "UNDOFILE", "UNDO_BUFFER_SIZE", "UNICODE", "UNINSTALL", "UNKNOWN", "UNLOCK", "UNSIGNED", "UNTIL",
    "UPGRADE", "USAGE", "USE", "USE_FRM", "UTC_DATE", "UTC_TIME", "UTC_TIMESTAMP", "VALIDATION", "VALUE",
    "VARBINARY", "VARCHAR", "VARCHARACTER", "VARIABLES", "VARYING", "VCPU", "VIEW", "VIRTUAL", "VISIBLE",
    "WAIT", "WARNINGS", "WEEK", "WEIGHT_STRING", "WHILE", "WINDOW", "WITHOUT", "WORK", "WRAPPER", "WRITE",
    "X509", "XA", "XID", "XML", "XOR", "YEAR", "YEAR_MONTH", "ZEROFILL"
];

const mariadbReservedWords = [
    ...mysqlReservedWords,
    "CURRENT_ROLE", "DELETE_DOMAIN_ID", "DO_DOMAIN_IDS", "GENERAL", "IGNORE_DOMAIN_IDS",
    "MASTER_HEARTBEAT_PERIOD", "PAGE_CHECKSUM", "PARSE_VCOL_EXPR", "POSITION", "ROWNUM", "ROWTYPE",
    "SLOW", "STATEMENT", "UTC_DATE", "UTC_TIME", "UTC_TIMESTAMP"
];

const msSqlServerReservedWords = [
    "ADD", "EXTERNAL", "PROCEDURE", "ALL", "FETCH", "PUBLIC", "ALTER", "FILE", "RAISERROR", "AND",
    "FILLFACTOR", "READ", "ANY", "FOR", "READTEXT", "AS", "FOREIGN", "RECONFIGURE", "ASC", "FREETEXT",
    "REFERENCES", "AUTHORIZATION", "FREETEXTTABLE", "REPLICATION", "BACKUP", "FROM", "RESTORE",
    "BEGIN", "FULL", "RESTRICT", "BETWEEN", "FUNCTION", "RETURN", "BREAK", "GOTO", "REVERT", "BROWSE",
    "GRANT", "REVOKE", "BULK", "GROUP", "RIGHT", "BY", "HAVING", "ROLLBACK", "CASCADE", "HOLDLOCK",
    "ROWCOUNT", "CASE", "IDENTITY", "ROWGUIDCOL", "CHECK", "IDENTITY_INSERT", "RULE", "CHECKPOINT",
    "IDENTITYCOL", "SAVE", "CLOSE", "IF", "SCHEMA", "CLUSTERED", "IN", "SECURITYAUDIT", "COALESCE",
    "INDEX", "SELECT", "COLLATE", "INNER", "SEMANTICKEYPHRASETABLE", "COLUMN", "INSERT",
    "SEMANTICSIMILARITYDETAILSTABLE", "COMMIT", "INTERSECT", "SEMANTICSIMILARITYTABLE", "COMPUTE",
    "INTO", "SESSION_USER", "CONSTRAINT", "IS", "SET", "CONTAINS", "JOIN", "SETUSER", "CONTAINSTABLE",
    "KEY", "SHUTDOWN", "CONTINUE", "KILL", "SOME", "CONVERT", "LEFT", "STATISTICS", "CREATE", "LIKE",
    "SYSTEM_USER", "CROSS", "LINENO", "TABLE", "CURRENT", "LOAD", "TABLESAMPLE", "CURRENT_DATE",
    "MERGE", "TEXTSIZE", "CURRENT_TIME", "NATIONAL", "THEN", "CURRENT_TIMESTAMP", "NOCHECK", "TO",
    "CURRENT_USER", "NONCLUSTERED", "TOP", "CURSOR", "NOT", "TRAN", "DATABASE", "NULL", "TRANSACTION",
    "DBCC", "NULLIF", "TRIGGER", "DEALLOCATE", "OF", "TRUNCATE", "DECLARE", "OFF", "TRY_CONVERT",
    "DEFAULT", "OFFSETS", "TSEQUAL", "DELETE", "ON", "UNION", "DENY", "OPEN", "UNIQUE", "DESC",
    "OPENDATASOURCE", "UNPIVOT", "DISK", "OPENQUERY", "UPDATE", "DISTINCT", "OPENROWSET", "UPDATETEXT",
    "DISTRIBUTED", "OPENXML", "USE", "DOUBLE", "OPTION", "USER", "DROP", "OR", "VALUES", "DUMP",
    "ORDER", "VARYING", "ELSE", "OUTER", "VIEW", "END", "OVER", "WAITFOR", "ERRLVL", "PERCENT",
    "WHEN", "ESCAPE", "PIVOT", "WHERE", "EXCEPT", "PLAN", "WHILE", "EXEC", "PRECISION", "WITH",
    "EXECUTE", "PRIMARY", "WITHIN GROUP", "EXISTS", "PRINT", "WRITETEXT", "EXIT", "PROC"
];

const sqliteReservedWords = [
    "ABORT", "ACTION", "ADD", "AFTER", "ALTER", "ALWAYS", "ANALYZE", "ATTACH", "AUTOINCREMENT", "BEFORE",
    "BEGIN", "CASCADE", "CAST", "COLLATE", "COMMIT", "CONFLICT", "CROSS", "CURRENT", "DATABASE",
    "DEFERRABLE", "DEFERRED", "DETACH", "DO", "EACH", "ESCAPE", "EXCEPT", "EXCLUDE", "EXCLUSIVE",
    "EXPLAIN", "FAIL", "FILTER", "FOLLOWING", "FULL", "GENERATED", "GLOB", "GROUPS", "IGNORE",
    "IMMEDIATE", "INDEX", "INDEXED", "INITIALLY", "INSTEAD", "ISNULL", "MATCH", "MATERIALIZED", "NO",
    "NOTHING", "NOTNULL", "NULLS", "OF", "OFFSET", "OTHERS", "OVER", "PARTITION", "PLAN", "PRAGMA",
    "PRECEDING", "QUERY", "RAISE", "RANGE", "RECURSIVE", "REGEXP", "REINDEX", "RELEASE", "RENAME",
    "REPLACE", "RESTRICT", "RETURNING", "ROLLBACK", "ROW", "ROWS", "SAVEPOINT", "TEMP", "TEMPORARY",
    "TIES", "TRANSACTION", "TRIGGER", "UNBOUNDED", "VACUUM", "VIEW", "VIRTUAL", "WINDOW", "WITHOUT"
];

const bigqueryReservedWords = [
    "ASSERT_ROWS_MODIFIED", "DEFINE", "ENUM", "ESCAPE", "EXCLUDE", "GROUPS", "HASH", "IF", "IGNORE",
    "LOOKUP", "MERGE", "PROTO", "QUALIFY", "RESPECT", "STRUCT", "TABLESAMPLE", "TREAT", "UNBOUNDED",
    "WINDOW", "WITHIN"
];

const snowflakeReservedWords = [
    "ACCOUNT", "CLUSTER", "COLLATE", "CONNECT", "CONNECTION", "CURRENT_ACCOUNT", "FILE", "GSCLUSTER",
    "ILIKE", "INCREMENT", "ISSUE", "LOCALTIME", "LOCALTIMESTAMP", "MINUS", "MODIFY", "ORGANIZATION",
    "QUALIFY", "REGEXP", "RENAME", "REVOKE", "RLIKE", "ROW", "ROWS", "SAMPLE", "SOME", "START",
    "TABLESAMPLE", "TRIGGER", "TRY_CAST", "VIEW", "WHENEVER"
];

// cSpell:enable

const tableQuery = (query: string, tableModel: TableModel) => {
    return (tableModel.optionExpression !== "") ? `${query}\n${tableModel.optionExpression}` : query;
};

const tableQueryForMySql = (query: string, tableModel: TableModel, option: DdlOption) => {
    const tableComment = initDdlComment(tableModel.physicalName, tableModel.logicalName, tableModel.description, option);

    const tableOptions = [
        (tableModel.characterSet !== "") ? `CHARACTER SET ${tableModel.characterSet}` : null,
        (tableModel.collate !== "") ? `COLLATE ${tableModel.collate}` : null,
        (tableComment !== "") ? `COMMENT '${escapeComment(tableComment)}'` : null,
        (tableModel.optionExpression !== "") ? `\n${tableModel.optionExpression}` : null
    ].filter(option => (option != null));

    return (tableOptions.length === 0) ? query : `${query} ${tableOptions.join(", ")}`;
};

const columnQueryForMySql = (
    query: string, columnShare: ColumnShareModel, overrideName: OverrideName, option: DdlOption
) => {
    const columnComment = initDdlComment(
        overrideName.physicalName, overrideName.logicalName, columnShare.description, option
    );

    return (columnComment !== "") ? `${query} COMMENT '${escapeComment(columnComment)}'` : query;
};

const tableQueryForBigQuery = (query: string, tableModel: TableModel, option: DdlOption) => {
    const tableComment = initDdlComment(tableModel.physicalName, tableModel.logicalName, tableModel.description, option);

    const tableOptions = [
        (tableComment !== "") ? `OPTIONS(description="${escapeBigQueryOptionDescription(tableComment)}")` : null,
        (tableModel.optionExpression !== "") ? `\n${tableModel.optionExpression}` : null
    ].filter(option => (option != null));

    return (tableOptions.length === 0) ? query : `${query} ${tableOptions.join(", ")}`;
};

const columnQueryForBigQuery = (
    query: string, columnShare: ColumnShareModel, overrideName: OverrideName, option: DdlOption
) => {
    return initBigQueryDescriptionOption(query, columnShare.description, overrideName, option);
};

const structColumnQueryForBigQuery = (
    query: string, structShare: StructColumnShareModel, overrideName: OverrideName, option: DdlOption
) => {
    return initBigQueryDescriptionOption(query, structShare.description, overrideName, option);
};

// simple 行と struct 行でコメント出典モデルは異なるが、BigQuery の OPTIONS 句の組み立ては共通。
const initBigQueryDescriptionOption = (
    query: string, description: string, overrideName: OverrideName, option: DdlOption
) => {
    const comment = initDdlComment(overrideName.physicalName, overrideName.logicalName, description, option);
    return (comment !== "") ? `${query} OPTIONS(description="${escapeBigQueryOptionDescription(comment)}")` : query;
};

// BigQuery の OPTIONS(description="...") は二重引用符で囲むため、\ と " と改行をエスケープする。
// \ は他のエスケープを二重適用しないよう最初に置換する。
const escapeBigQueryOptionDescription = (value: string): string => {
    return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
};

const primaryKeyQueryForBigQuery = (columns: string[]): string => {
    return `PRIMARY KEY (${columns.join(", ")}) NOT ENFORCED`;
};

const foreignKeyQueryForBigQuery = (args: ForeignKeyQueryArgs): string => {
    const alterQueries = [
        `ADD FOREIGN KEY (${args.childColumnNames.join(", ")})`,
        `REFERENCES ${args.parentTableName} (${args.parentColumnNames.join(", ")}) NOT ENFORCED`
    ];

    return `ALTER TABLE ${args.childTableName}\n    ${alterQueries.join("\n    ")};\n`;
};

const indexQueryForBigQuery = (args: IndexQueryArgs): string => {
    return `-- BigQuery: CREATE INDEX is not supported: `
        + `${args.indexName} ON ${args.tableName} (${args.columnQueries.join(", ")})`;
};

const tableQueryForSnowflake = (query: string, tableModel: TableModel, option: DdlOption) => {
    const tableComment = initDdlComment(tableModel.physicalName, tableModel.logicalName, tableModel.description, option);

    const tableOptions = [
        (tableComment !== "") ? `COMMENT = '${escapeComment(tableComment)}'` : null,
        (tableModel.optionExpression !== "") ? `\n${tableModel.optionExpression}` : null
    ].filter(option => (option != null));

    return (tableOptions.length === 0) ? query : `${query} ${tableOptions.join(", ")}`;
};

const columnQueryForSnowflake = (
    query: string, columnShare: ColumnShareModel, overrideName: OverrideName, option: DdlOption
) => {
    const columnComment = initDdlComment(
        overrideName.physicalName, overrideName.logicalName, columnShare.description, option
    );

    return (columnComment !== "") ? `${query} COMMENT '${escapeComment(columnComment)}'` : query;
};

const indexQueryForSnowflake = (args: IndexQueryArgs): string => {
    return `-- Snowflake: CREATE INDEX is not supported on standard tables: `
        + `${args.indexName} ON ${args.tableName} (${args.columnQueries.join(", ")})`;
};

const commentQueryForPostgres = (
    erdDocument: ErdDocument, tableViewModel: TableViewModel, tableReference: string, option: DdlOption,
    escape: (value: string) => string
): string[] => {
    const tableModel: TableModel = tableViewModel.tableModel;
    // postgres は struct 非対応なので、struct を除いて取得するのでよい
    const commentQueries = erdDocument.toAllColumnsExceptStruct(tableModel)
        .map(columnModel => initColumnCommentQueryForPostgres(columnModel, tableReference, erdDocument, option, escape))
        .filter(comment => (comment != null));

    const tableComment = initDdlComment(tableModel.physicalName, tableModel.logicalName, tableModel.description, option);
    if (tableComment !== "") {
        commentQueries.unshift(`COMMENT ON TABLE ${tableReference} IS '${escapeComment(tableComment)}';`);
    }

    return commentQueries;
};

const initColumnCommentQueryForPostgres = (
    columnModel: SimpleColumnModel, tableName: string, erdDocument: ErdDocument, option: DdlOption,
    escape: (value: string) => string
) => {
    const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId) as ColumnShareModel;
    const overrideName = overrideColumnName(columnModel, columnShare);
    const comment = initDdlComment(overrideName.physicalName, overrideName.logicalName, columnShare.description, option);

    if (comment === "") {
        return null;
    }

    const columnName = escape(overrideName.physicalName);
    return `COMMENT ON COLUMN ${tableName}.${columnName} IS '${escapeComment(comment)}';`;
};

const escapeComment = (comment: string) => {
    return comment.replaceAll("'", '"');
};

// BigQuery / Snowflake の COLLATE は単一引用符の文字列リテラルを要求する (例: COLLATE 'und:ci')
const escapeCollateWithSingleQuote = (collate: string): string => {
    return `'${collate.replaceAll("'", "''")}'`;
};

const commentQueryForSqlite = (
    erdDocument: ErdDocument, tableViewModel: TableViewModel, tableReference: string, option: DdlOption,
    escape: (value: string) => string
): string[] => {
    const tableModel: TableModel = tableViewModel.tableModel;
    // SQLite は struct 非対応なので、struct を除いて取得するのでよい
    const commentQueries = erdDocument.toAllColumnsExceptStruct(tableModel)
        .map(columnModel => initColumnCommentQueryForSqlite(columnModel, tableReference, erdDocument, option, escape))
        .filter(comment => (comment != null));

    const tableComment = initDdlComment(tableModel.physicalName, tableModel.logicalName, tableModel.description, option);
    if (tableComment !== "") {
        commentQueries.unshift(`-- ${tableReference}: ${escapeSqliteLineComment(tableComment)}`);
    }

    return commentQueries;
};

const initColumnCommentQueryForSqlite = (
    columnModel: SimpleColumnModel, tableName: string, erdDocument: ErdDocument, option: DdlOption,
    escape: (value: string) => string
): string | null => {
    const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId) as ColumnShareModel;
    const overrideName = overrideColumnName(columnModel, columnShare);
    const comment = initDdlComment(overrideName.physicalName, overrideName.logicalName, columnShare.description, option);

    if (comment === "") {
        return null;
    }

    const columnName = escape(overrideName.physicalName);
    return `-- ${tableName}.${columnName}: ${escapeSqliteLineComment(comment)}`;
};

// SQLiteの `--` は行末までのコメントのため、改行を含むコメントはそのままだと構文破綻する。改行を空白に無害化する。
const escapeSqliteLineComment = (comment: string) => {
    return comment.replaceAll("\n", " ");
};

const foreignKeyQueryForSqlite = (args: ForeignKeyQueryArgs): string => {
    const childColumns = args.childColumnNames.join(", ");
    const parentColumns = args.parentColumnNames.join(", ");

    // TODO 外部キーは CREATE TABLE 内に FOREIGN KEY 句として定義する必要がある
    return "-- Not support foreign key: " +
        `${args.childTableName} (${childColumns}) -> ${args.parentTableName} (${parentColumns})\n`;
};

const exportConfigs: { [key in DatabaseType]: DatabaseDdlCreator } = {
    "postgres": new DatabaseDdlCreator({
        tableQueryWithOption: tableQuery,
        indexQuery: (args: IndexQueryArgs) =>
            `CREATE ${args.indexOption}INDEX ${args.indexName} ON ${args.tableName}`
            + `${args.indexTypeQuery} (${args.columnQueries.join(", ")});`,
        commentQuery: commentQueryForPostgres,
        autoIncrementKeyword: "GENERATED ALWAYS AS IDENTITY",
        reservedWords: [...commonReservedWords, ...postgresReservedWords],
        escapeString: (value: string) => `"${value}"`, // PostgreSQL uses double quotes as escape character
        escapeCollate: (collate: string) => (collate.startsWith('"') && collate.endsWith('"')) ? collate : `"${collate}"`
    }),

    "mysql": new DatabaseDdlCreator({
        tableQueryWithOption: tableQueryForMySql,
        columnQueryWithOption: columnQueryForMySql,
        indexQuery: (args: IndexQueryArgs) =>
            `CREATE ${args.indexOption}INDEX ${args.indexName}${args.indexTypeQuery}`
            + ` ON ${args.tableName} (${args.columnQueries.join(", ")});`,
        commentQuery: () => [],
        autoIncrementKeyword: "AUTO_INCREMENT",
        reservedWords: [...commonReservedWords, ...mysqlReservedWords],
        escapeString: (value: string) => '`' + value + '`' // MySQL uses backticks as escape character
    }),

    "mariadb": new DatabaseDdlCreator({
        tableQueryWithOption: tableQueryForMySql,
        columnQueryWithOption: columnQueryForMySql,
        indexQuery: (args: IndexQueryArgs) =>
            `CREATE ${args.indexOption}INDEX ${args.indexName}${args.indexTypeQuery}`
            + ` ON ${args.tableName} (${args.columnQueries.join(", ")});`,
        commentQuery: () => [],
        autoIncrementKeyword: "AUTO_INCREMENT",
        reservedWords: [...commonReservedWords, ...mariadbReservedWords],
        escapeString: (value: string) => '`' + value + '`' // MariaDB uses backticks as escape character
    }),

    "ms_sqlserver": new DatabaseDdlCreator({
        tableQueryWithOption: tableQuery,
        indexQuery: (args: IndexQueryArgs) =>
            `CREATE ${args.indexOption}INDEX ${args.indexName} ON ${args.tableName} (${args.columnQueries.join(", ")});`,
        commentQuery: () => [],
        autoIncrementKeyword: "IDENTITY",
        reservedWords: [...commonReservedWords, ...msSqlServerReservedWords],
        escapeString: (value: string) => `[${value}]` // MS SQL Server uses square brackets as escape character
    }),

    "sqlite": new DatabaseDdlCreator({
        tableQueryWithOption: tableQuery,
        indexQuery: (args: IndexQueryArgs) =>
            `CREATE ${args.indexOption}INDEX ${args.indexName} ON ${args.tableName} (${args.columnQueries.join(", ")});`,
        foreignKeyQuery: foreignKeyQueryForSqlite,
        commentQuery: commentQueryForSqlite,
        autoIncrementKeyword: "",  // 全型 withAutoIncrement:false のため実際には出力されない
        reservedWords: [...commonReservedWords, ...sqliteReservedWords],
        escapeString: (value: string) => `"${value}"` // SQLite uses double quotes as escape character
    }),

    "bigquery": new DatabaseDdlCreator({
        tableQueryWithOption: tableQueryForBigQuery,
        columnQueryWithOption: columnQueryForBigQuery,
        structColumnQueryWithOption: structColumnQueryForBigQuery,
        indexQuery: indexQueryForBigQuery,
        primaryKeyQuery: primaryKeyQueryForBigQuery,
        foreignKeyQuery: foreignKeyQueryForBigQuery,
        supportsUniqueKey: false,
        commentQuery: () => [],
        autoIncrementKeyword: "",
        reservedWords: [...commonReservedWords, ...bigqueryReservedWords],
        escapeString: (value: string) => '`' + value + '`', // BigQuery uses backticks as escape character
        escapeCollate: escapeCollateWithSingleQuote
    }),

    "snowflake": new DatabaseDdlCreator({
        tableQueryWithOption: tableQueryForSnowflake,
        columnQueryWithOption: columnQueryForSnowflake,
        indexQuery: indexQueryForSnowflake,
        commentQuery: () => [],
        autoIncrementKeyword: "AUTOINCREMENT",
        reservedWords: [...commonReservedWords, ...snowflakeReservedWords],
        escapeString: (value: string) => `"${value}"`, // Snowflake uses double quotes as escape character
        escapeCollate: escapeCollateWithSingleQuote
    })
};