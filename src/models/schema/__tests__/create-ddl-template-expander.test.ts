import { describe, test, expect } from 'vitest';

import { DdlTemplateExpander } from '~/models/schema/create-ddl';
import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import ColumnEntry from '~/models/database/ColumnEntry';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import DbSchemaModel from '~/models/database/DbSchemaModel';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableModel from '~/models/database/TableModel';
import { findDatabaseColumns } from '~/models/database/columns';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';
import TableViewModel from '~/models/TableViewModel';

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

type TableSpec = { name: string, schemaId?: string, columns: string[] };
type TemplateArgs = Parameters<typeof TableDdlTemplateModel.create>[0];

const SCHEMA = DbSchemaModel.create('app', '');
const TABLE_SPECS: TableSpec[] = [
    { name: 'users', schemaId: SCHEMA.schemaId, columns: ['id', 'updated_at'] },
    { name: 'orders', schemaId: SCHEMA.schemaId, columns: ['id', 'created_at'] },
    { name: 'plain', columns: ['id'] }
];

const buildDocument = (templates: TableDdlTemplateModel[]): ErdDocument => {
    const columnTypeInteger = findDatabaseColumns('postgres').find(candidate => candidate.name === 'integer');
    if (columnTypeInteger == null) {
        throw new Error('column type not found: integer');
    }

    const columnNames = Array.from(new Set(TABLE_SPECS.flatMap(spec => spec.columns)));
    const shares = columnNames.map(columnName => {
        return new ColumnShareModel({
            columnShareModelId: `share-${columnName}`, physicalName: columnName, logicalName: `${columnName} name`,
            columnType: columnTypeInteger
        });
    });

    const columnModels = TABLE_SPECS.flatMap(spec => {
        return spec.columns.map(columnName => {
            return new SimpleColumnModel({
                columnModelId: `col-${spec.name}-${columnName}`, columnShareModelId: `share-${columnName}`,
                physicalName: columnName
            });
        });
    });

    const tableViewModels = TABLE_SPECS.map((spec, index) => {
        const columnEntries = spec.columns.map(columnName => {
            return { modelType: 'single', columnModelId: `col-${spec.name}-${columnName}` };
        }) as ColumnEntry[];
        const tableModel = new TableModel({
            tableModelId: `table-${spec.name}`, physicalName: spec.name, schemaId: spec.schemaId ?? '', columnEntries
        });

        return new TableViewModel({
            tableModel, corner: { top: index * 100, left: 0 }, headerColor: TEST_COLORS
        });
    });

    const erdSettingModel = ErdSettingModel.create('expander-test').update({ tableDdlTemplates: templates });

    return ErdDocument.create({
        documentName: 'expander-test',
        erdSettingModel,
        databaseSettingModel: DatabaseSettingModel.create('postgres'),
        schemaConfig: DbSchemaConfig.create({ schemas: [SCHEMA] }),
        tableViewModels,
        columnModels,
        columnShareModels: shares
    });
};

const expand = (templates: TemplateArgs[]) => {
    const templateModels = templates.map(args => TableDdlTemplateModel.create(args));
    return { templateModels, expansions: DdlTemplateExpander.expand(buildDocument(templateModels), 'assignedSchema') };
};

describe('DdlTemplateExpander.expand', () => {
    test('returns resolved queries with schema names, filling in the default schema', () => {
        const { templateModels, expansions } = expand([{
            name: 'all', prologue: 'PROLOGUE;', tableQuery: 'Q ${table};'
        }]);

        expect(expansions).toEqual([{
            templateId: templateModels[0].templateId, name: 'all', status: 'expanded', prologue: 'PROLOGUE;',
            tables: [
                { schemaName: 'app', tableName: 'users', query: 'Q app.users;' },
                { schemaName: 'app', tableName: 'orders', query: 'Q app.orders;' },
                { schemaName: 'public', tableName: 'plain', query: 'Q plain;' }
            ]
        }]);
    });

    test('residentSchema qualifies a table without an assigned schema with the default schema', () => {
        const template = TableDdlTemplateModel.create({
            name: 'resident', tableNamePattern: '^plain$', tableQuery: 'Q ${table}; S ${schema};'
        });
        const erdDocument = buildDocument([template]);

        const resident = DdlTemplateExpander.expand(erdDocument, 'residentSchema');
        const assigned = DdlTemplateExpander.expand(erdDocument, 'assignedSchema');

        expect(resident).toMatchObject([{ tables: [{ query: 'Q public.plain; S public;' }] }]);
        expect(assigned).toMatchObject([{ tables: [{ query: 'Q plain; S ;' }] }]);
    });

    test('returns empty tables for a template that matches no table', () => {
        const { templateModels, expansions } = expand([{
            name: 'none', tableNamePattern: '^nothing$', prologue: 'PROLOGUE;', tableQuery: 'Q;'
        }]);

        expect(expansions).toEqual([{
            templateId: templateModels[0].templateId, name: 'none', status: 'expanded', prologue: 'PROLOGUE;',
            tables: []
        }]);
    });

    test('trims surrounding whitespace of the prologue and queries', () => {
        const { expansions } = expand([{
            name: 'trim', tableNamePattern: '^plain$',
            prologue: '\n  PROLOGUE;\n\n', tableQuery: '\n  Q ${simpleTable};\n\n'
        }]);

        expect(expansions).toMatchObject([{
            prologue: 'PROLOGUE;', tables: [{ query: 'Q plain;' }]
        }]);
    });

    test('reports an invalid pattern', () => {
        const { templateModels, expansions } = expand([{ name: 'broken', tableNamePattern: '(', tableQuery: 'Q;' }]);

        expect(expansions).toHaveLength(1);
        expect(expansions[0]).toMatchObject({
            templateId: templateModels[0].templateId, name: 'broken', status: 'invalidPattern'
        });
    });

    test('skips disabled templates', () => {
        const { expansions } = expand([
            { name: 'disabled', enabled: false, tableQuery: 'X;' },
            { name: 'enabled', tableNamePattern: '^plain$', tableQuery: 'Y;' }
        ]);

        expect(expansions.map(expansion => expansion.name)).toEqual(['enabled']);
    });

    test('column pattern narrows tables and resolves ${column}', () => {
        const { expansions } = expand([{
            name: 'cp', columnNamePattern: '.*_at', tableQuery: 'Q ${simpleTable}.${column};'
        }]);

        expect(expansions).toHaveLength(1);
        const expansion = expansions[0];
        if (expansion.status !== 'expanded') {
            throw new Error('expected expanded');
        }
        expect(expansion.tables.map(table => table.query)).toEqual(['Q users.updated_at;', 'Q orders.created_at;']);
    });
});
