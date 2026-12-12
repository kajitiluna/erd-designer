import { describe, test, expect } from 'vitest';

import { createDdl, DdlTableCreator } from '~/models/schema/create-ddl';
import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import LineViewModel from '~/models/LineViewModel';
import RelationViewModel from '~/models/RelationViewModel';
import TableViewModel from '~/models/TableViewModel';
import ColumnEntry from '~/models/database/ColumnEntry';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import DbSchemaModel from '~/models/database/DbSchemaModel';
import RelationModel from '~/models/database/RelationModel';
import RelationPair from '~/models/database/RelationPair';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableIndexModel, { IndexColumnModel } from '~/models/database/TableIndexModel';
import TableModel from '~/models/database/TableModel';
import { DatabaseType } from '~/models/database/DatabaseType';
import { findDatabaseColumns } from '~/models/database/columns';

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreignKeyColor: new ColorValue({ red: 0, green: 0, blue: 0 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

const ALL_ON = { withIndex: true, withForeignKey: true, withComment: true };

const SCHEMA = DbSchemaModel.create('app', '');

// users <- orders (FK orders.users_id -> users.id, index on orders.users_id), plus an unrelated "audit" table.
// MySQL has no schema support, so the schema is attached only for PostgreSQL tables with an assigned schema.
const buildDocument = (
    databaseType: DatabaseType, schemaAssignment: 'assigned' | 'unassigned' = 'assigned'
): ErdDocument => {
    const integerType = findDatabaseColumns(databaseType)
        .find(candidate => (candidate.name === ((databaseType === 'postgres') ? 'integer' : 'int')));
    if (integerType == null) {
        throw new Error('integer column type not found');
    }
    const useSchema = (databaseType === 'postgres') && (schemaAssignment === 'assigned');
    const schemaId = useSchema ? SCHEMA.schemaId : '';

    const idShare = new ColumnShareModel({
        columnShareModelId: 'share-id', physicalName: 'id', logicalName: 'Identifier', columnType: integerType
    });
    const usersIdShare = new ColumnShareModel({
        columnShareModelId: 'share-users-id', physicalName: 'users_id', logicalName: 'users_id', columnType: integerType
    });

    const usersId = new SimpleColumnModel({
        columnModelId: 'col-users-id', columnShareModelId: idShare.columnShareModelId, physicalName: 'id',
        primaryKey: true, notNull: true
    });
    const ordersId = new SimpleColumnModel({
        columnModelId: 'col-orders-id', columnShareModelId: idShare.columnShareModelId, physicalName: 'id',
        primaryKey: true, notNull: true
    });
    const ordersUsersId = new SimpleColumnModel({
        columnModelId: 'col-orders-users-id', columnShareModelId: usersIdShare.columnShareModelId, physicalName: 'users_id'
    });
    const auditId = new SimpleColumnModel({
        columnModelId: 'col-audit-id', columnShareModelId: idShare.columnShareModelId, physicalName: 'id',
        primaryKey: true, notNull: true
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

    const tableViewModels = [usersTable, ordersTable, auditTable].map((tableModel, index) => {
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

    return ErdDocument.create({
        documentName: 'table-creator-test',
        erdSettingModel: ErdSettingModel.create('table-creator-test'),
        databaseSettingModel: DatabaseSettingModel.create(databaseType),
        schemaConfig: useSchema ? DbSchemaConfig.create({ schemas: [SCHEMA] }) : DbSchemaConfig.create(),
        tableViewModels,
        relationViewModels: [new RelationViewModel({ relationModel, lineViewModel: new LineViewModel({}) })],
        columnModels: [usersId, ordersId, ordersUsersId, auditId],
        columnShareModels: [idShare, usersIdShare]
    });
};

describe('DdlTableCreator.create (PostgreSQL)', () => {
    const erdDocument = buildDocument('postgres');

    test('returns the statements of the requested tables only, in document order', () => {
        const result = DdlTableCreator.create(
            erdDocument, [{ schemaName: 'app', tableName: 'orders' }, { schemaName: 'app', tableName: 'users' }], ALL_ON
        );

        expect(result.map(statements => statements.tableName)).toEqual(['users', 'orders']);
        expect(result.map(statements => statements.schemaName)).toEqual(['app', 'app']);
    });

    test('splits CREATE TABLE, indexes, foreign keys and comments into executable single statements', () => {
        const result = DdlTableCreator.create(erdDocument, [{ schemaName: 'app', tableName: 'orders' }], ALL_ON);

        expect(result).toHaveLength(1);
        expect(result[0].createTable).toBe(
            'CREATE TABLE app.orders (\n    id INTEGER NOT NULL,\n    users_id INTEGER,\n    PRIMARY KEY (id)\n);'
        );
        expect(result[0].indexes).toEqual(['CREATE INDEX idx_orders_users ON app.orders (users_id);']);
        expect(result[0].foreignKeys).toEqual([
            'ALTER TABLE app.orders\n    ADD FOREIGN KEY (users_id)\n'
            + '    REFERENCES app.users (id)\n    ON UPDATE CASCADE\n    ON DELETE SET NULL;'
        ]);
        expect(result[0].comments).toEqual(["COMMENT ON COLUMN app.orders.id IS 'Identifier';"]);
    });

    test('a foreign key belongs to its child table even when the parent is not requested', () => {
        const parent = DdlTableCreator.create(erdDocument, [{ schemaName: 'app', tableName: 'users' }], ALL_ON);
        const child = DdlTableCreator.create(erdDocument, [{ schemaName: 'app', tableName: 'orders' }], ALL_ON);

        expect(parent[0].foreignKeys).toEqual([]);
        expect(child[0].foreignKeys).toHaveLength(1);
    });

    test('table comments are emitted before column comments', () => {
        const result = DdlTableCreator.create(erdDocument, [{ schemaName: 'app', tableName: 'users' }], ALL_ON);

        expect(result[0].comments).toEqual([
            "COMMENT ON TABLE app.users IS 'User table';",
            "COMMENT ON COLUMN app.users.id IS 'Identifier';"
        ]);
    });

    test('withIndex / withForeignKey / withComment switch off only their own statements', () => {
        const noIndex = DdlTableCreator.create(
            erdDocument, [{ schemaName: 'app', tableName: 'orders' }], { ...ALL_ON, withIndex: false }
        );
        const noForeignKey = DdlTableCreator.create(
            erdDocument, [{ schemaName: 'app', tableName: 'orders' }], { ...ALL_ON, withForeignKey: false }
        );
        const noComment = DdlTableCreator.create(
            erdDocument, [{ schemaName: 'app', tableName: 'orders' }], { ...ALL_ON, withComment: false }
        );

        expect(noIndex[0].indexes).toEqual([]);
        expect(noIndex[0].foreignKeys).toHaveLength(1);
        expect(noForeignKey[0].foreignKeys).toEqual([]);
        expect(noForeignKey[0].indexes).toHaveLength(1);
        expect(noComment[0].comments).toEqual([]);
        expect(noComment[0].createTable).toContain('CREATE TABLE app.orders');
    });

    test('a key matching no table returns nothing', () => {
        const result = DdlTableCreator.create(erdDocument, [{ schemaName: 'app', tableName: 'missing' }], ALL_ON);

        expect(result).toEqual([]);
    });

    test('createSchemas emits CREATE SCHEMA statements for the given names', () => {
        expect(DdlTableCreator.createSchemas(erdDocument, ['app', 'other'])).toEqual([
            'CREATE SCHEMA app;', 'CREATE SCHEMA other;'
        ]);
    });
});

describe('DdlTableCreator.create (PostgreSQL, tables without a schema)', () => {
    const erdDocument = buildDocument('postgres', 'unassigned');

    test('qualifies every table reference with the default schema', () => {
        const orders = DdlTableCreator.create(erdDocument, [{ schemaName: 'public', tableName: 'orders' }], ALL_ON);
        const users = DdlTableCreator.create(erdDocument, [{ schemaName: 'public', tableName: 'users' }], ALL_ON);

        expect(orders[0].createTable.startsWith('CREATE TABLE public.orders (')).toBe(true);
        expect(orders[0].indexes).toEqual(['CREATE INDEX idx_orders_users ON public.orders (users_id);']);
        expect(orders[0].foreignKeys[0]).toContain('ALTER TABLE public.orders');
        expect(orders[0].foreignKeys[0]).toContain('REFERENCES public.users (id)');
        expect(users[0].comments).toContain("COMMENT ON TABLE public.users IS 'User table';");
    });

    test('createDdl keeps the references unqualified', () => {
        const ddl = createDdl(erdDocument, {
            withTable: true, withIndex: true, withForeignKey: true, withSchema: true, withComment: true,
            withTableTemplate: false, commentStyle: 'logical_name', commentSeparator: ' : '
        });

        expect(ddl).toContain('CREATE TABLE orders (');
        expect(ddl).not.toContain('public.');
    });
});

describe('DdlTableCreator.create (MySQL)', () => {
    const erdDocument = buildDocument('mysql');

    test('embeds comments in CREATE TABLE, so the comments list stays empty', () => {
        const result = DdlTableCreator.create(erdDocument, [{ schemaName: '', tableName: 'users' }], ALL_ON);

        expect(result[0].createTable).toBe(
            "CREATE TABLE users (\n    id INT NOT NULL COMMENT 'Identifier',\n    PRIMARY KEY (id)\n) COMMENT 'User table';"
        );
        expect(result[0].comments).toEqual([]);
    });

    test('withComment=false drops the embedded comments', () => {
        const result = DdlTableCreator.create(
            erdDocument, [{ schemaName: '', tableName: 'users' }], { ...ALL_ON, withComment: false }
        );

        expect(result[0].createTable).toBe('CREATE TABLE users (\n    id INT NOT NULL,\n    PRIMARY KEY (id)\n);');
    });

    test('createSchemas is empty because the dialect has no schema', () => {
        expect(DdlTableCreator.createSchemas(erdDocument, ['app'])).toEqual([]);
    });
});

describe('DdlTableCreator.create (MySQL, tables without a schema)', () => {
    test('stays unqualified because the dialect has no schema', () => {
        const erdDocument = buildDocument('mysql', 'unassigned');

        const result = DdlTableCreator.create(erdDocument, [{ schemaName: '', tableName: 'users' }], ALL_ON);

        expect(result[0].createTable.startsWith('CREATE TABLE users (')).toBe(true);
    });
});

describe('DdlTableCreator and createDdl agree', () => {
    test('every statement returned for all tables appears verbatim in the export-ddl output', () => {
        const erdDocument = buildDocument('postgres');
        const ddl = createDdl(erdDocument, {
            withTable: true, withIndex: true, withForeignKey: true, withSchema: true, withComment: true,
            withTableTemplate: false, commentStyle: 'logical_name', commentSeparator: ' : '
        });
        const keys = [
            { schemaName: 'app', tableName: 'users' }, { schemaName: 'app', tableName: 'orders' },
            { schemaName: 'app', tableName: 'audit' }
        ];

        const result = DdlTableCreator.create(erdDocument, keys, ALL_ON);
        const statements = result.flatMap(table => [table.createTable, ...table.indexes, ...table.foreignKeys, ...table.comments]);

        expect(statements.length).toBeGreaterThan(5);
        statements.forEach(statement => { expect(ddl).toContain(statement); });
    });
});
