import { createElement } from 'react';
import { screen } from '@testing-library/react';
import { afterEach, describe, test, expect, vi } from 'vitest';

import DisplayMessages from '~/components/i18n/DisplayMessages';
import { render } from '~/components/i18n/__tests__/render';
import ShortcutHelpPanel from '~/features/canvas/ShortcutHelpPanel';

describe('ShortcutHelpPanel', () => {
    afterEach(() => { DisplayMessages.activate('en'); });

    test('shows the text written in the source code in English', () => {
        render(createElement(ShortcutHelpPanel, { onClose: vi.fn() }));

        expect(screen.getByText('Keyboard shortcuts')).toBeInTheDocument();
        expect(screen.getByText('Create table')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Close keyboard shortcuts' })).toBeInTheDocument();
    });

    test('shows the translations in Japanese', () => {
        DisplayMessages.activate('ja');
        render(createElement(ShortcutHelpPanel, { onClose: vi.fn() }));

        expect(screen.getByText('キーボードショートカット')).toBeInTheDocument();
        expect(screen.getByText('テーブルを作成')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'キーボードショートカットを閉じる' })).toBeInTheDocument();
        expect(screen.queryByText('Create table')).not.toBeInTheDocument();
    });
});
