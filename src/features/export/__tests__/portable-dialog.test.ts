import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import ErdDocument from '~/models/ErdDocument';
import TableViewModel from '~/models/TableViewModel';
import ColorValue from '~/models/ColorValue';
import ColumnGroupModel from '~/models/database/ColumnGroupModel';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import { DatabaseType } from '~/models/database/DatabaseType';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import StructColumnModel from '~/models/database/StructColumnModel';
import StructColumnShareModel from '~/models/database/StructColumnShareModel';
import TableIndexModel, { IndexColumnModel } from '~/models/database/TableIndexModel';
import TableModel from '~/models/database/TableModel';
import TableUniqueKeysModel, { UniqueKeysColumnModel } from '~/models/database/TableUniqueKeysModel';
import { findDatabaseColumns } from '~/models/database/columns';
import { initDisplayFixture } from '~/features/export/__tests__/displayFixture';
import PortableData, { PortableDocument } from '~/features/export/portable-data';
import PortableViewer from '~/features/export/portable-viewer';

// XML / HTML の特殊文字と、XML では表現できない制御文字を含む
const UNSAFE_TEXT = 'a < b && "c" > \u0001d ]]>';

const initDetailFixture = (databaseType: DatabaseType): ErdDocument => {
    const textType = findDatabaseColumns(databaseType).find(columnType => columnType.category === 'text');
    if (textType == null) {
        throw new Error('text column type not found');
    }

    const tableModel = new TableModel({
        tableModelId: 'table-items', physicalName: 'items', logicalName: 'Items', description: UNSAFE_TEXT,
        columnEntries: [
            { modelType: 'single', columnModelId: 'col-code' },
            { modelType: 'group', columnGroupId: 'group-audit' },
            { modelType: 'single', columnModelId: 'col-outer' },
            { modelType: 'single', columnModelId: 'col-missing-share' }
        ],
        uniqueKeysModels: [new TableUniqueKeysModel({
            tableUniqueKeysModelId: 'unique-1', physicalName: 'uq_items', description: UNSAFE_TEXT,
            uniqueKeysColumnModels: [
                new UniqueKeysColumnModel({ columnModelId: 'col-code', sortOrderType: 'DESC' }),
                new UniqueKeysColumnModel({ columnModelId: 'col-author', sortOrderType: '' }),
                new UniqueKeysColumnModel({ columnModelId: 'col-unknown', sortOrderType: '' })
            ]
        })],
        tableIndexModels: [new TableIndexModel({
            tableIndexModelId: 'index-1', physicalName: 'idx_items', indexOption: 'UNIQUE', indexType: 'BTREE',
            clustered: true,
            indexColumnModels: [new IndexColumnModel({
                columnModelId: 'col-code', sortOrderType: 'ASC', nullsOrderType: 'LAST'
            })]
        })],
        checkExpression: UNSAFE_TEXT, characterSet: 'utf8mb4', collate: 'utf8mb4_bin',
        definitionExpression: 'EXCLUDE x', optionExpression: 'ENGINE=InnoDB'
    });

    return ErdDocument.create({
        documentName: 'detail-fixture',
        databaseSettingModel: DatabaseSettingModel.create(databaseType),
        tableViewModels: [new TableViewModel({
            tableModel, corner: { top: 0, left: 0 },
            headerColor: { background: ColorValue.WHITE, foreground: ColorValue.BLACK }
        })],
        columnGroupModels: [new ColumnGroupModel({
            columnGroupId: 'group-audit', groupName: 'audit', columnModelIds: ['col-author']
        })],
        columnModels: [
            new SimpleColumnModel({
                columnModelId: 'col-code', columnShareModelId: 'share-code', physicalName: 'item_code',
                primaryKey: true, notNull: true, defaultValue: UNSAFE_TEXT
            }),
            new SimpleColumnModel({ columnModelId: 'col-author', columnShareModelId: 'share-author' }),
            new StructColumnModel({ columnModelId: 'col-outer', structShareModelId: 'struct-outer', notNull: true }),
            new StructColumnModel({ columnModelId: 'col-inner', structShareModelId: 'struct-inner' }),
            new SimpleColumnModel({ columnModelId: 'col-leaf', columnShareModelId: 'share-leaf' }),
            new SimpleColumnModel({ columnModelId: 'col-tail', columnShareModelId: 'share-leaf', physicalName: 'tail' }),
            new SimpleColumnModel({ columnModelId: 'col-missing-share', columnShareModelId: 'share-none' })
        ],
        columnShareModels: [
            new ColumnShareModel({
                columnShareModelId: 'share-code', physicalName: 'code', logicalName: 'Code', columnType: textType,
                precision: '20', description: UNSAFE_TEXT, checkExpression: '${this} <> \'\'',
                characterSet: 'ascii', collate: 'ascii_bin', optionExpression: 'INVISIBLE'
            }),
            new ColumnShareModel({
                columnShareModelId: 'share-author', physicalName: 'author', logicalName: 'Author', columnType: textType
            }),
            new ColumnShareModel({
                columnShareModelId: 'share-leaf', physicalName: 'leaf', logicalName: 'Leaf', columnType: textType
            })
        ],
        structShareModels: [
            new StructColumnShareModel({
                structShareModelId: 'struct-outer', physicalName: 'outer', logicalName: 'Outer', isArray: true,
                columnEntries: [
                    { modelType: 'single', columnModelId: 'col-inner' },
                    { modelType: 'single', columnModelId: 'col-tail' }
                ]
            }),
            new StructColumnShareModel({
                structShareModelId: 'struct-inner', physicalName: 'inner', logicalName: 'Inner',
                columnEntries: [{ modelType: 'single', columnModelId: 'col-leaf' }]
            })
        ]
    });
};

