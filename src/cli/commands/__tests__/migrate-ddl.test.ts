import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { ddlExport } from '~/cli/commands/export-ddl';
import { ddlMigration } from '~/cli/commands/migrate-ddl';
import DbDriver from '~/cli/introspect/db-driver';
import CommandRunner from '~/cli/command-runner';
import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import DbSchemaModel from '~/models/database/DbSchemaModel';
import ColumnEntry from '~/models/database/ColumnEntry';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import { DatabaseType } from '~/models/database/DatabaseType';
import { findDatabaseColumns } from '~/models/database/columns';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableModel from '~/models/database/TableModel';
import ErdDocument from '~/models/ErdDocument';
import { SchemaSnapshot } from '~/models/schema/schema-snapshot';
import TableViewModel from '~/models/TableViewModel';
import ErdSettingModel from '~/models/ErdSettingModel';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';

let workDirectory: string;
let logLines: string[];
let errorLines: string[];
let warnLines: string[];
let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;
let originalErdDbUrl: string | undefined;

beforeEach(() => {
    workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'migrate-ddl-command-'));
    logLines = [];
    errorLines = [];
    warnLines = [];
    logSpy = vi.spyOn(console, 'log').mockImplementation((message: unknown) => { logLines.push(String(message)); });
    errorSpy = vi.spyOn(console, 'error').mockImplementation((message: unknown) => { errorLines.push(String(message)); });
    warnSpy = vi.spyOn(console, 'warn').mockImplementation((message: unknown) => { warnLines.push(String(message)); });
    originalErdDbUrl = process.env.ERD_DB_URL;
    delete process.env.ERD_DB_URL;
});

afterEach(() => {
    fs.rmSync(workDirectory, { recursive: true, force: true });
    logSpy.mockRestore();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
    vi.restoreAllMocks();
    if (originalErdDbUrl != null) {
        process.env.ERD_DB_URL = originalErdDbUrl;
    } else {
        delete process.env.ERD_DB_URL;
    }
});

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

const findColumnType = (databaseType: DatabaseType, name: string) => {
    const columnType = findDatabaseColumns(databaseType).find(candidate => candidate.name === name);
    if (columnType == null) {
        throw new Error(`column type not found: ${name}`);
    }
    return columnType;
};

const buildDocument = (
    databaseType: DatabaseType, columnNames: string[], templates: TableDdlTemplateModel[] = [],
    tableName: string = 'user'
): ErdDocument => {
    const integerTypeName = (databaseType === 'postgres') || (databaseType === 'sqlite') ? 'integer' : 'int';
    const shares = columnNames.map(name => new ColumnShareModel({
        columnShareModelId: `share-${name}`, physicalName: name, logicalName: name,
        columnType: findColumnType(databaseType, integerTypeName)
    }));
    const columns = columnNames.map((name, index) => new SimpleColumnModel({
        columnModelId: `col-${name}`, columnShareModelId: `share-${name}`, primaryKey: (index === 0), notNull: (index === 0)
    }));
    const tableModel = new TableModel({
        tableModelId: `table-${tableName}`, physicalName: tableName,
        columnEntries: columnNames.map(name => {
            return { modelType: 'single', columnModelId: `col-${name}` };
        }) as ColumnEntry[]
    });
    const tableView = new TableViewModel({ tableModel, corner: { top: 0, left: 0 }, headerColor: TEST_COLORS });

    return ErdDocument.create({
        documentName: 'migrate-ddl-command',
        erdSettingModel: ErdSettingModel.create('migrate-ddl-command').update({ tableDdlTemplates: templates }),
        databaseSettingModel: DatabaseSettingModel.create(databaseType),
        schemaConfig: DbSchemaConfig.create(),
        tableViewModels: [tableView], columnModels: columns, columnShareModels: shares
    });
};

