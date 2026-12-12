import IntegrationDdl from "~/cli/commands/__tests__/integration/support/integration-ddl";
import { IntegrationDatabaseTarget, IntegrationDatabaseTargets } from "~/cli/commands/__tests__/integration/support/integration-database";

/**
 * Handles the per-test disposable schema (postgres) or database (mysql, mariadb), hiding the dialect differences.
 */
type IntegrationSandbox = {

    /** Prepares a disposable schema or database. The postgres schema is not created; the DDL or the command creates it. */
    open: (target: IntegrationDatabaseTarget) => Promise<OpenedSandbox>;
};

export type OpenedSandbox = {

    /** DSN to pass to commands. For mysql/mariadb it points to the disposable database. */
    dsn: string;

    /** The disposable schema name for postgres. Empty for mysql/mariadb, which have no schemas. */
    schemaName: string;

    /** Runs the statements in order. */
    execute: (statements: readonly string[]) => Promise<void>;

    /** Runs a whole multi-statement script. */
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
