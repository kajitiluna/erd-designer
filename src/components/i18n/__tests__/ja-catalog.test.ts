import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { formatter } from '@lingui/format-po';
import { describe, test, expect } from 'vitest';

const CATALOG_PATH = resolve(process.cwd(), 'src/locales/ja.po');

const loadMessages = async () => {
    const parseContext = { locale: 'ja', sourceLocale: 'en', filename: CATALOG_PATH };
    const catalog = await formatter().parse(readFileSync(CATALOG_PATH, 'utf-8'), parseContext);

    return Object.values(catalog).map(entry => {
        return { message: entry.message ?? '', translation: entry.translation ?? '' };
    });
};

// {tableName} のような埋め込み値と、<0>...</0> のような JSX 要素の目印
const findPlaceholders = (text: string): string[] => {
    return Array.from(text.matchAll(/\{\w+\}|<\/?\d+\/?>/g)).map(match => match[0]).sort();
};

describe('Japanese catalog', () => {
    test('every message is translated', async () => {
        const messages = await loadMessages();
        const untranslated = messages.filter(({ translation }) => (translation === ''));

        expect(messages.length).toBeGreaterThan(0);
        expect(untranslated).toEqual([]);
    });

    test('translations keep the placeholders of the source text', async () => {
        const messages = await loadMessages();
        const mismatched = messages.filter(({ message, translation }) => {
            return findPlaceholders(message).join() !== findPlaceholders(translation).join();
        });

        expect(mismatched).toEqual([]);
    });
});
