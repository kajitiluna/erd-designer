import { describe, expect, test } from 'vitest';

import { TemplateSnapshot } from '~/models/schema/schema-snapshot';
import TemplateMatcher from '~/models/schema/template-matcher';

const toTemplate = (
    templateId: string, tables: { schemaName?: string, tableName: string, query: string }[], prologue: string = ''
): TemplateSnapshot => {
    const resolved = tables.map(table => { return { schemaName: '', ...table }; });
    return { templateId, name: `name-${templateId}`, prologue, tables: resolved };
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
});
