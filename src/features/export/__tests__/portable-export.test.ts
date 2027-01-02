import { createElement } from 'react';
import ViewportContext, { CanvasViewport } from '~/context/ViewportContext';
import EditModeContext from '~/context/EditModeContext';
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from '~/context/ErdDocumentsHolderContext';
import { SelectEntityContext } from '~/context/SelectEntityContext';
import ErdTableView from '~/features/canvas/ErdTableView';
import download from '~/components/file-downloader';
import { downloadHtml } from '~/features/export/htmlExporter';
import { downloadSvg } from '~/features/export/svgExporter';
import { EditModeType } from '~/models/EditMode';
import SelectState from '~/models/SelectState';
import TableViewModel from '~/models/TableViewModel';
import DisplayColumnStyle from '~/models/DisplayColumnStyle';
import DisplayMarkerStyle from '~/models/DisplayMarkerStyle';
import ColorValue from '~/models/ColorValue';
import { expandColumnRows } from '~/models/column-row-expansion';
import ErdDocument from '~/models/ErdDocument';
import TableModel from '~/models/database/TableModel';
import {
    initDisplayFixture, LABEL_COLOR, LINE_COLOR, ordersTable, relationView, TABLE_BACKGROUND, usersTable
} from '~/features/export/__tests__/displayFixture';
import { ErdPaletteResolver } from '~/components/ErdTheme';
import DisplayMessages from '~/components/i18n/DisplayMessages';
import { render } from '~/components/i18n/__tests__/render';
import PortableData from '~/features/export/portable-data';
import PortableTheme from '~/features/export/portable-theme';
import PortableViewer from '~/features/export/portable-viewer';

const toPortableRows = (erdDocument: ErdDocument, tableModel: TableModel) => {
    const allColumns = erdDocument.toAllColumnsWithStruct(tableModel);
    return expandColumnRows(erdDocument, allColumns)
        .map(row => PortableData.columnRow(erdDocument, tableModel, row));
};

vi.mock('~/components/file-downloader', () => { return { default: vi.fn() }; });

