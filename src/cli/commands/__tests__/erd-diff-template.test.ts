import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { erdDifference } from '~/cli/commands/erd-diff';
import CommandRunner from '~/cli/command-runner';
import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import ColumnEntry from '~/models/database/ColumnEntry';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableModel from '~/models/database/TableModel';
import { findDatabaseColumns } from '~/models/database/columns';
import { SchemaDifference } from '~/models/schema/schema-difference';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';
import TableViewModel from '~/models/TableViewModel';

let workDirectory: string;
let logLines: string[];
let errorLines: string[];
let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'erd-diff-template-'));
    logLines = [];
    errorLines = [];
    logSpy = vi.spyOn(console, 'log').mockImplementation((message: unknown) => {
        logLines.push(String(message));
    });
    errorSpy = vi.spyOn(console, 'error').mockImplementation((message: unknown) => {
        errorLines.push(String(message));
    });
});

afterEach(() => {
    fs.rmSync(workDirectory, { recursive: true, force: true });
    logSpy.mockRestore();
    errorSpy.mockRestore();
});

const TEST_COLORS = {
    background: new ColorValue({ red: 255, green: 255, blue: 255 }),
    foreground: new ColorValue({ red: 0, green: 0, blue: 0 })
};

const buildDocument = (tableNames: string[], templates: TableDdlTemplateModel[]): ErdDocument => {
    const columnType = findDatabaseColumns('mysql').find(candidate => candidate.name === 'int');
    if (columnType == null) {
        throw new Error('column type not found: int');
    }

    const share = new ColumnShareModel({
        columnShareModelId: 'share-id', physicalName: 'id', logicalName: 'id', columnType
    });
    const columnModels = tableNames.map(tableName => {
        return new SimpleColumnModel({
            columnModelId: `col-${tableName}`, columnShareModelId: 'share-id', physicalName: 'id'
        });
    });
    const tableViewModels = tableNames.map((tableName, index) => {
        const columnEntries = [{ modelType: 'single', columnModelId: `col-${tableName}` }] as ColumnEntry[];
        const tableModel = new TableModel({
            tableModelId: `table-${index}`, physicalName: tableName, schemaId: '', columnEntries
        });
        return new TableViewModel({ tableModel, corner: { top: index * 100, left: 0 }, headerColor: TEST_COLORS });
    });

    return ErdDocument.create({
        documentName: 'template-test',
        erdSettingModel: ErdSettingModel.create('template-test').update({ tableDdlTemplates: templates }),
        databaseSettingModel: DatabaseSettingModel.create('mysql'),
        schemaConfig: DbSchemaConfig.create({ schemas: [] }),
        tableViewModels,
        columnModels,
        columnShareModels: [share]
    });
};

const writeDocument = (fileName: string, erdDocument: ErdDocument): string => {
    const filePath = path.join(workDirectory, fileName);
    fs.writeFileSync(filePath, JSON.stringify(erdDocument.toJSON(), null, 4));
    return filePath;
};

type RunResult = { stdout: string, stderr: string };

const runErdDiff = async (current: ErdDocument, from: ErdDocument, extraArgs: string[] = []): Promise<RunResult> => {
    const currentPath = writeDocument('current.erd', current);
    const fromPath = writeDocument('from.erd', from);
    logLines.length = 0;
    errorLines.length = 0;

    await CommandRunner.execute(erdDifference, ['--file', currentPath, '--from', fromPath, ...extraArgs]);

    return { stdout: logLines.join('\n'), stderr: errorLines.join('\n') };
};

const runJson = async (current: ErdDocument, from: ErdDocument, extraArgs: string[] = []) => {
    const result = await runErdDiff(current, from, ['--format', 'json', ...extraArgs]);
    const parsed = JSON.parse(result.stdout) as { differences: SchemaDifference[], warnings: { category: string }[] };
    return { ...parsed, stderr: result.stderr };
};

const categoriesOf = (differences: SchemaDifference[]): string[] => {
    return differences.map(difference => difference.category);
};

const TABLES = ['users', 'orders'];