// スキーマごとに1テーブルを持つ PostgreSQL の設計。
const buildSchemaDocument = (
    tables: { schemaName: string, tableName: string }[], templates: TableDdlTemplateModel[] = []
): ErdDocument => {
    const schemas = Array.from(new Set(tables.map(table => table.schemaName)))
        .map(schemaName => DbSchemaModel.create(schemaName, ''));
    const share = new ColumnShareModel({
        columnShareModelId: 'share-id', physicalName: 'id', logicalName: 'id',
        columnType: findColumnType('postgres', 'integer')
    });
    const columns = tables.map(table => new SimpleColumnModel({
        columnModelId: `col-${table.tableName}`, columnShareModelId: share.columnShareModelId,
        primaryKey: true, notNull: true
    }));
    const tableViewModels = tables.map((table, index) => {
        const tableModel = new TableModel({
            tableModelId: `table-${table.tableName}`, physicalName: table.tableName,
            schemaId: schemas.find(schema => (schema.schemaName === table.schemaName))?.schemaId,
            columnEntries: [{ modelType: 'single', columnModelId: `col-${table.tableName}` }] as ColumnEntry[]
        });
        return new TableViewModel({ tableModel, corner: { top: index * 100, left: 0 }, headerColor: TEST_COLORS });
    });

    return ErdDocument.create({
        documentName: 'migrate-ddl-command',
        erdSettingModel: ErdSettingModel.create('migrate-ddl-command').update({ tableDdlTemplates: templates }),
        databaseSettingModel: DatabaseSettingModel.create('postgres'),
        schemaConfig: DbSchemaConfig.create({ schemas }),
        tableViewModels, columnModels: columns, columnShareModels: [share]
    });
};

const writeDocument = (fileName: string, erdDocument: ErdDocument): string => {
    const filePath = path.join(workDirectory, fileName);
    fs.writeFileSync(filePath, JSON.stringify(erdDocument.toJSON(), null, 4));
    return filePath;
};

describe('DdlMigration (--from mode)', () => {
    test('an added column produces an ADD COLUMN statement printed to stdout, with a review header', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id', 'email']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        expect(result).toBe('ok');
        const output = logLines.join('\n');
        expect(output).toContain('This script is not applied automatically. Review it before executing.');
        expect(output).toContain('ADD COLUMN');
    });

    test('identical revisions still succeed and report no differences', async () => {
        const path1 = writeDocument('a.erd', buildDocument('mysql', ['id']));
        const path2 = writeDocument('b.erd', buildDocument('mysql', ['id']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', path1, '--from', path2]);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).toContain('No differences found.');
    });

    test('--out writes the script to a file and prints a summary instead of the SQL itself', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id', 'email']));
        const outPath = path.join(workDirectory, 'migrate.sql');

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath, '--out', outPath]);

        expect(result).toBe('ok');
        expect(fs.existsSync(outPath)).toBe(true);
        expect(fs.readFileSync(outPath, 'utf-8')).toContain('ADD COLUMN');
        expect(logLines.join('\n')).toContain('Wrote 1 statement(s)');
    });

    test('a destructive statement is commented out by default', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id', 'legacy']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).toContain('-- ALTER TABLE');
    });

    test('--allow-destructive emits the destructive statement as executable SQL', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id', 'legacy']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath, '--allow-destructive']);

        expect(result).toBe('ok');
        const output = logLines.join('\n');
        expect(output).toContain('ALTER TABLE `user` DROP COLUMN `legacy`;');
        expect(output).not.toContain('-- ALTER TABLE `user` DROP COLUMN');
    });

    test('--ignore-table excludes a table from the generated script entirely', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id', 'email']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath, '--ignore-table', '^user$']);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).toContain('No differences found.');
    });
});

describe('DdlMigration (tables missing from the target)', () => {
    test('--from emits CREATE TABLE for a table the target lacks, instead of an unsupported notice', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id'], [], 'legacy'));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id', 'email']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        expect(result).toBe('ok');
        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE `user` (');
        expect(output).toContain('email INT');
        expect(output).not.toContain('unsupported');
        expect(output).not.toContain('export-ddl');
    });

    test('--from emits a template for a missing table after its CREATE TABLE', async () => {
        const template = TableDdlTemplateModel.create({
            name: 'audit', prologue: 'SET @a = 1;', tableQuery: 'ANALYZE TABLE ${table};'
        });
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id'], [], 'legacy'));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id'], [template]));

        await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        const output = logLines.join('\n');
        expect(output.indexOf('CREATE TABLE `user` (')).toBeGreaterThan(-1);
        expect(output.indexOf('SET @a = 1;')).toBeGreaterThan(output.indexOf('CREATE TABLE `user` ('));
        expect(output.indexOf('ANALYZE TABLE `user`;')).toBeGreaterThan(output.indexOf('SET @a = 1;'));
    });

    test('--from qualifies a missing PostgreSQL table without a schema, and its template, with the default schema', async () => {
        const template = TableDdlTemplateModel.create({ name: 'analyze', tableQuery: 'ANALYZE ${table};' });
        const basePath = writeDocument('base.erd', buildDocument('postgres', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('postgres', ['id'], [template], 'items'));

        await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE public.items (');
        expect(output).toContain('ANALYZE public.items;');
    });

    test('a template query is terminated the same way as in export-ddl', async () => {
        const template = TableDdlTemplateModel.create({ name: 'analyze', tableQuery: 'ANALYZE TABLE ${table} -- stats' });
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id'], [], 'legacy'));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id'], [template]));

        await CommandRunner.execute(ddlExport, ['--file', currentPath]);
        const exportLines = logLines.join('\n').split('\n');
        logLines = [];
        await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);
        const migrateLines = logLines.join('\n').split('\n');

        expect(exportLines).toContain('ANALYZE TABLE `user` -- stats');
        expect(migrateLines).toContain('ANALYZE TABLE `user` -- stats');
    });

    test('database mode emits CREATE TABLE for a table the database lacks', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        const emptySnapshot: SchemaSnapshot = { databaseType: 'mysql', schemaNames: [], warnings: [], tables: [] };
        vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: emptySnapshot });

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db']);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).toContain('CREATE TABLE `user` (');
        expect(logLines.join('\n')).not.toContain('unsupported');
    });
});