describe('PortableData', () => {
    test('resolves model colors for both themes', () => {
        const portableDocument = PortableData.of(initDisplayFixture());
        const [usersTable] = portableDocument.tables;
        const [relation] = portableDocument.relations;

        expect(usersTable.background).toEqual({ light: TABLE_BACKGROUND.toHex('light'), dark: TABLE_BACKGROUND.toHex('dark') });
        expect(usersTable.foreground).toEqual({ light: '#000000', dark: ColorValue.BLACK.toHex('dark') });
        expect(relation.line).toEqual({ light: LINE_COLOR.toHex('light'), dark: LINE_COLOR.toHex('dark') });
        expect(relation.label).toEqual({ light: LABEL_COLOR.toHex('light'), dark: LABEL_COLOR.toHex('dark') });
        expect(portableDocument.memos).toHaveLength(1);
    });

    test('tooltip rows list every column, and relations carry the paired column ids', () => {
        const portableDocument = PortableData.of(initDisplayFixture(DisplayColumnStyle.ONLY_PK));
        const [usersTable] = portableDocument.tables;
        const [relation] = portableDocument.relations;

        expect(usersTable.name).toBe('Users / users');
        expect(usersTable.description).toBe('registered users');
        expect(usersTable.rows.map(row => row.rowId)).toEqual([
            'col-users-id', 'col-users-email', 'col-users-address', 'col-users-address_col-city'
        ]);
        expect(relation.id).toBe(relationView.relationId);
        expect(relation.columnIds).toEqual(['col-users-id', 'col-orders-user-id']);
        expect(relation.summary.childCardinality).toBe('0..N');
    });

    test('simple column rows carry the option, key and marker values shown on the canvas', () => {
        const erdDocument = initDisplayFixture();
        const [idRow, emailRow] = toPortableRows(erdDocument, usersTable);

        expect(idRow).toMatchObject({
            rowId: 'col-users-id', name: 'User ID / user_id', columnType: 'BIGINT',
            option: '', keyKind: 'primary', description: 'user identifier', indentWidth: 0,
            uniqueKeys: [null], indexes: [{ keyName: 'idx_users_id', order: 1 }, null]
        });
        // U と NN は "(UNN)" の 1 つにまとめる
        expect(emailRow).toMatchObject({
            option: '(UNN)', keyKind: 'none',
            uniqueKeys: [{ keyName: 'uq_users_email', order: 1 }], indexes: [null, { keyName: 'idx_users_email', order: 1 }]
        });
    });

    test('struct rows show "(NN)" and empty markers, and their members are indented', () => {
        const erdDocument = initDisplayFixture();
        const [, , addressRow, cityRow] = toPortableRows(erdDocument, usersTable);

        expect(addressRow).toMatchObject({
            name: 'Address / address', option: '(NN)', keyKind: 'none', indentWidth: 0,
            description: 'postal address', uniqueKeys: [null], indexes: [null, null]
        });
        expect(cityRow).toMatchObject({ name: 'City / city', indentWidth: 10 });
    });

    test('a primary key in a child relation is primaryForeign, and TIME ZONE is shortened', () => {
        const erdDocument = initDisplayFixture();
        const [userIdRow, orderedAtRow] = toPortableRows(erdDocument, ordersTable);

        expect(userIdRow?.keyKind).toBe('primaryForeign');
        expect(orderedAtRow?.columnType).toBe('TIME WITH TZ');
    });

    test('relation summary resolves table names, column pairs, cardinality and reference actions', () => {
        const [relation] = PortableData.of(initDisplayFixture()).relations;

        expect(relation.summary).toEqual({
            relationName: 'fk_orders_user',
            parentTableName: 'Users / users',
            childTableName: 'Orders / orders',
            columnNamePairs: [{ parentColumnName: 'User ID / user_id', childColumnName: 'User ID / user_id' }],
            parentCardinality: '1',
            childCardinality: '0..N',
            onUpdateAction: 'CASCADE',
            onDeleteAction: 'SET NULL',
            relationType: 'real'
        });
    });

    test('a relation is left out when an end table no longer exists', () => {
        const erdDocument = initDisplayFixture().deleteTable('table-orders');

        expect(PortableData.of(erdDocument).relations).toHaveLength(0);
    });

    test('the tooltip is shown regardless of zoom only while some columns are hidden', () => {
        expect(PortableData.of(initDisplayFixture(DisplayColumnStyle.ALL)).tooltipAlways).toBe(false);
        expect(PortableData.of(initDisplayFixture(DisplayColumnStyle.PK_OR_FK)).tooltipAlways).toBe(true);
    });
});

describe('PortableTheme', () => {
    test('declares every palette token for light and, under the dark class, for dark', () => {
        const css = PortableTheme.css();
        const lightBlock = css.split('\n').find(line => line.startsWith(':root {')) ?? '';
        const darkBlock = css.split('\n').find(line => line.startsWith(':root.dark {')) ?? '';

        expect(lightBlock).toContain(`--mui-palette-erd-tableBody: ${ErdPaletteResolver.of('light').tableBody};`);
        expect(darkBlock).toContain(`--mui-palette-erd-tableBody: ${ErdPaletteResolver.of('dark').tableBody};`);
        expect(darkBlock).toContain(`--mui-palette-erd-lineMarker: ${ErdPaletteResolver.of('dark').lineMarker};`);
        expect(css).toContain(':root.dark .erd-themed { --erd-bg: var(--erd-bg-dark);');
    });

    test('relation strokes and markers are switched to variables, hit areas are left transparent', () => {
        const svgNamespace = 'http://www.w3.org/2000/svg';
        const group = document.createElementNS(svgNamespace, 'g');
        const drawnPath = document.createElementNS(svgNamespace, 'path');
        drawnPath.setAttribute('stroke', 'rgba(63, 81, 181, 1)');
        const hitPath = document.createElementNS(svgNamespace, 'path');
        hitPath.setAttribute('stroke', 'transparent');
        group.append(drawnPath, hitPath);

        const [relation] = PortableData.of(initDisplayFixture()).relations;
        PortableTheme.themeRelationGroup(group, relation);

        expect(group.classList.contains('erd-themed')).toBe(true);
        expect(group.style.getPropertyValue('--erd-line-dark')).toBe(LINE_COLOR.toHex('dark'));
        expect(drawnPath.style.stroke).toBe('var(--erd-line)');
        expect(hitPath.style.stroke).toBe('');

        const definitions = document.createElementNS(svgNamespace, 'defs');
        const marker = document.createElementNS(svgNamespace, 'marker');
        const circle = document.createElementNS(svgNamespace, 'circle');
        circle.setAttribute('fill', '#000000');
        marker.append(circle);
        definitions.append(marker);
        PortableTheme.themeMarkerDefinitions(definitions);

        expect(circle.style.fill).toBe('var(--mui-palette-erd-lineMarker)');
    });
});

