import { describe, expect, test } from 'vitest';

import { ExpandedTemplateSnapshot, TemplateSnapshot } from '~/models/schema/schema-snapshot';
import TemplateMatcher from '~/models/schema/template-matcher';

const toTemplate = (
    templateId: string, tables: { schemaName?: string, tableName: string, query: string }[], prologue: string = ''
): ExpandedTemplateSnapshot => {
    const resolved = tables.map(table => { return { schemaName: '', ...table }; });
    return { status: 'expanded', templateId, name: `name-${templateId}`, prologue, tables: resolved };
};

const toInvalidTemplate = (templateId: string): TemplateSnapshot => {
    return { status: 'invalidPattern', templateId, name: `name-${templateId}` };
};

describe('TemplateMatcher.match', () => {
    test('splits templates into pairs, missing (expected only) and unexpected (actual only)', () => {
        const expected = [toTemplate('a', []), toTemplate('b', [])];
        const actual = [toTemplate('b', []), toTemplate('c', [])];

        const result = TemplateMatcher.match(expected, actual, true);

        expect(result.pairs.map(pair => pair.expected.templateId)).toEqual(['b']);
        expect(result.missingExpected.map(template => template.templateId)).toEqual(['a']);
        expect(result.unexpectedActual.map(template => template.templateId)).toEqual(['c']);
    });

    test('classifies tables in a pair as added, removed or changed', () => {
        const expected = [toTemplate('a', [
            { tableName: 'kept', query: 'Q1' }, { tableName: 'added', query: 'Q2' }, { tableName: 'changed', query: 'new' }
        ])];
        const actual = [toTemplate('a', [
            { tableName: 'kept', query: 'Q1' }, { tableName: 'removed', query: 'Q3' }, { tableName: 'changed', query: 'old' }
        ])];

        const pair = TemplateMatcher.match(expected, actual, true).pairs[0];

        expect(pair.addedTables.map(table => table.tableName)).toEqual(['added']);
        expect(pair.removedTables.map(table => table.tableName)).toEqual(['removed']);
        expect(pair.changedTables).toEqual([{ schemaName: '', tableName: 'changed', expectedQuery: 'new', actualQuery: 'old' }]);
        expect(pair.prologueChanged).toBe(false);
    });

    test('reports a prologue change', () => {
        const pair = TemplateMatcher.match([toTemplate('a', [], 'P1')], [toTemplate('a', [], 'P2')], true).pairs[0];

        expect(pair.prologueChanged).toBe(true);
    });

    test('withSchema controls whether the schema name is part of the table key', () => {
        const expected = [toTemplate('a', [{ schemaName: 'app', tableName: 't', query: 'Q' }])];
        const actual = [toTemplate('a', [{ schemaName: 'other', tableName: 't', query: 'Q' }])];

        const withSchema = TemplateMatcher.match(expected, actual, true).pairs[0];
        const withoutSchema = TemplateMatcher.match(expected, actual, false).pairs[0];

        expect(withSchema.addedTables).toHaveLength(1);
        expect(withSchema.removedTables).toHaveLength(1);
        expect(withoutSchema.addedTables).toHaveLength(0);
        expect(withoutSchema.removedTables).toHaveLength(0);
        expect(withoutSchema.changedTables).toHaveLength(0);
    });

    test('a template invalid on either side is left out of every result', () => {
        const expected = [toInvalidTemplate('a'), toTemplate('b', []), toInvalidTemplate('c')];
        const actual = [toTemplate('a', []), toInvalidTemplate('b'), toInvalidTemplate('d')];

        const result = TemplateMatcher.match(expected, actual, true);

        expect(result).toEqual({ pairs: [], missingExpected: [], unexpectedActual: [] });
    });

    test('tables with the same name in different schemas are paired by schema and name', () => {
        const expected = [toTemplate('a', [
            { schemaName: 'app', tableName: 't', query: 'APP' }, { schemaName: 'audit', tableName: 't', query: 'AUDIT' }
        ])];
        const actual = [toTemplate('a', [
            { schemaName: 'audit', tableName: 't', query: 'AUDIT' }, { schemaName: 'app', tableName: 't', query: 'APP' }
        ])];

        [true, false].forEach(withSchema => {
            const pair = TemplateMatcher.match(expected, actual, withSchema).pairs[0];

            expect(pair.addedTables).toEqual([]);
            expect(pair.removedTables).toEqual([]);
            expect(pair.changedTables).toEqual([]);
        });
    });

    test('withSchema=false pairs each actual table only once', () => {
        const expected = [toTemplate('a', [
            { schemaName: 'app', tableName: 't', query: 'Q' }, { schemaName: 'audit', tableName: 't', query: 'Q' }
        ])];
        const actual = [toTemplate('a', [{ schemaName: 'other', tableName: 't', query: 'Q' }])];

        const pair = TemplateMatcher.match(expected, actual, false).pairs[0];

        expect(pair.addedTables.map(table => table.schemaName)).toEqual(['audit']);
        expect(pair.removedTables).toEqual([]);
    });

    test('withSchema=false reports a query change for a table moved to another schema', () => {
        const expected = [toTemplate('a', [{ schemaName: 'app', tableName: 't', query: 'ANALYZE app.t;' }])];
        const actual = [toTemplate('a', [{ schemaName: 'other', tableName: 't', query: 'ANALYZE other.t;' }])];

        const pair = TemplateMatcher.match(expected, actual, false).pairs[0];

        expect(pair.changedTables).toEqual([{
            schemaName: 'app', tableName: 't', expectedQuery: 'ANALYZE app.t;', actualQuery: 'ANALYZE other.t;'
        }]);
    });
});
