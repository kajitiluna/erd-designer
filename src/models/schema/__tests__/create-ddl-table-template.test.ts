import { describe, test, expect } from 'vitest';

import { createDdl } from '~/models/schema/create-ddl';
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

// "user" / "order" は PostgreSQL の予約語のため、エスケープ確認に使う
const SCHEMA = DbSchemaModel.create('app', '');
const TABLE_SPECS: TableSpec[] = [
    { name: 'users', schemaId: SCHEMA.schemaId, columns: ['id', 'updated_at'] },
    { name: 'orders', schemaId: SCHEMA.schemaId, columns: ['id', 'created_at'] },
    { name: 'user', schemaId: SCHEMA.schemaId, columns: ['id', 'order'] },
    { name: 'plain', columns: ['id'] },
    { name: 'archive', columns: ['id', 'last_updated_at'] }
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

    const erdSettingModel = ErdSettingModel.create('template-test').update({ tableDdlTemplates: templates });

    return ErdDocument.create({
        documentName: 'template-test',
        erdSettingModel,
        databaseSettingModel: DatabaseSettingModel.create('postgres'),
        schemaConfig: DbSchemaConfig.create({ schemas: [SCHEMA] }),
        tableViewModels,
        columnModels,
        columnShareModels: shares
    });
};

const buildTemplateDdl = (templates: TemplateArgs[], withTableTemplate: boolean = true): string => {
    const templateModels = templates.map(args => TableDdlTemplateModel.create(args));
    const erdDocument = buildDocument(templateModels);

    return createDdl(erdDocument, {
        withTable: false,
        withIndex: false,
        withForeignKey: false,
        withSchema: false,
        withComment: false,
        withTableTemplate,
        commentStyle: 'logical_name',
        commentSeparator: ' : '
    });
};

// 見出し・プロローグ・各クエリは空行で区切られ、末尾にも空行が付く。
const expectedTemplateDdl = (name: string, queries: string[], prologue: string = ''): string => {
    const prologueLines = (prologue !== '') ? [prologue, ''] : [];
    const queryLines = queries.flatMap(query => [query, '']);

    return ['/* table templates. */', '', `-- ${name}`, ...prologueLines, ...queryLines, ''].join('\n');
};

