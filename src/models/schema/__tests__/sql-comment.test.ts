import { describe, expect, test } from 'vitest';

import SqlComment from '~/models/schema/sql-comment';

describe('SqlComment', () => {
    test('line keeps multi-line text on one comment line', () => {
        expect(SqlComment.line('a\nb\r\nc')).toBe('-- a b c');
    });

    test('block splits comment delimiters in the text', () => {
        expect(SqlComment.block('x */ y /* z')).toBe('/* x * / y / * z */');
    });

    test('block closes only at its end even when delimiters overlap', () => {
        const comment = SqlComment.block('a*/*b');

        expect(comment.indexOf('*/')).toBe(comment.length - 2);
    });

    test('inline replaces a lone carriage return', () => {
        expect(SqlComment.inline('a\rb')).toBe('a b');
    });
});