describe('PortableViewer.runtimeScript', () => {
    test('the tooltip numbers the markers whatever style the document uses', () => {
        const baseDocument = initDisplayFixture();
        const hiddenSetting = baseDocument.erdSettingModel.update({ displayMarkerStyle: DisplayMarkerStyle.NONE });
        const [portableTable] = PortableData.of(baseDocument.updateErdSetting(hiddenSetting)).tables;

        const buildTooltip = new Function(
            'table', `${PortableViewer.runtimeScript()}; return erdBuildTableTooltip(table, false);`
        );
        const tooltipHtml = buildTooltip(portableTable);

        expect(tooltipHtml).toContain('title="uq_users_email">+<span class="erd-marker-number">1</span></span>');
        expect(tooltipHtml).toContain('title="idx_users_email">*<span class="erd-marker-number">1</span></span>');
    });
});

describe('PortableViewer.scriptJson', () => {
    test('neither closes a script element nor a CDATA section, and restores the same value', () => {
        const value = { name: '</script><b>]]>' };
        const json = PortableViewer.scriptJson(value);

        expect(json).not.toContain('</script>');
        expect(json).not.toContain(']]>');
        expect(JSON.parse(json)).toEqual(value);
    });
});

// jsdom の Blob は text() を持たないため FileReader で読む
const readBlobText = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => { resolve(String(reader.result)); };
        reader.onerror = () => { reject(reader.error); };
        reader.readAsText(blob);
    });
};

