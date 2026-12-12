import IntegrationDdl from "~/cli/commands/__tests__/integration/support/integration-ddl";
import { IntegrationDatabaseTarget, IntegrationDatabaseTargets } from "~/cli/commands/__tests__/integration/support/integration-database";

/**
 * テストごとに使い捨てるスキーマ(postgres)/データベース(mysql, mariadb)を、方言の差を隠して扱う。
 */
type IntegrationSandbox = {

    /** 使い捨てのスキーマ/データベースを用意する。postgres のスキーマは作らない(DDL 側で作るか、コマンドに作らせる)。 */
    open: (target: IntegrationDatabaseTarget) => Promise<OpenedSandbox>;
};

export type OpenedSandbox = {

    /** コマンドに渡す DSN。mysql/mariadb は使い捨てデータベースを指す。 */
    dsn: string;

    /** postgres は使い捨てスキーマ名。mysql/mariadb はスキーマを持たないため空文字。 */
    schemaName: string;

    /** 文を順に実行する。 */
    execute: (statements: readonly string[]) => Promise<void>;

    /** 複数文からなるスクリプト全文を実行する。 */
    executeScript: (script: string) => Promise<void>;
    close: () => Promise<void>;
};

const open = async (target: IntegrationDatabaseTarget): Promise<OpenedSandbox> => {
    const adminDsn = IntegrationDatabaseTargets.resolveDsn(target);
    if (target.databaseType === "postgres") {
        return openPostgres(adminDsn);
    }
    return openMySqlFamily(adminDsn);
};

const openPostgres = async (adminDsn: string): Promise<OpenedSandbox> => {
    const schemaName = IntegrationDdl.uniqueName("tpl_main");
    const client = await IntegrationDdl.postgres.connect(adminDsn);

    return {
        dsn: adminDsn,
        schemaName,
        execute: async statements => { await IntegrationDdl.postgres.execute(client, statements); },
        executeScript: async script => { await IntegrationDdl.postgres.executeScript(client, script); },
        close: async () => {
            await IntegrationDdl.postgres.dropSchema(client, schemaName);
            await client.end();
        }
    };
};

const openMySqlFamily = async (adminDsn: string): Promise<OpenedSandbox> => {
    const databaseName = IntegrationDdl.uniqueName("tpl_db");
    await IntegrationDdl.mysql.createDatabase(adminDsn, databaseName);
    const databaseDsn = IntegrationDdl.mysql.toDatabaseDsn(adminDsn, databaseName);
    const connection = await IntegrationDdl.mysql.connect(databaseDsn);

    return {
        dsn: databaseDsn,
        schemaName: "",
        execute: async statements => { await IntegrationDdl.mysql.execute(connection, statements); },
        executeScript: async script => { await IntegrationDdl.mysql.executeScript(databaseDsn, script); },
        close: async () => {
            await connection.end();
            await IntegrationDdl.mysql.dropDatabase(adminDsn, databaseName);
        }
    };
};

const IntegrationSandbox: IntegrationSandbox = { open } as const;

export default IntegrationSandbox;