const findDetail = (databaseType: DatabaseType) => {
    return PortableData.of(initDetailFixture(databaseType)).tables[0].detail;
};

describe('PortableTable.detail', () => {
    test('carries table and column settings the canvas does not show', () => {
        const detail = findDetail('mysql');
        const [codeColumn] = detail.columns;

        expect(detail).toMatchObject({
            schemaName: null, checkExpression: UNSAFE_TEXT, characterSet: 'utf8mb4', collate: 'utf8mb4_bin',
            definitionExpression: 'EXCLUDE x', optionExpression: 'ENGINE=InnoDB'
        });
        expect(codeColumn).toMatchObject({
            kind: 'simple', defaultValue: UNSAFE_TEXT, checkExpression: '${this} <> \'\'',
            characterSet: 'ascii', collate: 'ascii_bin', optionExpression: 'INVISIBLE',
            names: { physicalName: 'item_code' }, overrideNames: { physicalName: 'item_code' },
            sharedNames: { physicalName: 'code' }
        });
    });

    test('lists group members as ordinary columns and leaves out columns whose shared definition is gone', () => {
        const detail = findDetail('mysql');
        const columns = detail.columns.map(column => {
            return [column.names.physicalName, column.nestCount];
        });

        expect(columns).toEqual([
            ['item_code', 0], ['author', 0],
            ['outer', 0], ['inner', 1], ['leaf', 2], ['tail', 1]
        ]);
        expect(JSON.stringify(detail)).not.toContain('audit');
    });

    test('keys list only existing columns, and items the database does not support are null', () => {
        const mysqlDetail = findDetail('mysql');
        const postgresDetail = findDetail('postgres');

        expect(mysqlDetail.uniqueKeys?.[0].columns).toMatchObject([
            { name: 'item_code', sortOrder: 'DESC', nullsOrder: null }, { name: 'author', sortOrder: '', nullsOrder: null }
        ]);
        expect(mysqlDetail.indexes?.[0].columns).toMatchObject([{ sortOrder: 'ASC', nullsOrder: null }]);
        // CLUSTERED は SQL Server だけが対応する
        expect(mysqlDetail.indexes?.[0].options).toEqual(['UNIQUE', 'BTREE']);

        expect(postgresDetail.uniqueKeys?.[0].columns[0].sortOrder).toBeNull();
        expect(postgresDetail.indexes?.[0].columns).toMatchObject([{ sortOrder: 'ASC', nullsOrder: 'LAST' }]);
        expect(postgresDetail).toMatchObject({ characterSet: null, collate: null });
        expect(findDetail('bigquery').indexes).toBeNull();
    });
});

type Dialogs = {
    isOpen: () => boolean,
    openTable: (tableId: string) => void,
    openRelation: (relationId: string) => void,
    handleKeydown: (event: KeyboardEvent) => void
};

const initDialogs = (portableDocument: PortableDocument) => {
    const layer = document.createElement('div');
    document.body.replaceChildren(layer);
    const initialize = new Function('env', `${PortableViewer.runtimeScript()}; return erdInitDialogs(env);`);
    const dialogs = initialize({ data: portableDocument, layer }) as Dialogs;
    const findTitles = () => {
        return Array.from(layer.querySelectorAll('.erd-dialog-title')).map(title => title.textContent);
    };
    const openRow = (index: number) => {
        const topDialog = layer.lastElementChild;
        topDialog?.querySelector(`[data-erd-column-index="${index}"] td`)
            ?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    };

    return { layer, dialogs, findTitles, openRow };
};