describe('svgExporter markers', () => {
    // 先頭列が STRUCT のテーブルでも、後続の単純列のユニークキー / インデックスのマークが出力される
    test.each([
        { markerStyle: DisplayMarkerStyle.MARK, uniqueKeyText: '+', indexText: '*' },
        { markerStyle: DisplayMarkerStyle.NUMBERED, uniqueKeyText: '+<tspan font-size="6.6">1</tspan>', indexText: '*<tspan font-size="6.6">1</tspan>' },
        { markerStyle: DisplayMarkerStyle.NONE, uniqueKeyText: null, indexText: null }
    ])('draws the marks in the $markerStyle.key style when the first row is a STRUCT column', async ({
        markerStyle, uniqueKeyText, indexText
    }) => {
        const structFirstTable = new TableModel({
            tableModelId: usersTable.tableModelId, physicalName: usersTable.physicalName,
            logicalName: usersTable.logicalName,
            columnEntries: [
                { modelType: 'single', columnModelId: 'col-users-address' },
                { modelType: 'single', columnModelId: 'col-users-email' }
            ],
            uniqueKeysModels: usersTable.uniqueKeysModels,
            tableIndexModels: usersTable.tableIndexModels
        });
        const baseDocument = initDisplayFixture();
        const baseView = baseDocument.getTableViewModels().find(view => view.tableId === usersTable.tableModelId);
        if (baseView == null) {
            throw new Error('fixture table view not found');
        }
        const structFirstView = new TableViewModel({
            tableModel: structFirstTable, corner: baseView.corner, headerColor: baseView.headerColor
        });
        const erdDocument = baseDocument.updateTableMeta(structFirstView)
            .updateErdSetting(baseDocument.erdSettingModel.update({ displayMarkerStyle: markerStyle }));

        const documentsHolder = new ErdDocumentsHolder([erdDocument], 0, vi.fn());
        const viewport = {
            isMounted: () => true,
            toPhysicalPosition: (position: { x: number, y: number }) => position,
            getLogicalPosition: () => { return { x: 0, y: 0 }; },
            ensureVisible: vi.fn()
        } as unknown as CanvasViewport;
        const tableElement = createElement(ErdTableView, {
            tableView: structFirstView, visible: true, onEditAction: vi.fn(), onDragAction: vi.fn()
        });
        const rendered = render(
            createElement(ErdDocumentsHolderContext.Provider, { value: documentsHolder },
                createElement(EditModeContext.Provider, { value: { editMode: EditModeType.SELECT, dispatchEditMode: vi.fn() } },
                    createElement(SelectEntityContext.Provider, { value: { selectState: SelectState.NONE, dispatchSelectAction: vi.fn() } },
                        createElement(ViewportContext.Provider, { value: { viewport, scaleState: { scale: 1, phase: 'idle' as const } } },
                            tableElement))))
        );

        downloadSvg(erdDocument, rendered.container);

        const downloadMock = vi.mocked(download);
        const [, blob] = downloadMock.mock.lastCall ?? [];
        const svgContent = await readBlobText(blob as Blob);
        if ((uniqueKeyText == null) || (indexText == null)) {
            expect(svgContent).not.toContain('uq_users_email</title>');
            expect(svgContent).not.toContain('idx_users_email</title>');
            return;
        }

        expect(svgContent).toContain(`uq_users_email</title>${uniqueKeyText}</text>`);
        expect(svgContent).toContain(`idx_users_email</title>${indexText}</text>`);
    });
});

describe('exported files in Japanese', () => {
    afterEach(() => { DisplayMessages.activate('en'); });

    test.each([
        { format: 'HTML', downloadFile: downloadHtml },
        { format: 'SVG', downloadFile: downloadSvg }
    ])('the $format toolbar and the viewer script carry the language at export time', async ({ downloadFile }) => {
        DisplayMessages.activate('ja');
        downloadFile(initDisplayFixture(), document.createElement('div'));

        const [, blob] = vi.mocked(download).mock.lastCall ?? [];
        const content = await readBlobText(blob as Blob);

        expect(content).toContain('Perspective:');
        expect(content).toContain('placeholder="テーブルを検索..."');
        expect(content).toContain('>テーマ: ダーク</option>');
        expect(content).toContain('"virtualRelation":"仮想（FK 制約なし）"');
        expect(content).not.toContain('Search tables...');
    });

    test('the relation card built in the exported file is translated', () => {
        DisplayMessages.activate('ja');
        const [relation] = PortableData.of(initDisplayFixture()).relations;
        const buildCard = new Function('relation', `${PortableViewer.runtimeScript()}; return erdBuildRelationCard(relation);`);

        expect(buildCard(relation)).toContain('>親 (1)</div>');
    });

    test('the dialogs built in the exported file are translated', () => {
        DisplayMessages.activate('ja');
        const { tables: [table], relations: [relation] } = PortableData.of(initDisplayFixture());
        const buildDialogs = new Function('table', 'relation', `${PortableViewer.runtimeScript()};
            return erdBuildTableDialog(table) + erdBuildRelationDialog(relation);`);
        const dialogs = buildDialogs(table, relation);

        expect(dialogs).toContain('aria-label="テーブル"');
        expect(dialogs).toContain('<th>物理名</th>');
        expect(dialogs).toContain('>親テーブル</div>');
        expect(dialogs).toContain('>閉じる</button>');
        expect(dialogs).not.toContain('undefined');
    });
});
