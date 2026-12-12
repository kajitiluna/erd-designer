import { describe, expect, test } from 'vitest';

import { DestructivePolicy, MigrationDdlBuilder } from '~/models/schema/schema-migration-ddl';
import {
    ColumnSnapshot, ExpandedTemplateSnapshot, ForeignKeySnapshot, SchemaCompareScope, SchemaSnapshot, TableSnapshot,
    UniqueKeySnapshot
} from '~/models/schema/schema-snapshot';
import { DatabaseType } from '~/models/database/DatabaseType';
import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import LineViewModel from '~/models/LineViewModel';
import RelationViewModel from '~/models/RelationViewModel';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';
import TableViewModel from '~/models/TableViewModel';
import ColumnEntry from '~/models/database/ColumnEntry';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import DbSchemaModel from '~/models/database/DbSchemaModel';
import RelationModel from '~/models/database/RelationModel';
import RelationPair from '~/models/database/RelationPair';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableIndexModel, { IndexColumnModel } from '~/models/database/TableIndexModel';
import TableModel from '~/models/database/TableModel';
import { findDatabaseColumns } from '~/models/database/columns';
import DesignSnapshot from '~/models/schema/design-snapshot';

const baseColumn = (overrides: Partial<ColumnSnapshot> = {}): ColumnSnapshot => {
    return {
        columnName: 'id', logicalName: '', typeExpression: 'INT', unsigned: false,
        notNull: true, defaultValue: '', autoIncrement: false, comment: '',
        ...overrides
    };
};

const baseTable = (overrides: Partial<TableSnapshot> = {}): TableSnapshot => {
    return {
        schemaName: '', tableName: 'user', logicalName: '', comment: '',
        columns: [baseColumn()], primaryKeyColumnNames: ['id'],
        uniqueKeys: [], indexes: [], foreignKeys: [],
        ...overrides
    };
};

const snapshotOf = (databaseType: DatabaseType, tables: TableSnapshot[]): SchemaSnapshot => {
    return { databaseType, schemaNames: [], tables, warnings: [] };
};

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

const COMPARE_SCOPE: SchemaCompareScope = {
    withIndex: true, withForeignKey: true, withComment: true, withSchema: true,
    withLogicalName: false, withTableTemplate: true, commentStyle: 'logical_name'
};

const APP_SCHEMA = DbSchemaModel.create('app', '');

type DocumentOptions = { withSchema?: boolean, templates?: TableDdlTemplateModel[] };

// users <- orders (FK orders.users_id -> users.id, index on orders.users_id) と無関係な audit。
// tableNames で含めるテーブルを絞り、「比較元に一部のテーブルしか無い」状況を作る。
// MySQL はスキーマ非対応のため、スキーマは PostgreSQL かつ withSchema のときだけ付ける。
const buildDocument = (
    databaseType: DatabaseType, tableNames: string[], options: DocumentOptions = {}
): ErdDocument => {
    const { withSchema = true, templates = [] } = options;
    const integerType = findDatabaseColumns(databaseType)
        .find(candidate => (candidate.name === ((databaseType === 'postgres') ? 'integer' : 'int')));
    if (integerType == null) {
        throw new Error('integer column type not found');
    }
    const useSchema = (databaseType === 'postgres') && withSchema;
    const schemaId = useSchema ? APP_SCHEMA.schemaId : '';

    const idShare = new ColumnShareModel({
        columnShareModelId: 'share-id', physicalName: 'id', logicalName: 'Identifier', columnType: integerType
    });
    const usersIdShare = new ColumnShareModel({
        columnShareModelId: 'share-users-id', physicalName: 'users_id', logicalName: 'users_id', columnType: integerType
    });
    const toIdColumn = (tableName: string) => {
        return new SimpleColumnModel({
            columnModelId: `col-${tableName}-id`, columnShareModelId: idShare.columnShareModelId, physicalName: 'id',
            primaryKey: true, notNull: true
        });
    };
    const usersId = toIdColumn('users');
    const ordersId = toIdColumn('orders');
    const auditId = toIdColumn('audit');
    const ordersUsersId = new SimpleColumnModel({
        columnModelId: 'col-orders-users-id', columnShareModelId: usersIdShare.columnShareModelId, physicalName: 'users_id'
    });

    const toEntries = (columns: SimpleColumnModel[]): ColumnEntry[] => {
        return columns.map(column => { return { modelType: 'single', columnModelId: column.columnModelId }; }) as ColumnEntry[];
    };
    const usersTable = new TableModel({
        tableModelId: 'table-users', physicalName: 'users', logicalName: 'User table', schemaId,
        columnEntries: toEntries([usersId])
    });
    const ordersIndex = new TableIndexModel({
        tableIndexModelId: 'index-orders', physicalName: 'idx_orders_users',
        indexColumnModels: [new IndexColumnModel({ columnModelId: ordersUsersId.columnModelId })]
    });
    const ordersTable = new TableModel({
        tableModelId: 'table-orders', physicalName: 'orders', schemaId,
        columnEntries: toEntries([ordersId, ordersUsersId]), tableIndexModels: [ordersIndex]
    });
    const auditTable = new TableModel({
        tableModelId: 'table-audit', physicalName: 'audit', schemaId, columnEntries: toEntries([auditId])
    });

    const tableViewModels = [usersTable, ordersTable, auditTable]
        .filter(tableModel => tableNames.includes(tableModel.physicalName))
        .map((tableModel, index) => {
            return new TableViewModel({ tableModel, corner: { top: index * 100, left: 0 }, headerColor: TEST_COLORS });
        });
    const relationModel = new RelationModel({
        relationModelId: 'relation-users-orders',
        parentTableModelId: usersTable.tableModelId, childTableModelId: ordersTable.tableModelId,
        relationPairs: [new RelationPair({
            parentColumnModelId: usersId.columnModelId, childColumnModelId: ordersUsersId.columnModelId
        })],
        onUpdateAction: 'CASCADE', onDeleteAction: 'SET NULL'
    });
    const hasRelation = tableNames.includes('users') && tableNames.includes('orders');

    return ErdDocument.create({
        documentName: 'migration-ddl-test',
        erdSettingModel: ErdSettingModel.create('migration-ddl-test').update({ tableDdlTemplates: templates }),
        databaseSettingModel: DatabaseSettingModel.create(databaseType),
        schemaConfig: useSchema ? DbSchemaConfig.create({ schemas: [APP_SCHEMA] }) : DbSchemaConfig.create(),
        tableViewModels,
        relationViewModels: hasRelation
            ? [new RelationViewModel({ relationModel, lineViewModel: new LineViewModel({}) })] : [],
        columnModels: [usersId, ordersId, ordersUsersId, auditId],
        columnShareModels: [idShare, usersIdShare]
    });
};

