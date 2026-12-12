import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { ddlExport } from '~/cli/commands/export-ddl';
import CommandRunner from '~/cli/command-runner';
import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ColumnEntry from '~/models/database/ColumnEntry';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import { findDatabaseColumns } from '~/models/database/columns';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableIndexModel, { IndexColumnModel } from '~/models/database/TableIndexModel';
import TableModel from '~/models/database/TableModel';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';
import TableViewModel from '~/models/TableViewModel';

let workDirectory: string;
let logLines: string[];
let errorLines: string[];
let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'export-ddl-command-'));
    logLines = [];
    errorLines = [];
    logSpy = vi.spyOn(console, 'log').mockImplementation((message: unknown) => { logLines.push(String(message)); });
    errorSpy = vi.spyOn(console, 'error').mockImplementation((message: unknown) => { errorLines.push(String(message)); });
});

afterEach(() => {
    fs.rmSync(workDirectory, { recursive: true, force: true });
    logSpy.mockRestore();
    errorSpy.mockRestore();
    vi.restoreAllMocks();
});

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

const findIntegerType = () => {
    const columnType = findDatabaseColumns('postgres').find(candidate => candidate.name === 'integer');
    if (columnType == null) {
        throw new Error('column type not found: integer');
    }
    return columnType;
};

const buildTemplate = (): TableDdlTemplateModel => {
    return TableDdlTemplateModel.create({ name: 'audit', tableQuery: "SELECT 'template_${simpleTable}';" });
};

// users(id, email) にテーブルコメント(論理名)と email のインデックスを持たせ、各 --no-* の効き目を確認できるようにする。
const buildDocument = (): ErdDocument => {
    const columnNames = ['id', 'email'];
    const shares = columnNames.map(name => new ColumnShareModel({
        columnShareModelId: `share-${name}`, physicalName: name, logicalName: `${name} label`,
        columnType: findIntegerType()
    }));
    const columns = columnNames.map((name, index) => new SimpleColumnModel({
        columnModelId: `col-${name}`, columnShareModelId: `share-${name}`, primaryKey: (index === 0), notNull: true
    }));
    const indexModel = new TableIndexModel({
        tableIndexModelId: 'index-email', physicalName: 'idx_users_email',
        indexColumnModels: [new IndexColumnModel({ columnModelId: 'col-email' })]
    });
    const tableModel = new TableModel({
        tableModelId: 'table-users', physicalName: 'users', logicalName: 'Users',
        columnEntries: columnNames.map(name => {
            return { modelType: 'single', columnModelId: `col-${name}` };
        }) as ColumnEntry[],
        tableIndexModels: [indexModel]
    });
    const tableView = new TableViewModel({ tableModel, corner: { top: 0, left: 0 }, headerColor: TEST_COLORS });

    return ErdDocument.create({
        documentName: 'export-ddl-command', databaseSettingModel: DatabaseSettingModel.create('postgres'),
        erdSettingModel: ErdSettingModel.create('export-ddl-command').update({ tableDdlTemplates: [buildTemplate()] }),
        schemaConfig: DbSchemaConfig.create(),
        tableViewModels: [tableView], columnModels: columns, columnShareModels: shares
    });
};

const writeDocument = (fileName: string, erdDocument: ErdDocument): string => {
    const filePath = path.join(workDirectory, fileName);
    fs.writeFileSync(filePath, JSON.stringify(erdDocument.toJSON(), null, 4));
    return filePath;
};

describe('DdlExport', () => {
    test('prints CREATE TABLE, CREATE INDEX and comments to stdout by default', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath]);

        expect(result).toBe('ok');
        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE');
        expect(output).toContain('idx_users_email');
        expect(output).toContain('COMMENT ON');
    });

    test('--out writes the DDL to a file and prints a summary instead of the SQL itself', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());
        const outPath = path.join(workDirectory, 'schema.sql');

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath, '--out', outPath]);

        expect(result).toBe('ok');
        expect(fs.readFileSync(outPath, 'utf-8')).toContain('CREATE TABLE');
        expect(logLines.join('\n')).toBe(`Wrote DDL to ${outPath}.`);
    });

    test('--no-index omits index statements', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath, '--no-index']);

        expect(result).toBe('ok');
        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE');
        expect(output).not.toContain('idx_users_email');
    });

    test('--no-comment omits comment statements', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath, '--no-comment']);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).not.toContain('COMMENT ON');
    });

    test('--no-table omits CREATE TABLE statements', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath, '--no-table']);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).not.toContain('CREATE TABLE');
    });

    test('prints the queries of DDL templates by default', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath]);

        expect(result).toBe('ok');
        expect(logLines.join('\n')).toContain("SELECT 'template_users';");
    });

    test('--no-template omits the queries of DDL templates', async () => {
        const documentPath = writeDocument('schema.erd', buildDocument());

        const result = await CommandRunner.execute(ddlExport, ['--file', documentPath, '--no-template']);

        expect(result).toBe('ok');
        const output = logLines.join('\n');
        expect(output).toContain('CREATE TABLE');
        expect(output).not.toContain('template_users');
    });

    test('a missing --file is an error', async () => {
        const result = await CommandRunner.execute(ddlExport, []);

        expect(result).toBe('error');
        expect(errorLines.join('\n')).toContain('Missing required option: --file <path.erd>');
    });

    test('a file that cannot be loaded is an error', async () => {
        const missingPath = path.join(workDirectory, 'missing.erd');

        const result = await CommandRunner.execute(ddlExport, ['--file', missingPath]);

        expect(result).toBe('error');
        expect(errorLines.join('\n')).toContain('Failed to load document');
    });

    test('the command is registered under the name export-ddl', () => {
        expect(CommandRunner.find('export-ddl')).toBe(ddlExport);
    });
});