describe('DdlMigration (schemas)', () => {
    const USERS = { schemaName: 'app', tableName: 'users' };
    const ITEMS = { schemaName: 'app', tableName: 'items' };
    const REPORTS = { schemaName: 'reporting', tableName: 'reports' };
    const analyze = TableDdlTemplateModel.create({ name: 'analyze', tableQuery: 'ANALYZE ${table};' });
    const EXISTING_APP: SchemaSnapshot = { databaseType: 'postgres', schemaNames: ['app'], warnings: [], tables: [] };

    test('--from --no-schema does not create a schema the target already has', async () => {
        const basePath = writeDocument('base.erd', buildSchemaDocument([USERS]));
        const currentPath = writeDocument('current.erd', buildSchemaDocument([USERS, ITEMS]));

        await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath, '--no-schema']);

        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE app.items');
        expect(output).not.toContain('CREATE SCHEMA');
    });

    test('--no-schema still fetches the schema names from the database', async () => {
        const currentPath = writeDocument('current.erd', buildSchemaDocument([USERS]));
        const fetchSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot')
            .mockResolvedValue({ resultType: 'fetched', snapshot: EXISTING_APP });

        await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'postgres://user@host/db', '--no-schema']
        );

        expect(fetchSnapshot.mock.calls[0][3].withSchema).toBe(true);
        expect(logLines.join('\n')).not.toContain('CREATE SCHEMA');
    });

    test('--schema leaves out the design tables and template queries of other schemas', async () => {
        const currentPath = writeDocument('current.erd', buildSchemaDocument([USERS, REPORTS], [analyze]));
        const fetchSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot')
            .mockResolvedValue({ resultType: 'fetched', snapshot: EXISTING_APP });

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'postgres://user@host/db', '--schema', 'app']
        );

        expect(result).toBe('ok');
        expect(fetchSnapshot.mock.calls[0][2]).toEqual({ schemaOption: 'app', designSchemaNames: ['app'] });
        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE app.users');
        expect(output).toContain('ANALYZE app.users;');
        expect(output).not.toContain('reporting');
    });
});

describe('DdlMigration (option validation)', () => {
    test('missing --file returns "error"', async () => {
        const result = await CommandRunner.execute(ddlMigration, ['--from', 'whatever.erd']);

        expect(result).toBe('error');
        expect(errorLines.some(line => line.includes('--file'))).toBe(true);
    });

    test('neither --from nor a database connection returns "error"', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath]);

        expect(result).toBe('error');
    });

    test('passing both --from and --dsn is rejected as ambiguous', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--from', basePath, '--dsn', 'mysql://user@host/db']
        );

        expect(result).toBe('error');
    });

    test('a --from file that does not exist returns "error"', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--from', path.join(workDirectory, 'absent.erd')]
        );

        expect(result).toBe('error');
    });

    test('an unsupported dialect on the --from side returns "error" instead of falling back to a MySQL-shaped dialect', async () => {
        const basePath = writeDocument('base.erd', buildDocument('sqlite', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('sqlite', ['id', 'email']));

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        expect(result).toBe('error');
        expect(errorLines.some(line => line.includes('sqlite'))).toBe(true);
    });

    test('--from succeeds even when ERD_DB_URL is set in the environment', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id', 'email']));
        process.env.ERD_DB_URL = 'mysql://app:s3cr3t@db.internal:3306/shop';

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath]);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).toContain('ADD COLUMN');
    });
});

