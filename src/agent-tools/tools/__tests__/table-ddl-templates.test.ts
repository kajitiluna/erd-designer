import { vi, describe, test, expect, beforeEach } from 'vitest';
import z from 'zod';

// vscode モジュールをモック（DocumentResource が依存）
vi.mock('vscode', () => ({}));

import { DocumentResource } from '~/agent-tools/DocumentResource';
import DocumentBudget from '~/agent-tools/DocumentBudget';
import { mcpRegisterTableDdlTemplate } from '~/agent-tools/tools/table-ddl-templates';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';

const TEST_DOC_ID = 'testdoc12345678';

type ToolCallback = (args: Record<string, unknown>) => Promise<unknown>;

type ToolJson = { structuredContent: Record<string, unknown> };

const createDocumentResource = () => {
    const erdDocument = ErdDocument.create({
        documentName: 'test',
        erdSettingModel: ErdSettingModel.create('test'),
        databaseSettingModel: DatabaseSettingModel.create('postgres'),
        schemaConfig: DbSchemaConfig.create(),
        tableViewModels: [],
    });
    const budget = new DocumentBudget({
        documentId: TEST_DOC_ID,
        uri: 'file:///test/test.erd',
        erdDocument,
        rectangles: new Map(),
    });
    const documentResource = {
        findById: vi.fn((id: string) => (id === TEST_DOC_ID ? budget : null)),
        notify: vi.fn(),
    } as unknown as DocumentResource;

    return documentResource;
};

const getToolCallback = (documentResource: DocumentResource, toolName: string): ToolCallback => {
    const config = mcpRegisterTableDdlTemplate(documentResource);
    const toolEntry = config.tools.find(tool => tool[0] === toolName);
    if (toolEntry == null) { throw new Error(`Tool "${toolName}" not found`); }
    return toolEntry[2] as ToolCallback;
};

