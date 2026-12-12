import { describe, test, expect } from 'vitest';

import { PropertyNotExistsError } from '~/models/exceptions';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';

describe('TableDdlTemplateModel', () => {
    test('create applies defaults and generates a unique id', () => {
        const first = TableDdlTemplateModel.create({ name: 'first' });
        const second = TableDdlTemplateModel.create({ name: 'second' });

        expect(first.templateId).not.toBe(second.templateId);
        expect(first.enabled).toBe(true);
        expect(first.tableNamePattern).toBe('');
        expect(first.columnNamePattern).toBe('');
        expect(first.prologue).toBe('');
        expect(first.tableQuery).toBe('');
    });

    test('toJSON and toObject round trip', () => {
        const original = TableDdlTemplateModel.create({
            name: 'trigger', enabled: false, tableNamePattern: '^t_', columnNamePattern: 'updated_at',
            prologue: 'CREATE FUNCTION f();', tableQuery: 'CREATE TRIGGER x ON ${table};'
        });

        const restored = TableDdlTemplateModel.toObject(JSON.parse(JSON.stringify(original.toJSON())));

        expect(restored.equals(original)).toBe(true);
    });

    test('toObject falls back to defaults when only templateId exists', () => {
        const restored = TableDdlTemplateModel.toObject({ templateId: 'id-1' });

        expect(restored.templateId).toBe('id-1');
        expect(restored.name).toBe('');
        expect(restored.enabled).toBe(true);
        expect(restored.tableNamePattern).toBe('');
        expect(restored.columnNamePattern).toBe('');
        expect(restored.prologue).toBe('');
        expect(restored.tableQuery).toBe('');
    });

    test('toObject throws when templateId is missing', () => {
        expect(() => TableDdlTemplateModel.toObject({ name: 'x' })).toThrow(PropertyNotExistsError);
    });

    test('update returns the same instance when nothing changes and keeps templateId otherwise', () => {
        const original = TableDdlTemplateModel.create({ name: 'a' });

        expect(original.update({})).toBe(original);

        const updated = original.update({ name: 'b', enabled: false });
        expect(updated.templateId).toBe(original.templateId);
        expect(updated.name).toBe('b');
        expect(updated.enabled).toBe(false);
        expect(updated.equals(original)).toBe(false);
    });

    test('compilePattern distinguishes empty, valid and invalid patterns', () => {
        const none = TableDdlTemplateModel.compilePattern('');
        const valid = TableDdlTemplateModel.compilePattern('^t_');
        const invalid = TableDdlTemplateModel.compilePattern('(');

        expect(none.status).toBe('none');
        expect(valid.status).toBe('valid');
        expect(invalid.status).toBe('invalid');
        if (invalid.status === 'invalid') {
            expect(invalid.message.length).toBeGreaterThan(0);
            expect(invalid.message).not.toContain('^(?:');
        }
    });

    test('compilePattern requires the whole name to match', () => {
        const dot = TableDdlTemplateModel.compilePattern('.hoge');
        const alternation = TableDdlTemplateModel.compilePattern('a|b');

        if ((dot.status !== 'valid') || (alternation.status !== 'valid')) {
            throw new Error('patterns must compile');
        }
        expect(dot.regex.test('ahoge')).toBe(true);
        expect(dot.regex.test('aahoge')).toBe(false);
        expect(alternation.regex.test('a')).toBe(true);
        expect(alternation.regex.test('b')).toBe(true);
        expect(alternation.regex.test('ab')).toBe(false);
    });
});