describe('DdlMigration (database mode)', () => {
    const EMPTY_SNAPSHOT: SchemaSnapshot = {
        databaseType: 'mysql', schemaNames: [], warnings: [],
        tables: [{
            schemaName: '', tableName: 'user', logicalName: '', comment: '',
            columns: [{
                columnName: 'id', logicalName: '', typeExpression: 'INT', unsigned: false,
                notNull: true, defaultValue: '', autoIncrement: false, comment: ''
            }],
            primaryKeyColumnNames: ['id'], uniqueKeys: [], indexes: [], foreignKeys: []
        }]
    };

    test('ERD_DB_URL is used to fetch the database snapshot, and the target label is masked', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        process.env.ERD_DB_URL = 'mysql://app:s3cr3t@db.internal:3306/shop';
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: EMPTY_SNAPSHOT });

        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath]);

        expect(result).toBe('ok');
        expect(fetchDatabaseSnapshot).toHaveBeenCalledWith(
            'mysql', 'mysql://app:s3cr3t@db.internal:3306/shop', { schemaOption: '', designSchemaNames: [] },
            expect.anything(), expect.anything()
        );
        expect(logLines.join('\n')).toContain('db.internal:3306');
        expect(logLines.join('\n')).not.toContain('s3cr3t');
    });

    test('mysql ignores --schema: the fetcher still receives an empty schemaOption, with a warning on stderr', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: EMPTY_SNAPSHOT });

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db', '--schema', 'shop']
        );

        expect(result).toBe('ok');
        expect(fetchDatabaseSnapshot).toHaveBeenCalledWith(
            'mysql', 'mysql://user@host/db', { schemaOption: '', designSchemaNames: [] },
            expect.anything(), expect.anything()
        );
        expect(warnLines.some(line => line.includes('--schema is ignored'))).toBe(true);
    });

    test('a fetch failure returns "error"', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'failed', message: 'connect ETIMEDOUT' });

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db']
        );

        expect(result).toBe('error');
        expect(errorLines.some(line => line.includes('connect ETIMEDOUT'))).toBe(true);
    });

    test('an unsupported dialect is rejected before calling the fetcher', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('sqlite', ['id']));
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot');

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'sqlite://whatever']
        );

        expect(result).toBe('error');
        expect(fetchDatabaseSnapshot).not.toHaveBeenCalled();
    });

    test('a non-numeric --connect-timeout returns "error" without calling the fetcher', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: EMPTY_SNAPSHOT });

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db', '--connect-timeout', 'abc']
        );

        expect(result).toBe('error');
        expect(fetchDatabaseSnapshot).not.toHaveBeenCalled();
        expect(errorLines.some(line => line.includes('--connect-timeout'))).toBe(true);
    });

    test('a --query-timeout of "0" returns "error" without calling the fetcher', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: EMPTY_SNAPSHOT });

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db', '--query-timeout', '0']
        );

        expect(result).toBe('error');
        expect(fetchDatabaseSnapshot).not.toHaveBeenCalled();
        expect(errorLines.some(line => line.includes('--query-timeout'))).toBe(true);
    });

    test('--connect-timeout/--query-timeout are parsed and passed to the fetcher, overriding the defaults', async () => {
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id']));
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: EMPTY_SNAPSHOT });

        await CommandRunner.execute(ddlMigration, [
            '--file', currentPath, '--dsn', 'mysql://user@host/db', '--connect-timeout', '5', '--query-timeout', '45'
        ]);

        expect(fetchDatabaseSnapshot).toHaveBeenCalledWith(
            'mysql', 'mysql://user@host/db', expect.anything(), expect.anything(),
            { connectSeconds: 5, querySeconds: 45 }
        );
    });

    test('a --from run never invokes the fetcher, so an invalid --query-timeout only matters for database mode', async () => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id']));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id', 'email']));
        const fetchDatabaseSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot');

        const result = await CommandRunner.execute(
            ddlMigration, ['--file', currentPath, '--from', basePath, '--query-timeout', 'not-a-number']
        );

        expect(result).toBe('error');
        expect(fetchDatabaseSnapshot).not.toHaveBeenCalled();
    });
});