describe('table-ddl-templates MCP tools', () => {
    let documentResource: DocumentResource;
    let latestDocument: ErdDocument;

    // notify の結果を次の findById に反映し、連続操作を再現する
    const trackUpdates = (resource: DocumentResource) => {
        vi.mocked(resource.notify).mockImplementation((documentId, document) => {
            latestDocument = document as ErdDocument;
            const budget = new DocumentBudget({
                documentId: documentId as string,
                uri: 'file:///test/test.erd',
                erdDocument: latestDocument,
                rectangles: new Map(),
            });
            vi.mocked(resource.findById).mockImplementation(
                (id: string) => (id === TEST_DOC_ID ? budget : undefined) as never);
        });
    };

    const call = async (toolName: string, args: Record<string, unknown>) => {
        const callback = getToolCallback(documentResource, toolName);
        return await callback({ documentId: TEST_DOC_ID, ...args });
    };

    const listNames = async (): Promise<string[]> => {
        const result = await call('list-ddl-templates', {}) as ToolJson;
        const items = result.structuredContent.items as { name: string }[];
        return items.map(item => item.name);
    };

    const addTemplate = async (name: string, extra: Record<string, unknown> = {}) => {
        const result = await call('add-ddl-template', { name, ...extra }) as ToolJson;
        return result.structuredContent as { templateId: string } & Record<string, unknown>;
    };

    beforeEach(() => {
        documentResource = createDocumentResource();
        trackUpdates(documentResource);
    });

    describe('input schema', () => {
        const inputSchemaOf = (toolName: string) => {
            const config = mcpRegisterTableDdlTemplate(documentResource);
            const toolEntry = config.tools.find(tool => tool[0] === toolName);
            if (toolEntry == null) { throw new Error(`Tool "${toolName}" not found`); }
            const toolConfig = toolEntry[1] as { inputSchema: z.ZodRawShape };
            return z.object(toolConfig.inputSchema);
        };

        test('add-ddl-template rejects a whitespace-only name and trims the name', () => {
            const schema = inputSchemaOf('add-ddl-template');

            expect(schema.safeParse({ documentId: TEST_DOC_ID, name: '   ' }).success).toBe(false);
            const parsed = schema.safeParse({ documentId: TEST_DOC_ID, name: '  audit  ' });
            expect(parsed.success && parsed.data.name).toBe('audit');
        });

        test('update-ddl-template rejects a whitespace-only name and trims the name', () => {
            const schema = inputSchemaOf('update-ddl-template');

            expect(schema.safeParse({ documentId: TEST_DOC_ID, templateId: 't', name: ' ' }).success).toBe(false);
            const parsed = schema.safeParse({ documentId: TEST_DOC_ID, templateId: 't', name: ' audit ' });
            expect(parsed.success && parsed.data.name).toBe('audit');
        });
    });

    describe('add-ddl-template', () => {
        test('既定値で作成され、末尾に追加される', async () => {
            const first = await addTemplate('first');
            await addTemplate('second');

            expect(first.enabled).toBe(true);
            expect(first.tableNamePattern).toBe('');
            expect(first.tableQuery).toBe('');
            expect(await listNames()).toEqual(['first', 'second']);
        });

        test('指定した項目が保存される', async () => {
            const created = await addTemplate('trigger', {
                enabled: false, tableNamePattern: '^t_', columnNamePattern: '^updated_at$',
                prologue: 'P', tableQuery: 'Q ${table}',
            });

            expect(created).toMatchObject({
                name: 'trigger', enabled: false, tableNamePattern: '^t_', columnNamePattern: '^updated_at$',
                prologue: 'P', tableQuery: 'Q ${table}',
            });
        });

        test('空文字のパターンは有効', async () => {
            const created = await addTemplate('empty', { tableNamePattern: '', columnNamePattern: '' });
            expect(created.tableNamePattern).toBe('');
        });

        test('不正な正規表現は拒否され、追加されない', async () => {
            await expect(call('add-ddl-template', { name: 'bad', tableNamePattern: '(' }))
                .rejects.toThrow(/tableNamePattern/);
            await expect(call('add-ddl-template', { name: 'bad', columnNamePattern: '[' }))
                .rejects.toThrow(/columnNamePattern/);
            expect(documentResource.notify).not.toHaveBeenCalled();
        });
    });

    describe('list-ddl-templates', () => {
        test('テンプレートがない場合は空配列', async () => {
            expect(await listNames()).toEqual([]);
        });

        test('enabled の状態が反映される', async () => {
            await addTemplate('on');
            await addTemplate('off', { enabled: false });

            const result = await call('list-ddl-templates', {}) as ToolJson;
            const items = result.structuredContent.items as { enabled: boolean }[];
            expect(items.map(item => item.enabled)).toEqual([true, false]);
        });
    });

    describe('update-ddl-template', () => {
        test('指定した項目だけが更新される', async () => {
            const created = await addTemplate('orig', { tableNamePattern: 'a', prologue: 'P', tableQuery: 'Q' });

            const result = await call('update-ddl-template', {
                templateId: created.templateId, name: 'renamed', enabled: false, prologue: '',
            }) as ToolJson;

            expect(result.structuredContent).toMatchObject({
                templateId: created.templateId, name: 'renamed', enabled: false,
                tableNamePattern: 'a', prologue: '', tableQuery: 'Q',
            });
        });

        test('不正な正規表現は拒否される', async () => {
            const created = await addTemplate('orig');
            vi.mocked(documentResource.notify).mockClear();

            await expect(call('update-ddl-template', { templateId: created.templateId, tableNamePattern: '(' }))
                .rejects.toThrow(/Invalid regular expression/);
            expect(documentResource.notify).not.toHaveBeenCalled();
        });

        test('存在しない templateId はエラー', async () => {
            await expect(call('update-ddl-template', { templateId: 'nope', name: 'x' }))
                .rejects.toThrow(/not found/);
        });
    });

    describe('delete-ddl-template', () => {
        test('削除後も残りの順序が保たれる', async () => {
            await addTemplate('a');
            const target = await addTemplate('b');
            await addTemplate('c');

            await call('delete-ddl-template', { templateId: target.templateId });

            expect(await listNames()).toEqual(['a', 'c']);
        });

        test('存在しない templateId はエラー', async () => {
            await expect(call('delete-ddl-template', { templateId: 'nope' })).rejects.toThrow(/not found/);
        });
    });

    describe('move-ddl-template', () => {
        test('先頭・末尾・中間へ移動できる', async () => {
            const first = await addTemplate('a');
            await addTemplate('b');
            const third = await addTemplate('c');

            await call('move-ddl-template', { templateId: third.templateId, toIndex: 0 });
            expect(await listNames()).toEqual(['c', 'a', 'b']);

            await call('move-ddl-template', { templateId: first.templateId, toIndex: 2 });
            expect(await listNames()).toEqual(['c', 'b', 'a']);

            await call('move-ddl-template', { templateId: first.templateId, toIndex: 1 });
            expect(await listNames()).toEqual(['c', 'a', 'b']);
        });

        test('範囲外の toIndex は拒否される', async () => {
            const first = await addTemplate('a');
            await addTemplate('b');

            await expect(call('move-ddl-template', { templateId: first.templateId, toIndex: 2 }))
                .rejects.toThrow(/out of range/);
            await expect(call('move-ddl-template', { templateId: first.templateId, toIndex: -1 }))
                .rejects.toThrow(/out of range/);
        });

        test('存在しない templateId はエラー', async () => {
            await expect(call('move-ddl-template', { templateId: 'nope', toIndex: 0 }))
                .rejects.toThrow(/not found/);
        });
    });
});