// スナップショットだけで比較する既存テスト用。不足テーブルが無いため、設計は使われない。
const unusedDocument = (databaseType: DatabaseType): ErdDocument => {
    // 方言未対応の検証でも整数型を引けるよう、テスト用ドキュメントの方言は MySQL / PostgreSQL に限る。
    return buildDocument((databaseType === 'postgres') ? 'postgres' : 'mysql', []);
};

const build = (
    databaseType: DatabaseType, expectedTables: TableSnapshot[], actualTables: TableSnapshot[],
    destructivePolicy: DestructivePolicy = 'commentOut', withComment: boolean = true
) => {
    return MigrationDdlBuilder.build({
        expected: snapshotOf(databaseType, expectedTables), erdDocument: unusedDocument(databaseType),
        actual: snapshotOf(databaseType, actualTables),
        databaseType, destructivePolicy, withComment, withIndex: true, withForeignKey: true
    });
};

describe('buildMigrationDdl (MySQL — add column)', () => {
    test('an added column with a DEFAULT is placed AFTER its preceding column', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'name', typeExpression: 'VARCHAR(255)', defaultValue: 'X' })]
        });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0]).toMatchObject({ kind: 'addColumn' });
        expect(result.statements[0].sql).toBe(
            "ALTER TABLE `user` ADD COLUMN `name` VARCHAR(255) NOT NULL DEFAULT 'X' AFTER `id`;"
        );
    });

    test('a column added at the very front uses FIRST', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ columnName: 'tag', notNull: false, defaultValue: 'X' }), baseColumn({ columnName: 'id' })]
        });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('FIRST;');
    });

    test('a NOT NULL column with no DEFAULT and no auto-increment is unsupported, not silently added', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'required_flag', notNull: true, defaultValue: '' })]
        });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
        expect(result.unsupportedCount).toBe(1);
    });

    test('an auto-increment column includes AUTO_INCREMENT, and a commented column includes COMMENT', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ columnName: 'id', autoIncrement: true, comment: 'primary key' })]
        });
        const actualTable = baseTable({ columns: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('AUTO_INCREMENT');
        expect(result.statements[0].sql).toContain("COMMENT 'primary key'");
    });

    test('unsigned is rendered as a type suffix', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ typeExpression: 'INT', unsigned: true, notNull: false })] });
        const actualTable = baseTable({ columns: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('INT UNSIGNED');
    });
});

describe('buildMigrationDdl (MySQL — modify column)', () => {
    test('any attribute change re-specifies the column in full via MODIFY COLUMN', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ typeExpression: 'INT', notNull: true })] });
        const actualTable = baseTable({ columns: [baseColumn({ typeExpression: 'SMALLINT', notNull: false })] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0]).toMatchObject({ kind: 'modifyColumn' });
        expect(result.statements[0].sql).toBe('ALTER TABLE `user` MODIFY COLUMN `id` INT NOT NULL;');
    });

    test('identical columns produce no statement at all', () => {
        const table = baseTable();

        const result = build('mysql', [table], [table]);

        expect(result.statements).toEqual([]);
    });
});

describe('buildMigrationDdl (PostgreSQL — modify column)', () => {
    test('a type change emits ALTER COLUMN TYPE with an explicit USING cast', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ typeExpression: 'BIGINT' })] });
        const actualTable = baseTable({ columns: [baseColumn({ typeExpression: 'INTEGER' })] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements).toEqual([{
            kind: 'modifyColumn', schemaName: '', tableName: 'user',
            sql: 'ALTER TABLE "user" ALTER COLUMN "id" TYPE BIGINT USING "id"::BIGINT;'
        }]);
    });

    test('a nullability change alone emits SET NOT NULL, without touching type or default', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ notNull: true })] });
        const actualTable = baseTable({ columns: [baseColumn({ notNull: false })] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements).toEqual([{
            kind: 'modifyColumn', schemaName: '', tableName: 'user', sql: 'ALTER TABLE "user" ALTER COLUMN "id" SET NOT NULL;'
        }]);
    });

    test('a comment change emits a separate COMMENT ON COLUMN statement', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ comment: 'the id' })] });
        const actualTable = baseTable({ columns: [baseColumn({ comment: '' })] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements).toEqual([{
            kind: 'comment', schemaName: '', tableName: 'user', sql: "COMMENT ON COLUMN \"user\".\"id\" IS 'the id';"
        }]);
    });

    test('an auto-increment change on an existing column is unsupported, not silently generated', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ autoIncrement: true })] });
        const actualTable = baseTable({ columns: [baseColumn({ autoIncrement: false })] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
    });

    test('a new column appends a note that PostgreSQL cannot control insertion position', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'name', notNull: false })] });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('PostgreSQL appends new columns at the end');
    });
});

describe('buildMigrationDdl (drop column)', () => {
    test('a column only in actual is dropped, and commented out by default', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'legacy' })] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('dropColumn');
        expect(result.statements[0].sql).toContain('-- ALTER TABLE `user` DROP COLUMN `legacy`;');
        expect(result.destructiveCount).toBe(1);
    });

    test('--allow-destructive (policy "emit") produces executable SQL without comments', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'legacy' })] });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        expect(result.statements[0].sql).toBe('ALTER TABLE `user` DROP COLUMN `legacy`;');
    });
});