describe('erd-diff DDL template differences', () => {
    const base = TableDdlTemplateModel.create({
        name: 'audit', prologue: 'SET @a = 1;', tableQuery: 'ANALYZE TABLE ${table};'
    });

    test('reports nothing when templates are identical', async () => {
        const result = await runJson(buildDocument(TABLES, [base]), buildDocument(TABLES, [base]));

        expect(result.differences).toEqual([]);
    });

    test('added template is template.missing', async () => {
        const result = await runJson(buildDocument(TABLES, [base]), buildDocument(TABLES, []));

        expect(categoriesOf(result.differences)).toEqual(['template.missing']);
        expect(result.differences[0].targetName).toBe('audit');
    });

    test('removed template is template.unexpected', async () => {
        const result = await runJson(buildDocument(TABLES, []), buildDocument(TABLES, [base]));

        expect(categoriesOf(result.differences)).toEqual(['template.unexpected']);
    });

    test('query change is reported per table as template.table.query', async () => {
        const changed = base.update({ tableQuery: 'OPTIMIZE TABLE ${table};' });
        const result = await runJson(buildDocument(TABLES, [changed]), buildDocument(TABLES, [base]));

        expect(categoriesOf(result.differences)).toEqual(['template.table.query', 'template.table.query']);
        const first = result.differences[0];
        expect(first.expected).toEqual({ state: 'value', text: 'OPTIMIZE TABLE users;' });
        expect(first.actual).toEqual({ state: 'value', text: 'ANALYZE TABLE users;' });
    });

    test('table rename changes the expanded table set', async () => {
        const result = await runJson(
            buildDocument(['users', 'orders_v2'], [base]), buildDocument(TABLES, [base])
        );

        const categories = categoriesOf(result.differences);
        expect(categories).toContain('template.table.missing');
        expect(categories).toContain('template.table.unexpected');
        expect(categories).toContain('table.missing');
        expect(categories).toContain('table.unexpected');
    });

    test('prologue change is template.prologue', async () => {
        const changed = base.update({ prologue: 'SET @a = 2;' });
        const result = await runJson(buildDocument(TABLES, [changed]), buildDocument(TABLES, [base]));

        expect(categoriesOf(result.differences)).toEqual(['template.prologue']);
    });

    test('--no-template suppresses template differences', async () => {
        const result = await runJson(buildDocument(TABLES, [base]), buildDocument(TABLES, []), ['--no-template']);

        expect(result.differences).toEqual([]);
    });

    test('--ignore-table drops queries of ignored tables', async () => {
        const changed = base.update({ tableQuery: 'OPTIMIZE TABLE ${table};' });
        const result = await runJson(
            buildDocument(TABLES, [changed]), buildDocument(TABLES, [base]), ['--ignore-table', '^orders$']
        );

        expect(result.differences.map(difference => difference.tableName)).toEqual(['users']);
    });

    test('invalid pattern becomes a warning instead of a difference', async () => {
        const broken = TableDdlTemplateModel.create({ name: 'broken', tableNamePattern: '(', tableQuery: 'X;' });
        const result = await runJson(buildDocument(TABLES, [broken]), buildDocument(TABLES, []));

        expect(result.differences).toEqual([]);
        expect(result.warnings.map(warning => warning.category)).toEqual(['template.invalidPattern']);
        expect(result.stderr).toContain('broken');
    });

    test('a pattern invalid on only one side is not reported as an added or removed template', async () => {
        const broken = base.update({ tableNamePattern: '(' });

        const currentBroken = await runJson(buildDocument(TABLES, [broken]), buildDocument(TABLES, [base]));
        const fromBroken = await runJson(buildDocument(TABLES, [base]), buildDocument(TABLES, [broken]));

        [currentBroken, fromBroken].forEach(result => {
            expect(result.differences).toEqual([]);
            expect(result.warnings.map(warning => warning.category)).toEqual(['template.invalidPattern']);
        });
    });

    test('losing every target table is template.table.unexpected, not a removed template', async () => {
        const ordersOnly = base.update({ tableNamePattern: '^orders$' });
        const result = await runJson(buildDocument(['users'], [ordersOnly]), buildDocument(TABLES, [ordersOnly]));

        const categories = categoriesOf(result.differences);
        expect(categories).toContain('template.table.unexpected');
        expect(categories).not.toContain('template.unexpected');
    });

    test('a trailing newline alone is not a difference', async () => {
        const newlined = base.update({ prologue: 'SET @a = 1;\n', tableQuery: 'ANALYZE TABLE ${table};\n' });
        const result = await runJson(buildDocument(TABLES, [newlined]), buildDocument(TABLES, [base]));

        expect(result.differences).toEqual([]);
    });

    test('text output lists the template section and counts it in the summary', async () => {
        const result = await runErdDiff(buildDocument(TABLES, [base]), buildDocument(TABLES, []));

        expect(result.stdout).toContain('DDL templates\n  Added DDL template: `audit`');
        expect(result.stdout).toContain('1 DDL template difference(s)');
        expect(result.stdout).not.toContain('table(s) changed');
    });

    test('text summary does not count tables that only differ by added or removed tables as changed', async () => {
        const result = await runErdDiff(
            buildDocument(['users', 'orders_v2'], [base]), buildDocument(TABLES, [base])
        );

        expect(result.stdout).not.toContain('table(s) changed');
        expect(result.stdout).toContain('DDL template difference(s)');
        expect(result.stdout).toContain('added table(s)');
    });

    test('text output indents continuation lines of multi-line queries', async () => {
        const multiline = base.update({ prologue: 'SET @a = 1;\nSET @b = 2;' });
        const result = await runErdDiff(buildDocument(TABLES, [multiline]), buildDocument(TABLES, [base]));

        expect(result.stdout).toContain('before=`SET @a = 1;`, after=`SET @a = 1;\n  SET @b = 2;`');
    });

    test('markdown output joins lines with <br> and escapes pipes', async () => {
        const multiline = base.update({ tableQuery: 'SELECT 1 | 2;\nSELECT 3;' });
        const result = await runErdDiff(
            buildDocument(['users'], [multiline]), buildDocument(['users'], [base]), ['--format', 'markdown']
        );

        expect(result.stdout).toContain('`SELECT 1 &#124; 2;`<br>`SELECT 3;`');
        expect(result.stdout).toContain('DDL template query changed');
    });
});
