import ColorValue from '~/models/ColorValue';
import RelationModel from '~/models/database/RelationModel';
import RelationPair from '~/models/database/RelationPair';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableIndexModel, { IndexColumnModel } from '~/models/database/TableIndexModel';
import TableModel from '~/models/database/TableModel';
import TableUniqueKeysModel, { UniqueKeysColumnModel } from '~/models/database/TableUniqueKeysModel';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import LineViewModel from '~/models/LineViewModel';
import RelationViewModel from '~/models/RelationViewModel';
import TableViewModel from '~/models/TableViewModel';

const HEADER_COLOR = { background: ColorValue.WHITE, foreground: ColorValue.BLACK };

const initTableViewModel = (tableModel: TableModel): TableViewModel => {
    return new TableViewModel({
        tableModel,
        corner: { top: 0, left: 0 },
        headerColor: HEADER_COLOR
    });
};

describe('ErdDocument.updateTableViewWithColumns: removing columns', () => {
    const parentPk1 = new SimpleColumnModel({ columnModelId: 'parent-pk-1', columnShareModelId: '', primaryKey: true });
    const parentPk2 = new SimpleColumnModel({ columnModelId: 'parent-pk-2', columnShareModelId: '', primaryKey: true });
    const childFk1 = new SimpleColumnModel({ columnModelId: 'child-fk-1', columnShareModelId: '' });
    const childFk2 = new SimpleColumnModel({ columnModelId: 'child-fk-2', columnShareModelId: '' });
    const childOther = new SimpleColumnModel({ columnModelId: 'child-other', columnShareModelId: '' });

    const parentTableModel = new TableModel({
        tableModelId: 'table-parent',
        physicalName: 'parent_table',
        columnEntries: [
            { modelType: 'single', columnModelId: 'parent-pk-1' },
            { modelType: 'single', columnModelId: 'parent-pk-2' }
        ]
    });
    const childTableModel = new TableModel({
        tableModelId: 'table-child',
        physicalName: 'child_table',
        columnEntries: [
            { modelType: 'single', columnModelId: 'child-fk-1' },
            { modelType: 'single', columnModelId: 'child-fk-2' },
            { modelType: 'single', columnModelId: 'child-other' }
        ],
        uniqueKeysModels: [new TableUniqueKeysModel({
            tableUniqueKeysModelId: 'unique-1',
            uniqueKeysColumnModels: [
                new UniqueKeysColumnModel({ columnModelId: 'child-fk-1', sortOrderType: '' }),
                new UniqueKeysColumnModel({ columnModelId: 'child-other', sortOrderType: '' })
            ]
        })],
        tableIndexModels: [new TableIndexModel({
            tableIndexModelId: 'index-1',
            physicalName: 'idx_1',
            indexColumnModels: [new IndexColumnModel({ columnModelId: 'child-fk-1' })]
        })]
    });
    const relationModel = new RelationModel({
        relationModelId: 'relation-1',
        parentTableModelId: 'table-parent',
        childTableModelId: 'table-child',
        relationPairs: [
            new RelationPair({ parentColumnModelId: 'parent-pk-1', childColumnModelId: 'child-fk-1' }),
            new RelationPair({ parentColumnModelId: 'parent-pk-2', childColumnModelId: 'child-fk-2' })
        ]
    });

    const initDocument = (): ErdDocument => {
        return ErdDocument.create({
            documentName: 'test-document',
            erdSettingModel: ErdSettingModel.create('test-document'),
            databaseSettingModel: DatabaseSettingModel.create('postgres'),
            schemaConfig: DbSchemaConfig.create(),
            tableViewModels: [initTableViewModel(parentTableModel), initTableViewModel(childTableModel)],
            columnModels: [parentPk1, parentPk2, childFk1, childFk2, childOther],
            relationViewModels: [new RelationViewModel({ relationModel, lineViewModel: new LineViewModel({}) })]
        });
    };

    const removeChildColumns = (document: ErdDocument, removingColumnIds: string[]): ErdDocument => {
        const childTableView = document.findTableViewModel('table-child');
        if (childTableView == null) {
            throw new Error('child table not found');
        }

        const nextColumnEntries = childTableView.tableModel.columnEntries.filter(columnEntry => {
            return (columnEntry.modelType !== 'single') || (removingColumnIds.includes(columnEntry.columnModelId) === false);
        });
        const nextTableView = new TableViewModel({
            ...childTableView,
            tableModel: new TableModel({ ...childTableView.tableModel, columnEntries: nextColumnEntries })
        });

        return document.updateTableViewWithColumns(nextTableView, []);
    };

    test('子の FK カラムを1つ削除すると、複合キーのリレーションは削除される', () => {
        const nextDocument = removeChildColumns(initDocument(), ['child-fk-1']);

        expect(nextDocument.findRelationViewModel('relation-1')).toBeNull();
    });

    test('最後のペアの子カラムを削除すると、リレーションが削除される', () => {
        const nextDocument = removeChildColumns(initDocument(), ['child-fk-1', 'child-fk-2']);

        expect(nextDocument.findRelationViewModel('relation-1')).toBeNull();
    });

    test('削除したカラムは unique と index から除外される', () => {
        const nextDocument = removeChildColumns(initDocument(), ['child-fk-1']);

        const nextTableModel = nextDocument.findTableViewModel('table-child')?.tableModel;
        const uniqueColumnIds = nextTableModel?.uniqueKeysModels
            .flatMap(uniqueKeys => uniqueKeys.uniqueKeysColumnModels.map(column => column.columnModelId));
        expect(uniqueColumnIds).toEqual(['child-other']);
        // 唯一のカラムを失った index は丸ごと除去される
        expect(nextTableModel?.tableIndexModels).toHaveLength(0);
    });
});