describe('buildMigrationDdl (unique keys, indexes, foreign keys — matched by column set)', () => {
    const uniqueKey = (columnNames: string[], constraintName: string = ''): UniqueKeySnapshot => {
        return { constraintName, columnNames };
    };
    const foreignKey = (columnNames: string[], constraintName: string = ''): ForeignKeySnapshot => {
        return {
            constraintName, columnNames, parentSchemaName: '', parentTableName: 'shop',
            parentColumnNames: ['id'], onUpdate: 'RESTRICT', onDelete: 'RESTRICT'
        };
    };

    test('a missing unique key is created; MySQL uses ADD UNIQUE', () => {
        const expectedTable = baseTable({ uniqueKeys: [uniqueKey(['id'])] });
        const actualTable = baseTable({ uniqueKeys: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toEqual([{ kind: 'createUnique', schemaName: '', tableName: 'user', sql: 'ALTER TABLE `user` ADD UNIQUE (`id`);' }]);
    });

    test('a unique key present only in actual is dropped by name; MySQL uses DROP INDEX', () => {
        const expectedTable = baseTable({ uniqueKeys: [] });
        const actualTable = baseTable({ uniqueKeys: [uniqueKey(['email'], 'uq_email')] });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        expect(result.statements).toEqual([{
            kind: 'dropUnique', schemaName: '', tableName: 'user', sql: 'ALTER TABLE `user` DROP INDEX `uq_email`;'
        }]);
    });

    test('dropping an unnamed unique key is unsupported, since there is no name to DROP', () => {
        const expectedTable = baseTable({ uniqueKeys: [] });
        const actualTable = baseTable({ uniqueKeys: [uniqueKey(['email'])] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].kind).toBe('unsupported');
    });

    test('a unique key matched by column set produces no statement, even if constraint names differ', () => {
        const expectedTable = baseTable({ uniqueKeys: [uniqueKey(['email'], 'uq_a')] });
        const actualTable = baseTable({ uniqueKeys: [uniqueKey(['email'], 'uq_b')] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toEqual([]);
    });

    test('an index is created with USING placed after the index name for MySQL', () => {
        const expectedTable = baseTable({ indexes: [{ indexName: 'idx_name', columnNames: ['id'], indexOption: '', indexType: 'BTREE' }] });
        const actualTable = baseTable({ indexes: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toBe('CREATE INDEX `idx_name` USING BTREE ON `user` (`id`);');
    });

    test('an index is created with USING placed after the table name for PostgreSQL', () => {
        const expectedTable = baseTable({ indexes: [{ indexName: 'idx_name', columnNames: ['id'], indexOption: '', indexType: 'BTREE' }] });
        const actualTable = baseTable({ indexes: [] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toBe('CREATE INDEX "idx_name" ON "user" USING BTREE ("id");');
    });

    test('a missing foreign key is added without a constraint name, matching create-ddl.ts', () => {
        const expectedTable = baseTable({ tableName: 'item', foreignKeys: [foreignKey(['shop_id'])] });
        const actualTable = baseTable({ tableName: 'item', foreignKeys: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toBe(
            'ALTER TABLE `item`\n    ADD FOREIGN KEY (`shop_id`)\n    REFERENCES `shop` (`id`)\n    ON UPDATE RESTRICT\n    ON DELETE RESTRICT;'
        );
    });

    test('a foreign key matched by column/reference produces no statement, even with differing constraint names', () => {
        const expectedTable = baseTable({ tableName: 'item', foreignKeys: [foreignKey(['shop_id'], '')] });
        const actualTable = baseTable({ tableName: 'item', foreignKeys: [foreignKey(['shop_id'], 'item_ibfk_1')] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements).toEqual([]);
    });

    test('dropping an unnamed foreign key is unsupported', () => {
        const expectedTable = baseTable({ tableName: 'item', foreignKeys: [] });
        const actualTable = baseTable({ tableName: 'item', foreignKeys: [foreignKey(['shop_id'], '')] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].kind).toBe('unsupported');
    });
});

describe('buildMigrationDdl (foreign key / index matching considers attributes beyond columns)', () => {
    const foreignKey = (overrides: Partial<ForeignKeySnapshot> = {}): ForeignKeySnapshot => {
        return {
            constraintName: '', columnNames: ['shop_id'], parentSchemaName: '', parentTableName: 'shop',
            parentColumnNames: ['id'], onUpdate: 'RESTRICT', onDelete: 'RESTRICT', ...overrides
        };
    };

    test('a change to onDelete alone (same columns) produces DROP+ADD FOREIGN KEY, not a silent no-op', () => {
        const expectedTable = baseTable({ tableName: 'item', foreignKeys: [foreignKey({ onDelete: 'CASCADE' })] });
        const actualTable = baseTable({
            tableName: 'item', foreignKeys: [foreignKey({ constraintName: 'item_ibfk_1', onDelete: 'RESTRICT' })]
        });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        const kinds = result.statements.map(statement => statement.kind);
        expect(kinds).toContain('addForeignKey');
        expect(kinds).toContain('dropForeignKey');
    });

    test('a change to index type alone (same columns) produces DROP+CREATE INDEX, not a silent no-op', () => {
        const expectedTable = baseTable({
            indexes: [{ indexName: 'idx_name', columnNames: ['id'], indexOption: '', indexType: 'HASH' }]
        });
        const actualTable = baseTable({
            indexes: [{ indexName: 'idx_name', columnNames: ['id'], indexOption: '', indexType: 'BTREE' }]
        });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        const kinds = result.statements.map(statement => statement.kind);
        expect(kinds).toContain('createIndex');
        expect(kinds).toContain('dropIndex');
    });
});

describe('buildMigrationDdl (multi-schema and case-fold table matching)', () => {
    test('app.users and reporting.users are treated as distinct tables, never paired across schemas', () => {
        const appUsers = baseTable({ schemaName: 'app', tableName: 'users' });
        const reportingUsers = baseTable({
            schemaName: 'reporting', tableName: 'users',
            columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'extra' })]
        });

        const result = build('postgres', [appUsers], [reportingUsers], 'emit');

        const kinds = result.statements.map(statement => statement.kind);
        expect(kinds).toContain('unsupported');
        expect(kinds).toContain('dropTable');
        expect(result.statements.some(statement => statement.sql.includes('ALTER TABLE'))).toBe(false);
    });

    test('a table name differing only in case is kept as one table and never produces DROP TABLE', () => {
        const expectedTable = baseTable({ tableName: 'User' });
        const actualTable = baseTable({ tableName: 'user' });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
    });
});

describe('buildMigrationDdl (column name case sensitivity is DBMS-dependent)', () => {
    test('MySQL treats a column name differing only in case as the same column (unsupported notice only)', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ columnName: 'UserName' })] });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'username' })] });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
    });

    test('MariaDB treats a column name differing only in case as the same column (unsupported notice only)', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ columnName: 'UserName' })] });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'username' })] });

        const result = build('mariadb', [expectedTable], [actualTable], 'emit');

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
    });

    test('PostgreSQL treats a column name differing only in case as distinct columns (ADD + DROP)', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ columnName: 'UserName', notNull: false })] });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'username', notNull: false })] });

        const result = build('postgres', [expectedTable], [actualTable], 'emit');

        const kinds = result.statements.map(statement => statement.kind);
        expect(kinds).toContain('addColumn');
        expect(kinds).toContain('dropColumn');
        expect(kinds).not.toContain('unsupported');
    });
});

