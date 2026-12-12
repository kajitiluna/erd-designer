import ColorValue from "~/models/ColorValue";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import DbSchemaConfig from "~/models/DbSchemaConfig";
import ErdDocument from "~/models/ErdDocument";
import ErdSettingModel from "~/models/ErdSettingModel";
import ColumnEntry from "~/models/database/ColumnEntry";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import ColumnType from "~/models/database/ColumnType";
import { findDatabaseColumns } from "~/models/database/columns";
import { DatabaseType } from "~/models/database/DatabaseType";
import DbSchemaModel from "~/models/database/DbSchemaModel";
import RelationModel from "~/models/database/RelationModel";
import RelationPair from "~/models/database/RelationPair";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import TableIndexModel, { IndexColumnModel } from "~/models/database/TableIndexModel";
import TableModel from "~/models/database/TableModel";
import TableUniqueKeysModel, { UniqueKeysColumnModel } from "~/models/database/TableUniqueKeysModel";
import LineViewModel from "~/models/LineViewModel";
import RelationViewModel from "~/models/RelationViewModel";
import TableDdlTemplateModel from "~/models/TableDdlTemplateModel";
import TableViewModel from "~/models/TableViewModel";

/**
 * The design (a parent table and a child table) shared by the DDL template integration tests against real databases,
 * and the database DDL that matches it.
 * It covers primary keys, a unique key, indexes, a foreign key and table/column comments.
 * Names are schema-qualified for postgres.
 */
type TemplateDesignFixture = {

    /** The parent/child design. The given templates are stored in the design as its DDL templates. */
    buildDocument: (
        databaseType: DatabaseType, schemaName: string, templates: readonly TableDdlTemplateModel[]
    ) => ErdDocument;

    /** Database statements matching the structure and comments of buildDocument (with CREATE SCHEMA for postgres). */
    buildMatchingStatements: (databaseType: DatabaseType, schemaName: string) => readonly string[];

    /** A valid template made only of statements that are harmless to run on a real database. */
    buildHarmlessTemplate: () => TableDdlTemplateModel;
};

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

const buildDocument = (
    databaseType: DatabaseType, schemaName: string, templates: readonly TableDdlTemplateModel[]
): ErdDocument => {
    const schemaModel = (databaseType === "postgres") ? DbSchemaModel.create(schemaName, "") : null;
    const schemaConfig = (schemaModel != null)
        ? DbSchemaConfig.create({ defaultSchemaId: schemaModel.schemaId, schemas: [schemaModel] })
        : DbSchemaConfig.create();
    const schemaId = (schemaModel != null) ? schemaModel.schemaId : "";

    const integerType = findColumnType(databaseType, (databaseType === "postgres") ? "integer" : "int");
    const textType = findColumnType(databaseType, "text");

    const parentId = buildColumn("parent-id", "id", integerType, { primaryKey: true, notNull: true });
    const parentCode = buildColumn("parent-code", "code", integerType, { notNull: true });
    const parentAltCode = buildColumn("parent-alt-code", "alt_code", integerType, { notNull: true });
    const parentNote = buildColumn("parent-note", "note", textType, { logicalName: "Parent note" });
    const parentColumns = [parentId, parentCode, parentAltCode, parentNote];

    const childId = buildColumn("child-id", "id", integerType, { primaryKey: true, notNull: true });
    const childParentId = buildColumn("child-parent-id", "parent_id", integerType, { notNull: true });
    const childColumns = [childId, childParentId];

    const parentTable = new TableModel({
        tableModelId: "table-tpl-parent", physicalName: "tpl_parent", logicalName: "Parent table", schemaId,
        columnEntries: toColumnEntries(parentColumns),
        uniqueKeysModels: [
            new TableUniqueKeysModel({
                tableUniqueKeysModelId: "uk-tpl-parent-alt", physicalName: "uk_tpl_parent_alt",
                uniqueKeysColumnModels: [
                    new UniqueKeysColumnModel({ columnModelId: parentAltCode.columnModel.columnModelId, sortOrderType: "" })
                ]
            })
        ],
        tableIndexModels: [
            new TableIndexModel({
                tableIndexModelId: "idx-tpl-parent-code", physicalName: "idx_tpl_parent_code",
                indexColumnModels: [new IndexColumnModel({ columnModelId: parentCode.columnModel.columnModelId })]
            })
        ]
    });
    const childTable = new TableModel({
        tableModelId: "table-tpl-child", physicalName: "tpl_child", schemaId,
        columnEntries: toColumnEntries(childColumns),
        tableIndexModels: [
            new TableIndexModel({
                tableIndexModelId: "idx-tpl-child-parent", physicalName: "idx_tpl_child_parent",
                indexColumnModels: [new IndexColumnModel({ columnModelId: childParentId.columnModel.columnModelId })]
            })
        ]
    });

    const relationModel = new RelationModel({
        relationModelId: "rel-tpl-child-parent", parentTableModelId: parentTable.tableModelId,
        childTableModelId: childTable.tableModelId,
        relationPairs: [new RelationPair({
            parentColumnModelId: parentId.columnModel.columnModelId,
            childColumnModelId: childParentId.columnModel.columnModelId
        })]
    });
    const relationViewModel = new RelationViewModel({ relationModel, lineViewModel: new LineViewModel({}) });

    const tableViewModels = [parentTable, childTable].map((tableModel, index) => {
        return new TableViewModel({ tableModel, corner: { top: 0, left: index * 300 }, headerColor: TEST_COLORS });
    });
    const allColumns = [...parentColumns, ...childColumns];

    return ErdDocument.create({
        documentName: "template-fixture",
        erdSettingModel: ErdSettingModel.create("template-fixture").update({ tableDdlTemplates: [...templates] }),
        databaseSettingModel: DatabaseSettingModel.create(databaseType),
        schemaConfig,
        tableViewModels,
        columnModels: allColumns.map(column => column.columnModel),
        columnShareModels: allColumns.map(column => column.columnShareModel),
        relationViewModels: [relationViewModel]
    });
};

