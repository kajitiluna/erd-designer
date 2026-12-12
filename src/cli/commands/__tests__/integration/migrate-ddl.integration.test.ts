// migrate-ddl --dsn の実DB統合テスト(全 postgres / mysql / mariadb ターゲット)。
// (1) DDL テンプレートは実DBと照合しないため、警告とスクリプトヘッダの注記が出ること。
// (2) 空のDBに対して生成した CREATE スクリプトを実DBに適用すると、設計と実DBが一致する(db-diff の差分が 0)こと。
// 方言差: postgres はスキーマ修飾と CREATE SCHEMA・COMMENT ON が別文、mysql/mariadb は CREATE TABLE にコメントが埋め込まれる。
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { dbDifference } from '~/cli/commands/db-diff';
import { ddlMigration } from '~/cli/commands/migrate-ddl';
import { SchemaCommandResult } from '~/cli/commands/schema-command';
import CommandCapture, { CapturedRun } from '~/cli/commands/__tests__/integration/support/command-capture';
import { IntegrationDatabaseTargets } from '~/cli/commands/__tests__/integration/support/integration-database';
import IntegrationSandbox, { OpenedSandbox } from '~/cli/commands/__tests__/integration/support/integration-sandbox';
import TemplateDesignFixture from '~/cli/commands/__tests__/integration/support/template-design-fixture';
import ErdDocument from '~/models/ErdDocument';
import { SchemaDifference } from '~/models/schema/schema-difference';

const UNCOMPARED_WARN_LINE = 'warn: DDL templates are not compared with the database; only the queries for tables '
    + 'created by this script are emitted (1 template(s)).';
const HEADER_NOTE = '-- note   : DDL templates were not compared with the database. '
    + 'Only the queries for tables created by this script are emitted.';

const writeErdDocument = (workDirectory: string, erdDocument: ErdDocument): string => {
    const filePath = path.join(workDirectory, 'design.erd');
    fs.writeFileSync(filePath, JSON.stringify(erdDocument.toJSON(), null, 4));
    return filePath;
};

describe.each(IntegrationDatabaseTargets.selected())('migrate-ddl --dsn ($id)', target => {
    let workDirectory: string;
    let sandbox: OpenedSandbox;

    beforeEach(async () => {
        workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'migrate-ddl-'));
        sandbox = await IntegrationSandbox.open(target);
    }, 30_000);

    afterEach(async () => {
        await sandbox.close();
        fs.rmSync(workDirectory, { recursive: true, force: true });
    });

    const buildErdPath = (withTemplate: boolean): string => {
        const templates = withTemplate ? [TemplateDesignFixture.buildHarmlessTemplate()] : [];
        const erdDocument = TemplateDesignFixture.buildDocument(target.databaseType, sandbox.schemaName, templates);
        return writeErdDocument(workDirectory, erdDocument);
    };

    const runMigrateToStdout = async (erdPath: string, extraArgs: readonly string[] = []): Promise<CapturedRun> => {
        // postgres は設計のスキーマがDBに無くても --dsn だけで接続できる(CREATE SCHEMA がスクリプトに入る)。
        return CommandCapture.run(ddlMigration, ['--file', erdPath, '--dsn', sandbox.dsn, ...extraArgs]);
    };

    describe('DDL templates', () => {
        test('warns and notes in the header that templates were not compared', async () => {
            const captured = await runMigrateToStdout(buildErdPath(true));

            expect(captured.result).toBe('ok');
            expect(captured.warnLines).toContain(UNCOMPARED_WARN_LINE);
            expect(captured.stdout).toContain(HEADER_NOTE);
        });

        test('--no-template emits neither the warning nor the header note', async () => {
            const captured = await runMigrateToStdout(buildErdPath(true), ['--no-template']);

            expect(captured.result).toBe('ok');
            expect(captured.warnLines).toEqual([]);
            expect(captured.stdout).not.toContain(HEADER_NOTE);
        });

        test('a design without templates emits neither the warning nor the header note', async () => {
            const captured = await runMigrateToStdout(buildErdPath(false));

            expect(captured.warnLines).toEqual([]);
            expect(captured.stdout).not.toContain(HEADER_NOTE);
        });
    });

    describe('creating missing tables', () => {
        const generateScript = async (erdPath: string): Promise<string> => {
            const outPath = path.join(workDirectory, 'migration.sql');
            const captured = await runMigrateToStdout(erdPath, ['--out', outPath]);
            expect(captured.result).toBe('ok');
            return fs.readFileSync(outPath, 'utf-8');
        };

        const runDbDiffJson = async (
            erdPath: string
        ): Promise<{ result: SchemaCommandResult, differences: SchemaDifference[] }> => {
            const captured = await CommandCapture.run(
                dbDifference, ['--file', erdPath, '--dsn', sandbox.dsn, '--format', 'json']
            );
            const report = JSON.parse(captured.stdout) as { differences: SchemaDifference[] };
            return { result: captured.result, differences: report.differences };
        };

        test('the script creates the tables, indexes, foreign keys and comments for this dialect', async () => {
            const script = await generateScript(buildErdPath(true));

            expect(script).toContain('tpl_parent');
            expect(script).toContain('tpl_child');
            expect(script).toContain('idx_tpl_parent_code');
            expect(script).toContain('FOREIGN KEY');
            expect(script).toContain('Parent table');
            expect(script).toContain('Parent note');

            if (target.databaseType === 'postgres') {
                expect(script).toContain(`CREATE SCHEMA ${sandbox.schemaName}`);
                expect(script).toContain('COMMENT ON TABLE');
            } else {
                expect(script).not.toContain('CREATE SCHEMA');
                expect(script).not.toContain('COMMENT ON');
            }
        });

        test('applying the generated script makes db-diff report no differences', async () => {
            const erdPath = buildErdPath(true);
            const before = await runDbDiffJson(erdPath);
            expect(before.result).toBe('detected');
            expect(before.differences.length).toBeGreaterThan(0);

            const script = await generateScript(erdPath);
            await sandbox.executeScript(script);

            const after = await runDbDiffJson(erdPath);
            expect(after.result).toBe('ok');
            expect(after.differences).toEqual([]);
        });
    });
});