describe('buildMigrationDdl (matchByColumns treats same-shaped elements as a multiset, not a set)', () => {
    const sameShapeIndex = (indexName: string) => {
        return { indexName, columnNames: ['a'], indexOption: '' as const, indexType: 'BTREE' as const };
    };

    test('two expected indexes with identical shape leave only the unmatched one as missing', () => {
        const expectedTable = baseTable({ indexes: [sameShapeIndex('idx_1'), sameShapeIndex('idx_2')] });
        const actualTable = baseTable({ indexes: [sameShapeIndex('idx_1')] });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        const createIndexStatements = result.statements.filter(statement => (statement.kind === 'createIndex'));
        expect(createIndexStatements).toHaveLength(1);
    });

    test('one extra actual index of the same shape is dropped, not silently ignored', () => {
        const expectedTable = baseTable({ indexes: [sameShapeIndex('idx_1')] });
        const actualTable = baseTable({ indexes: [sameShapeIndex('idx_1'), sameShapeIndex('idx_2')] });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        const dropIndexStatements = result.statements.filter(statement => (statement.kind === 'dropIndex'));
        expect(dropIndexStatements).toHaveLength(1);
    });

    test('equal counts on both sides produce no statement at all', () => {
        const expectedTable = baseTable({ indexes: [sameShapeIndex('idx_1'), sameShapeIndex('idx_2')] });
        const actualTable = baseTable({ indexes: [sameShapeIndex('idx_1'), sameShapeIndex('idx_2')] });

        const result = build('mysql', [expectedTable], [actualTable], 'emit');

        expect(result.statements).toEqual([]);
    });
});

describe('buildMigrationDdl (default value literal escaping is DBMS-dependent)', () => {
    test('MySQL escapes a backslash in a DEFAULT string literal', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ typeExpression: 'VARCHAR(255)', notNull: false, defaultValue: 'C:\\path' })]
        });
        const actualTable = baseTable({ columns: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain("DEFAULT 'C:\\\\path'");
    });

    test('PostgreSQL does not escape a backslash in a DEFAULT string literal', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ typeExpression: 'VARCHAR(255)', notNull: false, defaultValue: 'C:\\path' })]
        });
        const actualTable = baseTable({ columns: [] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain("DEFAULT 'C:\\path'");
    });

    test('"CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP" is treated as a keyword, not quoted as a string', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({
                typeExpression: 'TIMESTAMP', notNull: false, defaultValue: 'CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'
            })]
        });
        const actualTable = baseTable({ columns: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP');
        expect(result.statements[0].sql).not.toContain("'CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'");
    });
});

describe('buildMigrationDdl (whole tables)', () => {
    test('a table in expected but not in the design is reported as unsupported, not silently skipped', () => {
        const result = build('mysql', [baseTable({ tableName: 'new_table' })], []);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
        expect(result.statements[0].sql).toContain('not found in the design');
    });

    test('a table only in actual is dropped', () => {
        const result = build('mysql', [], [baseTable({ tableName: 'old_table' })], 'emit');

        expect(result.statements).toEqual([{ kind: 'dropTable', schemaName: '', tableName: 'old_table', sql: 'DROP TABLE `old_table`;' }]);
    });
});