describe('create-ddl table templates', () => {
    test('applies to every table in table order when no pattern is given', () => {
        const ddl = buildTemplateDdl([{ name: 'all', prologue: 'PROLOGUE;', tableQuery: 'Q ${simpleTable};' }]);

        const queries = ['Q users;', 'Q orders;', 'Q user;', 'Q plain;', 'Q archive;'];
        expect(ddl).toBe(expectedTemplateDdl('all', queries, 'PROLOGUE;'));
    });

    test('surrounding newlines of the prologue and tableQuery do not add blank lines', () => {
        const ddl = buildTemplateDdl([{
            name: 'nl', tableNamePattern: 'user.*', prologue: 'PROLOGUE;\n', tableQuery: 'Q ${simpleTable};\n'
        }]);

        expect(ddl).toBe(expectedTemplateDdl('nl', ['Q users;', 'Q user;'], 'PROLOGUE;'));
    });

    test('tableNamePattern filters by physical table name', () => {
        const ddl = buildTemplateDdl([{ name: 'tp', tableNamePattern: 'user.*', tableQuery: 'Q ${simpleTable};' }]);

        expect(ddl).toBe(expectedTemplateDdl('tp', ['Q users;', 'Q user;']));
    });

    test('columnNamePattern requires a matching column and exposes it as ${column}', () => {
        const ddl = buildTemplateDdl([{
            name: 'cp', columnNamePattern: '.*_at', tableQuery: 'Q ${simpleTable}.${column};'
        }]);

        const queries = ['Q users.updated_at;', 'Q orders.created_at;', 'Q archive.last_updated_at;'];
        expect(ddl).toBe(expectedTemplateDdl('cp', queries));
    });

    test('both patterns are combined with AND', () => {
        const ddl = buildTemplateDdl([{
            name: 'and', tableNamePattern: '^users$', columnNamePattern: '.*_at', tableQuery: 'Q ${simpleTable};'
        }]);

        expect(ddl).toBe(expectedTemplateDdl('and', ['Q users;']));
    });

    test('tableNamePattern requires the whole table name to match', () => {
        const partial = buildTemplateDdl([{ name: 'p', tableNamePattern: 'user', tableQuery: 'Q ${simpleTable};' }]);
        const wildcard = buildTemplateDdl([{ name: 'w', tableNamePattern: 'user.*', tableQuery: 'Q ${simpleTable};' }]);

        expect(partial).toBe(expectedTemplateDdl('p', ['Q user;']));
        expect(wildcard).toBe(expectedTemplateDdl('w', ['Q users;', 'Q user;']));
    });

    test('columnNamePattern does not match a column that only contains the pattern', () => {
        const exact = buildTemplateDdl([{ name: 'e', columnNamePattern: 'updated_at', tableQuery: 'Q ${simpleTable};' }]);
        const wildcard = buildTemplateDdl([{ name: 'w', columnNamePattern: '.*updated_at', tableQuery: 'Q ${simpleTable};' }]);
        const lastOnly = buildTemplateDdl([{ name: 'l', columnNamePattern: 'last_updated_at', tableQuery: 'Q ${simpleTable};' }]);

        expect(exact).toBe(expectedTemplateDdl('e', ['Q users;']));
        expect(wildcard).toBe(expectedTemplateDdl('w', ['Q users;', 'Q archive;']));
        expect(lastOnly).toBe(expectedTemplateDdl('l', ['Q archive;']));
    });

    test('emits nothing, not even the prologue or header, when no table matches', () => {
        const ddl = buildTemplateDdl([{
            name: 'none', tableNamePattern: '^nothing$', prologue: 'PROLOGUE;', tableQuery: 'Q ${table};'
        }]);

        expect(ddl).toBe('');
    });

    test('${table} is schema-qualified and reserved words are escaped', () => {
        const ddl = buildTemplateDdl([{ name: 'ref', tableNamePattern: '^(user|plain)$', tableQuery: 'Q ${table};' }]);

        expect(ddl).toContain('Q app."user";');
        expect(ddl).toContain('Q plain;');
    });

    test('${simpleTable} is neither qualified nor escaped, and ${schema} is escaped or empty', () => {
        const ddl = buildTemplateDdl([{
            name: 'raw', tableNamePattern: '^(user|plain)$', tableQuery: 'Q [${schema}] ${simpleTable};'
        }]);

        expect(ddl).toContain('Q [app] user;');
        expect(ddl).toContain('Q [] plain;');
    });

    test('${column} is escaped and is left unreplaced when columnNamePattern is empty', () => {
        const escaped = buildTemplateDdl([{
            name: 'col', tableNamePattern: '^user$', columnNamePattern: '^order$', tableQuery: 'Q ${column};'
        }]);
        const unreplaced = buildTemplateDdl([{ name: 'col', tableNamePattern: '^plain$', tableQuery: 'Q ${column};' }]);

        expect(escaped).toContain('Q "order";');
        expect(unreplaced).toContain('Q ${column};');
    });

    test('unknown placeholders are left unchanged and prologue is not substituted', () => {
        const ddl = buildTemplateDdl([{
            name: 'unknown', tableNamePattern: '^plain$', prologue: 'P ${table}', tableQuery: 'Q ${unknown} ${table};'
        }]);

        expect(ddl).toContain('P ${table}');
        expect(ddl).toContain('Q ${unknown} plain;');
    });

    test('an invalid pattern is reported instead of being skipped', () => {
        const ddl = buildTemplateDdl([{ name: 'broken', tableNamePattern: '(', tableQuery: 'Q ${table};' }]);

        expect(ddl).toContain("/* invalid pattern in template 'broken': ");
        expect(ddl).not.toContain('Q ');
    });

    test('an invalid column pattern is also reported', () => {
        const ddl = buildTemplateDdl([{ name: 'broken-col', columnNamePattern: '[', tableQuery: 'Q ${table};' }]);

        expect(ddl).toContain("/* invalid pattern in template 'broken-col': ");
    });

    test('a comment delimiter inside the pattern error does not close the warning early', () => {
        const ddl = buildTemplateDdl([{ name: 'broken', tableNamePattern: '(.*', tableQuery: 'Q ${table};' }]);

        const warningLine = ddl.split('\n').find(line => line.startsWith('/* invalid pattern')) ?? '';

        expect(warningLine.length).toBeGreaterThan(0);
        expect(warningLine.indexOf('*/')).toBe(warningLine.length - 2);
    });

    test('a line break in the template name does not leave the name comment', () => {
        const ddl = buildTemplateDdl([{
            name: 'audit\nDROP TABLE users;', tableNamePattern: '^plain$', tableQuery: 'Q;'
        }]);

        expect(ddl).toContain('-- audit DROP TABLE users;');
        expect(ddl.split('\n')).not.toContain('DROP TABLE users;');
    });

    test('withTableTemplate=false suppresses the section', () => {
        const ddl = buildTemplateDdl([{ name: 'off', tableQuery: 'Q ${table};' }], false);

        expect(ddl).toBe('');
    });

    test('disabled templates are ignored', () => {
        const ddl = buildTemplateDdl([
            { name: 'disabled', enabled: false, tableQuery: 'X ${simpleTable};' },
            { name: 'enabled', tableNamePattern: '^plain$', tableQuery: 'Y ${simpleTable};' }
        ]);

        expect(ddl).not.toContain('disabled');
        expect(ddl).toContain('Y plain;');
    });

    test('templates are emitted in registration order', () => {
        const ddl = buildTemplateDdl([
            { name: 'second-registered-first', tableNamePattern: '^plain$', tableQuery: 'B;' },
            { name: 'first-registered-second', tableNamePattern: '^plain$', tableQuery: 'A;' }
        ]);

        expect(ddl.indexOf('-- second-registered-first')).toBeLessThan(ddl.indexOf('-- first-registered-second'));
    });

    test('the section sits after foreign keys and before comments', () => {
        const templates = [TableDdlTemplateModel.create({ name: 't', tableNamePattern: '^plain$', tableQuery: 'Q;' })];
        const erdDocument = buildDocument(templates);

        const ddl = createDdl(erdDocument, {
            withTable: true, withIndex: true, withForeignKey: true, withSchema: false,
            withComment: true, withTableTemplate: true, commentStyle: 'logical_name', commentSeparator: ' : '
        });

        const templateIndex = ddl.indexOf('/* table templates. */');
        expect(ddl).toContain('/* create comments. */');
        expect(templateIndex).toBeGreaterThan(ddl.indexOf('/* create tables. */'));
        expect(templateIndex).toBeLessThan(ddl.indexOf('/* create comments. */'));
    });
});