describe('DdlMigration (DDL templates)', () => {
    const base = TableDdlTemplateModel.create({
        name: 'audit', prologue: 'SET @a = 1;', tableQuery: 'ANALYZE TABLE ${table};'
    });

    const runFrom = async (current: TableDdlTemplateModel[], from: TableDdlTemplateModel[], extraArgs: string[] = []) => {
        const basePath = writeDocument('base.erd', buildDocument('mysql', ['id'], from));
        const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id'], current));
        logLines.length = 0;
        const result = await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--from', basePath, ...extraArgs]);
        return { result, output: logLines.join('\n') };
    };

    test('--from emits an added template as executable SQL, prologue first', async () => {
        const { result, output } = await runFrom([base], []);

        expect(result).toBe('ok');
        expect(output).toContain('SET @a = 1;\n\nANALYZE TABLE `user`;');
        expect(output).toContain('-- diff   : 2 statement(s)');
    });

    test('--from reports a changed query as unsupported with before/after SQL', async () => {
        const changed = base.update({ tableQuery: 'OPTIMIZE TABLE ${table};' });

        const { output } = await runFrom([changed], [base]);

        expect(output).toContain('-- unsupported: DDL template "audit" changed the query');
        expect(output).toContain('-- before:\n-- ANALYZE TABLE `user`;');
        expect(output).toContain('-- after:\n-- OPTIMIZE TABLE `user`;');
    });

    test('--from reports a removed template as unsupported', async () => {
        const { output } = await runFrom([], [base]);

        expect(output).toContain('-- unsupported: DDL template "audit" was removed');
    });

    test('--no-template with --from emits nothing for templates', async () => {
        const { output } = await runFrom([base], [], ['--no-template']);

        expect(output).toContain('No differences found.');
    });

    test('--from with an invalid pattern prints a warning on stderr and keeps going', async () => {
        const broken = TableDdlTemplateModel.create({ name: 'broken', tableNamePattern: '(', tableQuery: 'X;' });

        const { result } = await runFrom([broken], []);

        expect(result).toBe('ok');
        expect(warnLines.some(line => line.includes('broken'))).toBe(true);
    });

    describe('with a database connection', () => {
        const SNAPSHOT: SchemaSnapshot = {
            databaseType: 'mysql', schemaNames: [], warnings: [],
            tables: [{
                schemaName: '', tableName: 'user', logicalName: '', comment: '',
                columns: [{
                    columnName: 'id', logicalName: '', typeExpression: 'INT', unsigned: false,
                    notNull: true, defaultValue: '', autoIncrement: false, comment: ''
                }],
                primaryKeyColumnNames: ['id'], uniqueKeys: [], indexes: [], foreignKeys: []
            }]
        };

        const runDsn = async (templates: TableDdlTemplateModel[], extraArgs: string[] = []) => {
            const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id'], templates));
            const fetchSnapshot = vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: SNAPSHOT });
            const result = await CommandRunner.execute(
                ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db', ...extraArgs]
            );
            return { result, output: logLines.join('\n'), fetchSnapshot };
        };

        test('warns that templates were not compared, notes it in the header, and does not emit template SQL', async () => {
            const { result, output, fetchSnapshot } = await runDsn([base]);

            expect(result).toBe('ok');
            expect(warnLines).toContain('warn: DDL templates are not compared with the database; '
                + 'only the queries for tables created by this script are emitted (1 template(s)).');
            expect(output).toContain('-- note   : DDL templates were not compared with the database. '
                + 'Only the queries for tables created by this script are emitted.');
            expect(output).not.toContain('ANALYZE TABLE');
            const scope = fetchSnapshot.mock.calls[0][3];
            expect(scope.withTableTemplate).toBe(false);
        });

        test('emits the template query of a table the script creates, after its CREATE TABLE', async () => {
            const currentPath = writeDocument('current.erd', buildDocument('mysql', ['id'], [base], 'item'));
            vi.spyOn(DbDriver, 'fetchSnapshot').mockResolvedValue({ resultType: 'fetched', snapshot: SNAPSHOT });

            await CommandRunner.execute(ddlMigration, ['--file', currentPath, '--dsn', 'mysql://user@host/db']);

            const output = logLines.join('\n');
            expect(output).toContain('-- SET @a = 1;');
            expect(output.indexOf('CREATE TABLE item (')).toBeGreaterThan(-1);
            expect(output.indexOf('ANALYZE TABLE item;')).toBeGreaterThan(output.indexOf('CREATE TABLE item ('));
        });

        test('--no-template suppresses both the warning and the header note', async () => {
            const { output } = await runDsn([base], ['--no-template']);

            expect(warnLines.some(line => line.includes('templates'))).toBe(false);
            expect(output).not.toContain('-- note   :');
        });

        test('no templates means no warning and no note', async () => {
            const { output } = await runDsn([]);

            expect(warnLines.some(line => line.includes('templates'))).toBe(false);
            expect(output).not.toContain('-- note   :');
        });
    });
});