describe('buildMigrationDdl (schema-qualified tables — PostgreSQL)', () => {
    test('ADD COLUMN / MODIFY / DROP TABLE / DROP INDEX / ADD FOREIGN KEY are all schema-qualified', () => {
        const expectedTable = baseTable({
            schemaName: 'app', tableName: 'users',
            columns: [
                baseColumn({ columnName: 'id' }),
                baseColumn({ columnName: 'name', typeExpression: 'VARCHAR(255)', notNull: false })
            ]
        });
        const actualTable = baseTable({ schemaName: 'app', tableName: 'users', columns: [baseColumn({ columnName: 'id' })] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('ALTER TABLE "app"."users" ADD COLUMN "name"');
    });

    test('MODIFY, DROP TABLE and DROP INDEX are all schema-qualified', () => {
        const expectedTable = baseTable({
            schemaName: 'app', tableName: 'users', columns: [baseColumn({ typeExpression: 'BIGINT' })]
        });
        const actualTable = baseTable({
            schemaName: 'app', tableName: 'users', columns: [baseColumn({ typeExpression: 'INTEGER' })]
        });

        const modifyResult = build('postgres', [expectedTable], [actualTable]);
        expect(modifyResult.statements[0].sql).toContain('ALTER TABLE "app"."users" ALTER COLUMN');

        const dropTableResult = build('postgres', [], [baseTable({ schemaName: 'app', tableName: 'users' })], 'emit');
        expect(dropTableResult.statements[0].sql).toBe('DROP TABLE "app"."users";');

        const tableWithIndex = baseTable({ schemaName: 'app', tableName: 'users' });
        const tableWithoutIndex = baseTable({
            schemaName: 'app', tableName: 'users',
            indexes: [{ indexName: 'idx_name', columnNames: ['id'], indexOption: '', indexType: '' }]
        });
        const dropIndexResult = build('postgres', [tableWithIndex], [tableWithoutIndex], 'emit');
        expect(dropIndexResult.statements[0].sql).toBe('DROP INDEX "app"."idx_name";');
    });

    test('ADD FOREIGN KEY qualifies the parent table by its own schema, independent of the child table', () => {
        const foreignKey: ForeignKeySnapshot = {
            constraintName: '', columnNames: ['shop_id'], parentSchemaName: 'app', parentTableName: 'shop',
            parentColumnNames: ['id'], onUpdate: 'RESTRICT', onDelete: 'RESTRICT'
        };
        const expectedTable = baseTable({ schemaName: 'app', tableName: 'item', foreignKeys: [foreignKey] });
        const actualTable = baseTable({ schemaName: 'app', tableName: 'item', foreignKeys: [] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toContain('ALTER TABLE "app"."item"');
        expect(result.statements[0].sql).toContain('REFERENCES "app"."shop" ("id")');
    });

    test('CREATE INDEX leaves the index name unqualified, qualifying only the table name', () => {
        const expectedTable = baseTable({
            schemaName: 'app', tableName: 'users',
            indexes: [{ indexName: 'idx_name', columnNames: ['id'], indexOption: '', indexType: '' }]
        });
        const actualTable = baseTable({ schemaName: 'app', tableName: 'users', indexes: [] });

        const result = build('postgres', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toBe('CREATE INDEX "idx_name" ON "app"."users" ("id");');
    });
});

describe('buildMigrationDdl (AFTER must reference a column that survives the migration)', () => {
    test('a column after an unsupported (not generated) new column falls back to the last surviving column', () => {
        const expectedTable = baseTable({
            columns: [
                baseColumn({ columnName: 'id' }),
                baseColumn({ columnName: 'a', notNull: true, defaultValue: '' }),
                baseColumn({ columnName: 'b', notNull: false })
            ]
        });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });

        const result = build('mysql', [expectedTable], [actualTable]);

        const bStatement = result.statements.find(statement => statement.sql.includes('`b`'));
        expect(bStatement?.sql).toContain('AFTER `id`');
        expect(result.unsupportedCount).toBe(1);
    });

    test('when the first new column is unsupported, the next new column uses FIRST', () => {
        const expectedTable = baseTable({
            columns: [
                baseColumn({ columnName: 'a', notNull: true, defaultValue: '' }),
                baseColumn({ columnName: 'b', notNull: false })
            ]
        });
        const actualTable = baseTable({ columns: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        const bStatement = result.statements.find(statement => statement.sql.includes('`b`'));
        expect(bStatement?.sql).toContain('FIRST;');
    });
});

describe('buildMigrationDdl (FULLTEXT/SPATIAL index options — MySQL)', () => {
    test('indexOption "FULLTEXT" produces CREATE FULLTEXT INDEX', () => {
        const expectedTable = baseTable({
            indexes: [{ indexName: 'idx_body', columnNames: ['body'], indexOption: 'FULLTEXT', indexType: '' }]
        });
        const actualTable = baseTable({ indexes: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toBe('CREATE FULLTEXT INDEX `idx_body` ON `user` (`body`);');
    });

    test('indexOption "SPATIAL" produces CREATE SPATIAL INDEX', () => {
        const expectedTable = baseTable({
            indexes: [{ indexName: 'idx_geo', columnNames: ['geo'], indexOption: 'SPATIAL', indexType: '' }]
        });
        const actualTable = baseTable({ indexes: [] });

        const result = build('mysql', [expectedTable], [actualTable]);

        expect(result.statements[0].sql).toBe('CREATE SPATIAL INDEX `idx_geo` ON `user` (`geo`);');
    });
});

describe('buildMigrationDdl (withComment — MySQL MODIFY COLUMN preserves existing comments)', () => {
    test('withComment: false re-specifies the actual (DB) comment instead of dropping it', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ typeExpression: 'BIGINT', comment: 'new comment' })] });
        const actualTable = baseTable({ columns: [baseColumn({ typeExpression: 'INT', comment: 'old comment' })] });

        const result = build('mysql', [expectedTable], [actualTable], 'commentOut', false);

        expect(result.statements[0].sql).toBe("ALTER TABLE `user` MODIFY COLUMN `id` BIGINT NOT NULL COMMENT 'old comment';");
    });

    test('withComment: true updates the comment to the expected (design) value', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ typeExpression: 'BIGINT', comment: 'new comment' })] });
        const actualTable = baseTable({ columns: [baseColumn({ typeExpression: 'INT', comment: 'old comment' })] });

        const result = build('mysql', [expectedTable], [actualTable], 'commentOut', true);

        expect(result.statements[0].sql).toBe("ALTER TABLE `user` MODIFY COLUMN `id` BIGINT NOT NULL COMMENT 'new comment';");
    });

    test('withComment: false does not treat a comment-only difference as a change', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ comment: 'new comment' })] });
        const actualTable = baseTable({ columns: [baseColumn({ comment: 'old comment' })] });

        const result = build('mysql', [expectedTable], [actualTable], 'commentOut', false);

        expect(result.statements).toEqual([]);
    });

    test('withComment: false on a new column omits the COMMENT clause entirely', () => {
        const expectedTable = baseTable({
            columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'name', notNull: false, comment: 'the name' })]
        });
        const actualTable = baseTable({ columns: [baseColumn({ columnName: 'id' })] });

        const result = build('mysql', [expectedTable], [actualTable], 'commentOut', false);

        expect(result.statements[0].sql).not.toContain('COMMENT');
    });

    test('PostgreSQL does not emit COMMENT ON when withComment is false', () => {
        const expectedTable = baseTable({ columns: [baseColumn({ comment: 'the id' })] });
        const actualTable = baseTable({ columns: [baseColumn({ comment: '' })] });

        const result = build('postgres', [expectedTable], [actualTable], 'commentOut', false);

        expect(result.statements).toEqual([]);
    });
});

describe('buildMigrationDdl (unsupported dialect)', () => {
    test('a database type with no dialect implemented returns exactly one unsupported statement', () => {
        const result = build('sqlite', [baseTable()], [baseTable({ columns: [] })]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].kind).toBe('unsupported');
        expect(result.unsupportedCount).toBe(1);
        expect(result.destructiveCount).toBe(0);
    });
});

describe('buildMigrationDdl (statement ordering and counts)', () => {
    test('additive statements precede destructive ones, and unsupported/destructive counts are accurate', () => {
        const expectedTable = baseTable({
            tableName: 'item',
            columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'new_col', notNull: false })]
        });
        const actualTable = baseTable({
            tableName: 'item',
            columns: [baseColumn({ columnName: 'id' }), baseColumn({ columnName: 'legacy_col' })]
        });

        const result = build('mysql', [expectedTable], [actualTable]);

        const kinds = result.statements.map(statement => statement.kind);
        expect(kinds).toEqual(['addColumn', 'dropColumn']);
        expect(result.destructiveCount).toBe(1);
        expect(result.unsupportedCount).toBe(0);
    });
});