const pressEscape = (dialogs: Dialogs) => {
    dialogs.handleKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
};

describe('dialogs of the exported file', () => {
    test('column dialogs stack over the table dialog, and Escape closes only the front one', () => {
        const { dialogs, findTitles, openRow } = initDialogs(PortableData.of(initDetailFixture('bigquery')));

        dialogs.openTable('table-items');
        openRow(2);
        expect(findTitles()).toEqual(['Table', 'Struct Column']);

        // メンバー一覧の 0 行目は、さらに入れ子の STRUCT
        openRow(0);
        openRow(0);
        expect(findTitles()).toEqual(['Table', 'Struct Column', 'Struct Column', 'Column']);

        pressEscape(dialogs);
        expect(findTitles()).toEqual(['Table', 'Struct Column', 'Struct Column']);
        pressEscape(dialogs);
        pressEscape(dialogs);
        pressEscape(dialogs);
        expect(dialogs.isOpen()).toBe(false);
    });

    test('a struct dialog lists its own members only', () => {
        const { layer, dialogs, openRow } = initDialogs(PortableData.of(initDetailFixture('bigquery')));

        dialogs.openTable('table-items');
        openRow(2);
        openRow(0);
        const memberRows = layer.lastElementChild?.querySelectorAll('[data-erd-column-index]') ?? [];

        expect(Array.from(memberRows).map(row => row.querySelector('td')?.textContent)).toEqual(['leaf']);
    });

    test('a tab shows only its own panel, and the Close button closes the dialog', () => {
        const { layer, dialogs } = initDialogs(PortableData.of(initDetailFixture('mysql')));

        dialogs.openTable('table-items');
        layer.querySelector<HTMLElement>('[data-erd-tab="index"]')?.click();
        const shownPanels = Array.from(layer.querySelectorAll('[data-erd-panel]:not(.erd-dialog-hidden)'));

        expect(shownPanels.map(panel => panel.getAttribute('data-erd-panel'))).toEqual(['index']);
        expect(shownPanels[0].textContent).toContain('idx_items');

        layer.querySelector<HTMLElement>('.erd-dialog-close')?.click();
        expect(dialogs.isOpen()).toBe(false);
    });

    test('the type row keeps Precision and Scale even when the type takes neither', () => {
        const { layer, dialogs, openRow } = initDialogs(PortableData.of(initDetailFixture('bigquery')));

        dialogs.openTable('table-items');
        openRow(0);
        const typeRow = layer.lastElementChild?.querySelector('.erd-dialog-type');
        const labels = Array.from(typeRow?.querySelectorAll('.erd-dialog-label') ?? []).map(label => label.textContent);

        expect(labels).toEqual(['Column Type', 'Precision', 'Scale']);
        expect(typeRow?.querySelectorAll('.erd-dialog-unused')).toHaveLength(2);
        expect(typeRow?.textContent).toContain('isArray');
    });

    test('the relation dialog shows both ends and the reference actions', () => {
        const { layer, dialogs } = initDialogs(PortableData.of(initDisplayFixture()));

        dialogs.openRelation('relation-user-orders');

        expect(layer.textContent).toContain('fk_orders_user');
        expect(layer.textContent).toContain('Orders / orders');
        expect(layer.textContent).toContain('SET NULL');
    });

    // SVG 文書では断片が XML として解析されるため、整形式でないと開けない
    test.each(['mysql', 'postgres', 'ms_sqlserver', 'bigquery'] as const)(
        'dialog fragments are well-formed XML whatever the values contain (%s)', databaseType => {
            const build = new Function('data', `${PortableViewer.runtimeScript()};
                return data.tables.flatMap(table => [
                    erdBuildTableDialog(table),
                    ...table.detail.columns.map((column, index) =>
                        erdBuildColumnDialog(column, erdStructMembers(table.detail.columns, index)))
                ]).concat(data.relations.map(relation => erdBuildRelationDialog(relation)));`);
            const fragments = [initDetailFixture(databaseType), initDisplayFixture()]
                .flatMap(erdDocument => build(PortableData.of(erdDocument)) as string[]);

            const parser = new DOMParser();
            const errors = fragments.filter(fragment => {
                return parser.parseFromString(fragment, 'application/xml').querySelector('parsererror') != null;
            });
            expect(fragments.length).toBeGreaterThan(8);
            expect(errors).toEqual([]);
        }
    );
});
