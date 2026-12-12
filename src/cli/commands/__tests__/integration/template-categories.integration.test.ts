// db-diff の DDL テンプレート関連の実DB統合テスト(全 postgres / mysql / mariadb ターゲット)。
// DDL テンプレートは実DBから展開結果を読み出せないため、db-diff は照合せず template.unverified 警告だけを出す。
// 実DBには設計と一致するテーブルを作っておき、差分0・終了コード正常の状態で警告の有無だけが変わることを確かめる。
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { dbDifference } from '~/cli/commands/db-diff';
import CommandCapture, { CapturedRun } from '~/cli/commands/__tests__/integration/support/command-capture';
import { IntegrationDatabaseTargets } from '~/cli/commands/__tests__/integration/support/integration-database';
import IntegrationSandbox, { OpenedSandbox } from '~/cli/commands/__tests__/integration/support/integration-sandbox';
import TemplateDesignFixture from '~/cli/commands/__tests__/integration/support/template-design-fixture';
import ErdDocument from '~/models/ErdDocument';
import { SchemaDifference } from '~/models/schema/schema-difference';
import { SchemaWarning } from '~/models/schema/schema-snapshot';

const UNVERIFIED_WARN_LINE = 'warn: DDL templates are not compared with the database (1 template(s) skipped).';

type DbDiffReport = { differences: SchemaDifference[], warnings: SchemaWarning[] };

type DbDiffRun = { captured: CapturedRun, report: DbDiffReport };

const writeErdDocument = (workDirectory: string, erdDocument: ErdDocument): string => {
    const filePath = path.join(workDirectory, 'design.erd');
    fs.writeFileSync(filePath, JSON.stringify(erdDocument.toJSON(), null, 4));
    return filePath;
};

const runDbDiff = async (
    workDirectory: string, erdDocument: ErdDocument, dsn: string, extraArgs: readonly string[] = []
): Promise<DbDiffRun> => {
    const erdPath = writeErdDocument(workDirectory, erdDocument);
    const captured = await CommandCapture.run(dbDifference, ['--file', erdPath, '--dsn', dsn, '--format', 'json', ...extraArgs]);
    const report = JSON.parse(captured.stdout) as DbDiffReport;

    return { captured, report };
};

const toUnverifiedWarnings = (report: DbDiffReport): SchemaWarning[] => {
    return report.warnings.filter(warning => (warning.category === 'template.unverified'));
};

describe.each(IntegrationDatabaseTargets.selected())('db-diff template.unverified ($id)', target => {
    let workDirectory: string;
    let sandbox: OpenedSandbox;

    beforeEach(async () => {
        workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'template-categories-'));
        sandbox = await IntegrationSandbox.open(target);
        await sandbox.execute(TemplateDesignFixture.buildMatchingStatements(target.databaseType, sandbox.schemaName));
    }, 30_000);

    afterEach(async () => {
        await sandbox.close();
        fs.rmSync(workDirectory, { recursive: true, force: true });
    });

    const buildDocument = (withTemplate: boolean): ErdDocument => {
        const templates = withTemplate ? [TemplateDesignFixture.buildHarmlessTemplate()] : [];
        return TemplateDesignFixture.buildDocument(target.databaseType, sandbox.schemaName, templates);
    };

    test('a design without templates reports no differences and no warnings', async () => {
        const run = await runDbDiff(workDirectory, buildDocument(false), sandbox.dsn);

        expect(run.report.differences).toEqual([]);
        expect(run.report.warnings).toEqual([]);
        expect(run.captured.errorLines).toEqual([]);
        expect(run.captured.result).toBe('ok');
    });

    test('a design with an enabled template adds template.unverified to the warnings', async () => {
        const run = await runDbDiff(workDirectory, buildDocument(true), sandbox.dsn);

        const unverified = toUnverifiedWarnings(run.report);
        expect(unverified).toHaveLength(1);
        expect(unverified[0].message).toBe('DDL templates are not compared with the database (1 template(s) skipped).');
        expect(run.report.differences).toEqual([]);
    });

    test('the unverified warning goes to stderr as a warn line', async () => {
        const run = await runDbDiff(workDirectory, buildDocument(true), sandbox.dsn);

        expect(run.captured.errorLines.join('\n')).toContain(UNVERIFIED_WARN_LINE);
    });

    test('the exit result is the same with and without templates', async () => {
        const withoutTemplate = await runDbDiff(workDirectory, buildDocument(false), sandbox.dsn);
        const withTemplate = await runDbDiff(workDirectory, buildDocument(true), sandbox.dsn);

        expect(withoutTemplate.captured.result).toBe('ok');
        expect(withTemplate.captured.result).toBe(withoutTemplate.captured.result);
    });

    test('--no-template suppresses the unverified warning', async () => {
        const run = await runDbDiff(workDirectory, buildDocument(true), sandbox.dsn, ['--no-template']);

        expect(toUnverifiedWarnings(run.report)).toEqual([]);
        expect(run.captured.errorLines).toEqual([]);
        expect(run.captured.result).toBe('ok');
    });

    test('a disabled template does not produce the warning', async () => {
        const disabledTemplate = TemplateDesignFixture.buildHarmlessTemplate().update({ enabled: false });
        const erdDocument = TemplateDesignFixture.buildDocument(target.databaseType, sandbox.schemaName, [disabledTemplate]);

        const run = await runDbDiff(workDirectory, erdDocument, sandbox.dsn);

        expect(toUnverifiedWarnings(run.report)).toEqual([]);
        expect(run.captured.errorLines).toEqual([]);
    });
});