describe('buildMigrationDdl (DDL templates)', () => {
    const template = (overrides: Partial<ExpandedTemplateSnapshot> = {}): ExpandedTemplateSnapshot => {
        return {
            status: 'expanded', templateId: 'tpl-1', name: 'audit', prologue: 'SET @a = 1;',
            tables: [{ schemaName: '', tableName: 'user', query: 'ANALYZE TABLE `user`;' }],
            ...overrides
        };
    };

    const buildWithTemplates = (
        expectedTemplates: ExpandedTemplateSnapshot[], actualTemplates: ExpandedTemplateSnapshot[],
        actualTables: TableSnapshot[] = [baseTable()]
    ) => {
        return MigrationDdlBuilder.build({
            // 表の差分を混ぜないため、設計側の表は現状と同じにする。
            expected: snapshotOf('mysql', actualTables), erdDocument: unusedDocument('mysql'),
            actual: snapshotOf('mysql', actualTables),
            databaseType: 'mysql', destructivePolicy: 'commentOut', withComment: true,
            withIndex: true, withForeignKey: true,
            templates: { sourceType: 'revision', expected: expectedTemplates, actual: actualTemplates }
        });
    };

    test('omitting the template arguments keeps the previous behaviour', () => {
        const result = build('mysql', [baseTable()], [baseTable()]);

        expect(result.statements).toEqual([]);
    });

    test('an added template emits its prologue once and then each table query as executable SQL', () => {
        const added = template({
            tables: [
                { schemaName: '', tableName: 'user', query: 'ANALYZE TABLE `user`;' },
                { schemaName: '', tableName: 'item', query: 'ANALYZE TABLE `item`' }
            ]
        });

        const result = buildWithTemplates([added], [], [baseTable(), baseTable({ tableName: 'item' })]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['tableTemplate', 'tableTemplate', 'tableTemplate']);
        expect(result.statements.map(statement => statement.sql)).toEqual([
            'SET @a = 1;', 'ANALYZE TABLE `user`;', 'ANALYZE TABLE `item`'
        ]);
        expect(result.unsupportedCount).toBe(0);
        expect(result.destructiveCount).toBe(0);
    });

    test('a query ending with a line comment is emitted as written', () => {
        const added = template({
            prologue: '',
            tables: [{ schemaName: '', tableName: 'user', query: 'ANALYZE TABLE `user`; -- refresh stats' }]
        });

        const result = buildWithTemplates([added], []);

        expect(result.statements.map(statement => statement.sql)).toEqual(['ANALYZE TABLE `user`; -- refresh stats']);
    });

    test('an added template whose prologue is empty emits only the table queries', () => {
        const result = buildWithTemplates([template({ prologue: '' })], []);

        expect(result.statements.map(statement => statement.sql)).toEqual(['ANALYZE TABLE `user`;']);
    });

    test('a table added to an existing template is emitted as executable SQL', () => {
        const actualTemplate = template();
        const expectedTemplate = template({
            tables: [...actualTemplate.tables, { schemaName: '', tableName: 'item', query: 'ANALYZE TABLE `item`;' }]
        });

        const result = buildWithTemplates([expectedTemplate], [actualTemplate]);

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0]).toMatchObject({ kind: 'tableTemplate', tableName: 'item', sql: 'ANALYZE TABLE `item`;' });
    });

    test('a template is emitted with its prologue even when its target table does not exist in actual', () => {
        const result = buildWithTemplates([template()], [], []);

        expect(result.statements.map(statement => statement.kind)).toEqual(['tableTemplate', 'tableTemplate']);
        expect(result.statements.map(statement => statement.sql)).toEqual(['SET @a = 1;', 'ANALYZE TABLE `user`;']);
        expect(result.unsupportedCount).toBe(0);
    });

    test('a table added to an existing template is emitted even when the table does not exist in actual', () => {
        const other = { schemaName: '', tableName: 'item', query: 'ANALYZE TABLE `item`;' };

        const result = buildWithTemplates(
            [template({ tables: [...template().tables, other] })], [template({ tables: [other] })], []
        );

        expect(result.statements.map(statement => statement.kind)).toEqual(['tableTemplate']);
        expect(result.statements[0].sql).toBe('ANALYZE TABLE `user`;');
    });

    test('a template that matched no table before is emitted with its prologue', () => {
        const result = buildWithTemplates([template()], [template({ tables: [], prologue: 'SET @a = 0;' })]);

        expect(result.statements.map(statement => statement.sql)).toEqual(['SET @a = 1;', 'ANALYZE TABLE `user`;']);
        expect(result.unsupportedCount).toBe(0);
    });

    test('an added template that matches no table emits nothing', () => {
        const result = buildWithTemplates([template({ tables: [] })], []);

        expect(result.statements).toEqual([]);
    });

    test('a changed query is unsupported and shows the before and after SQL as comments', () => {
        const expectedTemplate = template({
            tables: [{ schemaName: '', tableName: 'user', query: 'OPTIMIZE TABLE `user`;\nSELECT 1;' }]
        });

        const result = buildWithTemplates([expectedTemplate], [template()]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['unsupported']);
        const sql = result.statements[0].sql;
        expect(sql).toContain('"audit"');
        expect(sql).toContain('-- before:\n-- ANALYZE TABLE `user`;');
        expect(sql).toContain('-- after:\n-- OPTIMIZE TABLE `user`;\n-- SELECT 1;');
        sql.split('\n').forEach(line => { expect(line.startsWith('-- ')).toBe(true); });
    });

    test('a line break in the template name does not leave the unsupported comment', () => {
        const name = 'audit\nDROP TABLE x;';
        const expectedTemplate = template({
            name, tables: [{ schemaName: '', tableName: 'user', query: 'OPTIMIZE TABLE `user`;' }]
        });

        const result = buildWithTemplates([expectedTemplate], [template({ name })]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['unsupported']);
        result.statements[0].sql.split('\n').forEach(line => { expect(line.startsWith('-- ')).toBe(true); });
    });

    test('a line break in a table name does not leave the comments of a removed template', () => {
        const removed = template({
            tables: [{ schemaName: '', tableName: 'user\nDROP TABLE x;', query: 'ANALYZE TABLE `user`;' }]
        });

        const result = buildWithTemplates([], [removed]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['unsupported']);
        result.statements[0].sql.split('\n').forEach(line => { expect(line.startsWith('-- ')).toBe(true); });
    });

    test('a changed prologue is unsupported', () => {
        const result = buildWithTemplates([template({ prologue: 'SET @a = 2;' })], [template()]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['unsupported']);
        expect(result.statements[0].sql).toContain('-- before:\n-- SET @a = 1;');
        expect(result.statements[0].sql).toContain('-- after:\n-- SET @a = 2;');
    });

    test('a table dropped from an existing template is unsupported', () => {
        const result = buildWithTemplates([template({ tables: [] })], [template()]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['unsupported']);
        expect(result.statements[0].sql).toContain('-- ANALYZE TABLE `user`;');
    });

    test('a removed template is unsupported', () => {
        const result = buildWithTemplates([], [template()]);

        expect(result.statements.map(statement => statement.kind)).toEqual(['unsupported']);
        expect(result.statements[0].sql).toContain('was removed');
        expect(result.statements[0].sql).toContain('-- SET @a = 1;');
    });

    test('a removed template that matched no table emits nothing', () => {
        const result = buildWithTemplates([], [template({ tables: [] })]);

        expect(result.statements).toEqual([]);
    });

    test('template statements come after additive ones and before destructive ones, and counts stay accurate', () => {
        const expectedTable = baseTable({ columns: [baseColumn(), baseColumn({ columnName: 'new_col', notNull: false })] });
        const actualTable = baseTable({ columns: [baseColumn(), baseColumn({ columnName: 'legacy_col' })] });

        const result = MigrationDdlBuilder.build({
            expected: snapshotOf('mysql', [expectedTable]), erdDocument: unusedDocument('mysql'),
            actual: snapshotOf('mysql', [actualTable]),
            databaseType: 'mysql', destructivePolicy: 'commentOut', withComment: true,
            withIndex: true, withForeignKey: true,
            templates: {
                sourceType: 'revision',
                expected: [template({ prologue: '' }), template({ templateId: 'tpl-2', name: 'gone' })],
                actual: [template({ templateId: 'tpl-3', name: 'removed' })]
            }
        });

        expect(result.statements.map(statement => statement.kind)).toEqual([
            'addColumn', 'tableTemplate', 'tableTemplate', 'tableTemplate', 'unsupported', 'dropColumn'
        ]);
        expect(result.destructiveCount).toBe(1);
        expect(result.unsupportedCount).toBe(1);
    });
});

