import { describe, expect, test } from 'vitest';

import { TableFilter } from '~/cli/commands/support/table-filter';
import { ExpandedTemplateSnapshot, SchemaSnapshot, TemplateSnapshot } from '~/models/schema/schema-snapshot';

const parseFilter = (patterns: readonly string[]): TableFilter => {
    const result = TableFilter.create(patterns);
    if (result.resultType !== 'parsed') {
        throw new Error(`unexpected invalid pattern in test setup: ${result.message}`);
    }

    return result.filter;
};

describe('TableFilter.parse', () => {
    test('an empty pattern list keeps every table', () => {
        const result = TableFilter.create([]);

        expect(result.resultType).toBe('parsed');
        if (result.resultType === 'parsed') {
            expect(result.filter.filterTables(toSnapshot(['user'])).tables.map(table => table.tableName)).toEqual(['user']);
        }
    });

    test('a table matching any pattern is excluded', () => {
        const result = TableFilter.create(['^flyway_schema_history$', '_backup_[0-9]{8}$']);

        expect(result.resultType).toBe('parsed');
        if (result.resultType === 'parsed') {
            const snapshot = toSnapshot(['flyway_schema_history', 'order_item_backup_20260701', 'user']);
            expect(result.filter.filterTables(snapshot).tables.map(table => table.tableName)).toEqual(['user']);
        }
    });

    test('an invalid regex pattern is rejected without throwing', () => {
        const result = TableFilter.create(['(unclosed']);

        expect(result.resultType).toBe('invalid');
    });
});

describe('TableFilter#filterTables / #ignoredTableNames', () => {
    const snapshot = toSnapshot(['user', 'flyway_schema_history']);

    test('filterTables removes tables the filter rejects', () => {
        const filter = parseFilter(['^flyway_schema_history$']);

        const filtered = filter.filterTables(snapshot);

        expect(filtered.tables.map(table => table.tableName)).toEqual(['user']);
    });

    test('ignoredTableNames reports exactly the tables the filter rejects', () => {
        const filter = parseFilter(['^flyway_schema_history$']);

        expect(filter.ignoredTableNames(snapshot)).toEqual(['flyway_schema_history']);
    });
});

describe('TableFilter: schema-qualified matching', () => {
    test('a pattern anchored to a schema excludes only that schema\'s table, not the same table name elsewhere', () => {
        const snapshot = toSnapshotWithSchemas([
            { schemaName: 'app', tableName: 'session' },
            { schemaName: 'audit', tableName: 'session' }
        ]);
        const filter = parseFilter(['^audit\\.']);

        const filtered = filter.filterTables(snapshot);

        expect(filtered.tables.map(table => `${table.schemaName}.${table.tableName}`)).toEqual(['app.session']);
    });

    test('a bare table-name pattern still matches regardless of schema', () => {
        const snapshot = toSnapshotWithSchemas([
            { schemaName: 'app', tableName: 'flyway_schema_history' },
            { schemaName: 'audit', tableName: 'flyway_schema_history' },
            { schemaName: 'app', tableName: 'user' }
        ]);
        const filter = parseFilter(['^flyway_schema_history$']);

        const filtered = filter.filterTables(snapshot);

        expect(filtered.tables.map(table => table.tableName)).toEqual(['user']);
    });

    test('ignoredTableNames reports the schema-qualified name', () => {
        const snapshot = toSnapshotWithSchemas([{ schemaName: 'audit', tableName: 'session' }]);
        const filter = parseFilter(['^audit\\.']);

        expect(filter.ignoredTableNames(snapshot)).toEqual(['audit.session']);
    });

    test('a schema-less table (mysql/mariadb) is unaffected by schema-qualified matching', () => {
        const snapshot = toSnapshot(['user']);
        const filter = parseFilter(['^audit\\.']);

        expect(filter.filterTables(snapshot).tables.map(table => table.tableName)).toEqual(['user']);
    });
});

describe('TableFilter#filterTemplates', () => {
    const toTemplate = (name: string, tableNames: readonly string[]): ExpandedTemplateSnapshot => {
        const tables = tableNames.map(tableName => { return { schemaName: '', tableName, query: `Q ${tableName};` }; });
        return { status: 'expanded', templateId: name, name, prologue: '', tables };
    };

    test('drops ignored tables and keeps templates left without tables', () => {
        const filter = parseFilter(['^flyway_schema_history$']);
        const templates = [toTemplate('mixed', ['user', 'flyway_schema_history']), toTemplate('only', ['flyway_schema_history'])];

        const filtered = filter.filterTemplates(templates);

        expect(filtered).toEqual([toTemplate('mixed', ['user']), toTemplate('only', [])]);
    });

    test('passes a template with an invalid pattern through', () => {
        const filter = parseFilter(['^flyway_schema_history$']);
        const template: TemplateSnapshot = { status: 'invalidPattern', templateId: 'broken', name: 'broken' };

        expect(filter.filterTemplates([template])).toEqual([template]);
    });

    test('matches schema-qualified patterns', () => {
        const filter = parseFilter(['^audit\\.']);
        const template = { ...toTemplate('t', []), tables: [
            { schemaName: 'audit', tableName: 'session', query: 'A;' },
            { schemaName: 'app', tableName: 'session', query: 'B;' }
        ] };

        const filtered = filter.filterTemplates([template]);

        expect(filtered).toEqual([{ ...template, tables: [template.tables[1]] }]);
    });
});

const toSnapshot = (tableNames: readonly string[]): SchemaSnapshot => {
    return toSnapshotWithSchemas(tableNames.map(tableName => { return { schemaName: '', tableName }; }));
};

const toSnapshotWithSchemas = (tables: readonly { schemaName: string, tableName: string }[]): SchemaSnapshot => {
    return {
        databaseType: 'mysql', schemaNames: [], warnings: [],
        tables: tables.map(({ schemaName, tableName }) => {
            return {
                schemaName, tableName, logicalName: '', comment: '', columns: [],
                primaryKeyColumnNames: [], uniqueKeys: [], indexes: [], foreignKeys: []
            };
        })
    };
};
