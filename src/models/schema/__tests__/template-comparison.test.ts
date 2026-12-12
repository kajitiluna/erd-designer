import { describe, expect, test } from 'vitest';

import { SchemaCompareScope, TemplateSnapshot } from '~/models/schema/schema-snapshot';
import TemplateComparison from '~/models/schema/template-comparison';

const FULL_SCOPE: SchemaCompareScope = {
    withIndex: true, withForeignKey: true, withComment: true, withSchema: true, withLogicalName: true,
    withTableTemplate: true, commentStyle: 'with_description'
};

const toTemplate = (
    templateId: string, tables: { schemaName?: string, tableName: string, query: string }[], prologue: string = ''
): TemplateSnapshot => {
    const resolved = tables.map(table => { return { schemaName: '', ...table }; });
    return { status: 'expanded', templateId, name: `name-${templateId}`, prologue, tables: resolved };
};

describe('TemplateComparison.compare', () => {
    test('reports no difference for identical expansions', () => {
        const templates = [toTemplate('a', [{ tableName: 't', query: 'Q' }], 'P')];

        expect(TemplateComparison.compare(templates, templates, FULL_SCOPE)).toEqual([]);
    });

    test('reports a template present only on the expected side as template.missing', () => {
        const differences = TemplateComparison.compare([toTemplate('a', [])], [], FULL_SCOPE);

        expect(differences).toEqual([{
            category: 'template.missing', schemaName: '', tableName: '', targetName: 'name-a',
            expected: { state: 'present' }, actual: { state: 'absent' }
        }]);
    });

    test('reports a template present only on the actual side as template.unexpected', () => {
        const differences = TemplateComparison.compare([], [toTemplate('a', [])], FULL_SCOPE);

        expect(differences).toEqual([{
            category: 'template.unexpected', schemaName: '', tableName: '', targetName: 'name-a',
            expected: { state: 'absent' }, actual: { state: 'present' }
        }]);
    });

    test('reports added, removed and changed table queries', () => {
        const expected = [toTemplate('a', [
            { schemaName: 's', tableName: 'added', query: 'Q1' }, { tableName: 'changed', query: 'new' }
        ])];
        const actual = [toTemplate('a', [
            { tableName: 'removed', query: 'Q2' }, { tableName: 'changed', query: 'old' }
        ])];

        const differences = TemplateComparison.compare(expected, actual, FULL_SCOPE);

        expect(differences).toEqual([
            {
                category: 'template.table.missing', schemaName: 's', tableName: 'added', targetName: 'name-a',
                expected: { state: 'value', text: 'Q1' }, actual: { state: 'absent' }
            },
            {
                category: 'template.table.unexpected', schemaName: '', tableName: 'removed', targetName: 'name-a',
                expected: { state: 'absent' }, actual: { state: 'value', text: 'Q2' }
            },
            {
                category: 'template.table.query', schemaName: '', tableName: 'changed', targetName: 'name-a',
                expected: { state: 'value', text: 'new' }, actual: { state: 'value', text: 'old' }
            }
        ]);
    });

    test('reports a prologue change only for a template present on both sides', () => {
        const differences = TemplateComparison.compare([toTemplate('a', [], 'P1')], [toTemplate('a', [], '')], FULL_SCOPE);

        expect(differences).toEqual([{
            category: 'template.prologue', schemaName: '', tableName: '', targetName: 'name-a',
            expected: { state: 'value', text: 'P1' }, actual: { state: 'blank' }
        }]);
    });

    test('withSchema=false ignores the schema name when matching tables', () => {
        const expected = [toTemplate('a', [{ schemaName: 'app', tableName: 't', query: 'Q' }])];
        const actual = [toTemplate('a', [{ schemaName: 'other', tableName: 't', query: 'Q' }])];

        const withSchema = TemplateComparison.compare(expected, actual, FULL_SCOPE);
        const withoutSchema = TemplateComparison.compare(expected, actual, { ...FULL_SCOPE, withSchema: false });

        expect(withSchema.map(difference => difference.category))
            .toEqual(['template.table.missing', 'template.table.unexpected']);
        expect(withoutSchema).toEqual([]);
    });
});