describe('buildMigrationDdl (tables missing from actual — generated from the design)', () => {
    const buildFromDocuments = (
        databaseType: DatabaseType, design: ErdDocument, actualDocument: ErdDocument,
        overrides: { withIndex?: boolean, withForeignKey?: boolean, withComment?: boolean } = {}
    ) => {
        const templates = DesignSnapshot.toTemplateSnapshots(design, COMPARE_SCOPE, 'residentSchema').templates;
        return MigrationDdlBuilder.build({
            expected: DesignSnapshot.toSchemaSnapshot(design, COMPARE_SCOPE), erdDocument: design,
            actual: DesignSnapshot.toSchemaSnapshot(actualDocument, COMPARE_SCOPE),
            databaseType, destructivePolicy: 'commentOut',
            withComment: true, withIndex: true, withForeignKey: true, ...overrides,
            templates: { sourceType: 'revision', expected: templates, actual: [] }
        });
    };

    const ALL_TABLES = ['users', 'orders', 'audit'];

    test('PostgreSQL: CREATE TABLE comes first, then index, foreign key and comments of the new tables', () => {
        const design = buildDocument('postgres', ALL_TABLES);
        const actualDocument = buildDocument('postgres', ['users']);

        const result = buildFromDocuments('postgres', design, actualDocument);

        expect(result.statements.map(statement => `${statement.kind}:${statement.tableName}`)).toEqual([
            'createTable:orders', 'createTable:audit',
            'createIndex:orders', 'addForeignKey:orders',
            'comment:orders', 'comment:audit'
        ]);
        expect(result.statements[0].sql).toBe(
            'CREATE TABLE app.orders (\n    id INTEGER NOT NULL,\n    users_id INTEGER,\n    PRIMARY KEY (id)\n);'
        );
        expect(result.statements[2].sql).toBe('CREATE INDEX idx_orders_users ON app.orders (users_id);');
        expect(result.statements[3].sql).toContain('ALTER TABLE app.orders\n    ADD FOREIGN KEY (users_id)');
        expect(result.unsupportedCount).toBe(0);
        expect(result.destructiveCount).toBe(0);
    });

    test('PostgreSQL: missing tables without an assigned schema are qualified with the default schema', () => {
        const design = buildDocument('postgres', ['users', 'orders'], { withSchema: false });
        const actualDocument = buildDocument('postgres', ['users'], { withSchema: false });

        const result = buildFromDocuments('postgres', design, actualDocument);

        const sqls = result.statements.map(statement => statement.sql);
        expect(sqls.some(sql => sql.startsWith('CREATE TABLE public.orders ('))).toBe(true);
        expect(sqls).toContain('CREATE INDEX idx_orders_users ON public.orders (users_id);');
    });

    test('a foreign key from an existing table to a new parent is added after the parent is created', () => {
        const design = buildDocument('postgres', ['users', 'orders']);
        const actualDocument = buildDocument('postgres', ['orders']);

        const result = buildFromDocuments('postgres', design, actualDocument);

        expect(result.statements.map(statement => `${statement.kind}:${statement.tableName}`)).toEqual([
            'createTable:users', 'addForeignKey:orders', 'comment:users', 'comment:users'
        ]);
    });

    test('PostgreSQL: CREATE SCHEMA precedes everything when the schema does not exist in actual', () => {
        const design = buildDocument('postgres', ALL_TABLES);
        const actualDocument = buildDocument('postgres', [], { withSchema: false });

        const result = buildFromDocuments('postgres', design, actualDocument);

        expect(result.statements[0]).toMatchObject({ kind: 'createTable', schemaName: 'app', tableName: '', sql: 'CREATE SCHEMA app;' });
        expect(result.statements.filter(statement => statement.sql.startsWith('CREATE SCHEMA'))).toHaveLength(1);
        expect(result.statements[1].sql).toContain('CREATE TABLE app.users');
    });

    test('PostgreSQL: no CREATE SCHEMA when actual already has the schema', () => {
        const design = buildDocument('postgres', ALL_TABLES);
        const actualDocument = buildDocument('postgres', ['users']);

        const result = buildFromDocuments('postgres', design, actualDocument);

        expect(result.statements.some(statement => statement.sql.startsWith('CREATE SCHEMA'))).toBe(false);
    });

    test('PostgreSQL: no CREATE SCHEMA for the default schema even when actual lists no schema', () => {
        const design = buildDocument('postgres', ['users'], { withSchema: false });

        const result = MigrationDdlBuilder.build({
            expected: DesignSnapshot.toSchemaSnapshot(design, COMPARE_SCOPE), erdDocument: design,
            actual: snapshotOf('postgres', []),
            databaseType: 'postgres', destructivePolicy: 'commentOut',
            withComment: true, withIndex: true, withForeignKey: true
        });

        expect(result.statements.length).toBeGreaterThan(0);
        expect(result.statements.some(statement => statement.sql.startsWith('CREATE SCHEMA'))).toBe(false);
    });

    const buildForDatabase = (actualTableNames: string[]) => {
        const template = TableDdlTemplateModel.create({
            name: 'audit', prologue: 'SET @a = 1;\nSET @b = 2;', tableQuery: 'ANALYZE TABLE ${table};'
        });
        const design = buildDocument('mysql', ALL_TABLES, { templates: [template] });
        const actualDocument = buildDocument('mysql', actualTableNames);

        return MigrationDdlBuilder.build({
            expected: DesignSnapshot.toSchemaSnapshot(design, COMPARE_SCOPE), erdDocument: design,
            actual: DesignSnapshot.toSchemaSnapshot(actualDocument, COMPARE_SCOPE),
            databaseType: 'mysql', destructivePolicy: 'commentOut',
            withComment: true, withIndex: true, withForeignKey: true,
            templates: { sourceType: 'database', expected: DesignSnapshot.toTemplateSnapshots(design, COMPARE_SCOPE, 'residentSchema').templates }
        });
    };

    test('database source: only the created tables get queries, after a commented-out prologue', () => {
        const result = buildForDatabase(['users']);

        const templateStatements = result.statements
            .filter(statement => (statement.kind === 'tableTemplate') || (statement.kind === 'unsupported'));
        expect(templateStatements.map(statement => `${statement.kind}:${statement.tableName}`)).toEqual([
            'unsupported:', 'tableTemplate:orders', 'tableTemplate:audit'
        ]);
        expect(templateStatements[0].sql.split('\n').every(line => line.startsWith('-- '))).toBe(true);
        expect(templateStatements[0].sql).toContain('-- SET @a = 1;\n-- SET @b = 2;');
        expect(result.unsupportedCount).toBe(1);
    });

    test('database source: nothing is emitted when the script creates no table', () => {
        const result = buildForDatabase(ALL_TABLES);

        expect(result.statements).toEqual([]);
    });

    test('--no-index / --no-foreign-key / --no-comment also apply to the statements of missing tables', () => {
        const design = buildDocument('postgres', ALL_TABLES);
        const actualDocument = buildDocument('postgres', ['users']);
        const kindsOf = (overrides: { withIndex?: boolean, withForeignKey?: boolean, withComment?: boolean }) => {
            return buildFromDocuments('postgres', design, actualDocument, overrides).statements.map(statement => statement.kind);
        };

        expect(kindsOf({ withIndex: false })).not.toContain('createIndex');
        expect(kindsOf({ withIndex: false })).toContain('addForeignKey');
        expect(kindsOf({ withForeignKey: false })).not.toContain('addForeignKey');
        expect(kindsOf({ withForeignKey: false })).toContain('createIndex');
        expect(kindsOf({ withComment: false })).not.toContain('comment');
        expect(kindsOf({ withComment: false })).toContain('createTable');
    });

    test('MySQL: comments stay inside CREATE TABLE and there is no CREATE SCHEMA', () => {
        const design = buildDocument('mysql', ALL_TABLES);
        const actualDocument = buildDocument('mysql', ['users']);

        const result = buildFromDocuments('mysql', design, actualDocument);

        expect(result.statements.map(statement => `${statement.kind}:${statement.tableName}`)).toEqual([
            'createTable:orders', 'createTable:audit', 'createIndex:orders', 'addForeignKey:orders'
        ]);
        expect(result.statements[0].sql).toContain("id INT NOT NULL COMMENT 'Identifier'");
        expect(result.statements[1].sql).toContain("id INT NOT NULL COMMENT 'Identifier'");
    });

    test('MySQL: --no-comment removes the embedded comments from CREATE TABLE', () => {
        const design = buildDocument('mysql', ['users']);
        const actualDocument = buildDocument('mysql', []);

        const result = buildFromDocuments('mysql', design, actualDocument, { withComment: false });

        expect(result.statements).toHaveLength(1);
        expect(result.statements[0].sql).toBe('CREATE TABLE users (\n    id INT NOT NULL,\n    PRIMARY KEY (id)\n);');
    });

    test('MySQL: a template is emitted after the new tables, prologue first', () => {
        const template = TableDdlTemplateModel.create({
            name: 'audit', prologue: 'SET @a = 1;', tableNamePattern: '^audit$', tableQuery: 'ANALYZE TABLE ${table};'
        });
        const design = buildDocument('mysql', ALL_TABLES, { templates: [template] });
        const actualDocument = buildDocument('mysql', ['users']);

        const result = buildFromDocuments('mysql', design, actualDocument);

        expect(result.statements.map(statement => `${statement.kind}:${statement.tableName}`)).toEqual([
            'createTable:orders', 'createTable:audit', 'createIndex:orders', 'addForeignKey:orders',
            'tableTemplate:', 'tableTemplate:audit'
        ]);
        expect(result.statements[4].sql).toBe('SET @a = 1;');
        expect(result.statements[5].sql).toBe('ANALYZE TABLE audit;');
        expect(result.unsupportedCount).toBe(0);
    });
});