const findColumnType = (databaseType: DatabaseType, name: string): ColumnType => {
    const columnType = findDatabaseColumns(databaseType).find(candidate => (candidate.name === name));
    if (columnType == null) {
        throw new Error(`column type not found: ${databaseType}/${name}`);
    }
    return columnType;
};

type ColumnBuildOptions = { notNull?: boolean, primaryKey?: boolean, logicalName?: string };

type ColumnBuild = { columnModel: SimpleColumnModel, columnShareModel: ColumnShareModel };

// logicalName の既定値を physicalName 自身にすると、物理名と一致する論理名はコメントなしとして扱われる。
const buildColumn = (
    idPrefix: string, physicalName: string, columnType: ColumnType, options: ColumnBuildOptions = {}
): ColumnBuild => {
    const columnShareModel = new ColumnShareModel({
        columnShareModelId: `share-${idPrefix}`, physicalName, logicalName: options.logicalName ?? physicalName,
        columnType
    });
    const columnModel = new SimpleColumnModel({
        columnModelId: `col-${idPrefix}`, columnShareModelId: `share-${idPrefix}`,
        notNull: options.notNull ?? false, primaryKey: options.primaryKey ?? false
    });

    return { columnModel, columnShareModel };
};

const toColumnEntries = (columns: readonly ColumnBuild[]): ColumnEntry[] => {
    return columns.map(column => {
        return { modelType: "single", columnModelId: column.columnModel.columnModelId } as ColumnEntry;
    });
};

const buildMatchingStatements = (databaseType: DatabaseType, schemaName: string): readonly string[] => {
    if (databaseType === "postgres") {
        return buildPostgresStatements(schemaName);
    }
    return buildMySqlFamilyStatements();
};

const buildPostgresStatements = (schemaName: string): readonly string[] => {
    return [
        `CREATE SCHEMA ${schemaName}`,
        `CREATE TABLE ${schemaName}.tpl_parent (
            id INTEGER NOT NULL,
            code INTEGER NOT NULL,
            alt_code INTEGER NOT NULL,
            note TEXT,
            PRIMARY KEY (id),
            CONSTRAINT uk_tpl_parent_alt UNIQUE (alt_code)
        )`,
        `CREATE INDEX idx_tpl_parent_code ON ${schemaName}.tpl_parent (code)`,
        `COMMENT ON TABLE ${schemaName}.tpl_parent IS 'Parent table'`,
        `COMMENT ON COLUMN ${schemaName}.tpl_parent.note IS 'Parent note'`,
        `CREATE TABLE ${schemaName}.tpl_child (
            id INTEGER NOT NULL,
            parent_id INTEGER NOT NULL,
            PRIMARY KEY (id),
            CONSTRAINT fk_tpl_child_parent FOREIGN KEY (parent_id) REFERENCES ${schemaName}.tpl_parent (id)
                ON UPDATE RESTRICT ON DELETE RESTRICT
        )`,
        `CREATE INDEX idx_tpl_child_parent ON ${schemaName}.tpl_child (parent_id)`
    ];
};

// MySQL/MariaDB はテーブルコメントと列コメントを CREATE TABLE に埋め込む。
const buildMySqlFamilyStatements = (): readonly string[] => {
    return [
        `CREATE TABLE tpl_parent (
            id INT NOT NULL,
            code INT NOT NULL,
            alt_code INT NOT NULL,
            note TEXT NULL COMMENT 'Parent note',
            PRIMARY KEY (id),
            UNIQUE KEY uk_tpl_parent_alt (alt_code),
            INDEX idx_tpl_parent_code (code)
        ) ENGINE=InnoDB COMMENT='Parent table'`,
        `CREATE TABLE tpl_child (
            id INT NOT NULL,
            parent_id INT NOT NULL,
            PRIMARY KEY (id),
            INDEX idx_tpl_child_parent (parent_id),
            CONSTRAINT fk_tpl_child_parent FOREIGN KEY (parent_id) REFERENCES tpl_parent (id)
                ON DELETE RESTRICT ON UPDATE RESTRICT
        ) ENGINE=InnoDB`
    ];
};

const buildHarmlessTemplate = (): TableDdlTemplateModel => {
    return TableDdlTemplateModel.create({
        name: "harmless", prologue: "SELECT 'prologue';", tableQuery: "SELECT '${simpleTable}';"
    });
};

const TemplateDesignFixture: TemplateDesignFixture = {
    buildDocument, buildMatchingStatements, buildHarmlessTemplate
} as const;

export default TemplateDesignFixture;
