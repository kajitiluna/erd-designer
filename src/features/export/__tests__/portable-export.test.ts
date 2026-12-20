import { createElement } from 'react';
import { render } from '@testing-library/react';
import ViewportContext, { CanvasViewport } from '~/context/ViewportContext';
import EditModeContext from '~/context/EditModeContext';
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from '~/context/ErdDocumentsHolderContext';
import { SelectEntityContext } from '~/context/SelectEntityContext';
import ErdTableView from '~/features/canvas/ErdTableView';
import download from '~/components/file-downloader';
import { downloadSvg } from '~/features/export/svgExporter';
import { EditModeType } from '~/models/EditMode';
import SelectState from '~/models/SelectState';
import TableViewModel from '~/models/TableViewModel';
import DisplayColumnStyle from '~/models/DisplayColumnStyle';
import ColorValue from '~/models/ColorValue';
import { expandColumnRows } from '~/models/column-row-expansion';
import ErdDocument from '~/models/ErdDocument';
import TableModel from '~/models/database/TableModel';
import {
    initDisplayFixture, LABEL_COLOR, LINE_COLOR, ordersTable, relationView, TABLE_BACKGROUND, usersTable
} from '~/features/export/__tests__/displayFixture';
import { ErdPaletteResolver } from '~/components/ErdTheme';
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
            uniqueKeyNames: [null], indexNames: ['idx_users_id', null]
        });
        // U と NN は "(UNN)" の 1 つにまとめる
        expect(emailRow).toMatchObject({
            option: '(UNN)', keyKind: 'none', uniqueKeyNames: ['uq_users_email'], indexNames: [null, 'idx_users_email']
        });
    });

    test('struct rows show "(NN)" and empty markers, and their members are indented', () => {
        const erdDocument = initDisplayFixture();
        const [, , addressRow, cityRow] = toPortableRows(erdDocument, usersTable);

        expect(addressRow).toMatchObject({
            name: 'Address / address', option: '(NN)', keyKind: 'none', indentWidth: 0,
            description: 'postal address', uniqueKeyNames: [null], indexNames: [null, null]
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

describe('svgExporter key markers', () => {
    // 先頭列が STRUCT のテーブルでも、後続の単純列のユニークキー / インデックスのマークが出力される
    test('keeps the UNIQUE and INDEX marks when the first row is a STRUCT column', async () => {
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
        const erdDocument = baseDocument.updateTableMeta(structFirstView);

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
        const [, blob] = downloadMock.mock.calls[0];
        const svgContent = await readBlobText(blob as Blob);
        expect(svgContent).toContain('uq_users_email</title>+');
        expect(svgContent).toContain('idx_users_email</title>*');
    });
});
