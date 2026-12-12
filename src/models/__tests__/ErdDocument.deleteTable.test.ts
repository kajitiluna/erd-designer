import ColorValue from '~/models/ColorValue';
import ColumnGroupModel from '~/models/database/ColumnGroupModel';
import RelationModel from '~/models/database/RelationModel';
import RelationPair from '~/models/database/RelationPair';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import TableModel from '~/models/database/TableModel';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DbSchemaConfig from '~/models/DbSchemaConfig';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import LineViewModel from '~/models/LineViewModel';
import MemoViewModel from '~/models/MemoViewModel';
import PerspectiveModel from '~/models/PerspectiveModel';
import RectangleViewModel from '~/models/RectangleViewModel';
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

const initRelationViewModel = (relationModel: RelationModel): RelationViewModel => {
    return new RelationViewModel({
        relationModel,
        lineViewModel: new LineViewModel({})
    });
};

const initTableModel = (tableModelId: string, columnModelId: string): TableModel => {
    return new TableModel({
        tableModelId,
        physicalName: tableModelId,
        columnEntries: [{ modelType: 'single', columnModelId }]
    });
};

const initRelationModel = (relationModelId: string, parentTableId: string, childTableId: string): RelationModel => {
    return new RelationModel({
        relationModelId,
        parentTableModelId: parentTableId,
        childTableModelId: childTableId,
        relationPairs: [new RelationPair({
            parentColumnModelId: `${parentTableId}-col`,
            childColumnModelId: `${childTableId}-col`
        })]
    });
};

describe('ErdDocument.deleteTable', () => {
    // A -> B (relation-ab)、C -> D (relation-cd)
    const tableIds = ['table-a', 'table-b', 'table-c', 'table-d'];
    const columnModels = tableIds.map(tableId => {
        return new SimpleColumnModel({ columnModelId: `${tableId}-col`, columnShareModelId: '' });
    });
    const tableModels = tableIds.map(tableId => initTableModel(tableId, `${tableId}-col`));
    const relationModels = [
        initRelationModel('relation-ab', 'table-a', 'table-b'),
        initRelationModel('relation-cd', 'table-c', 'table-d')
    ];

    const initDocument = (erdSettingModel: ErdSettingModel = ErdSettingModel.create('test-document')): ErdDocument => {
        return ErdDocument.create({
            documentName: 'test-document',
            erdSettingModel,
            databaseSettingModel: DatabaseSettingModel.create('postgres'),
            schemaConfig: DbSchemaConfig.create(),
            tableViewModels: tableModels.map(tableModel => initTableViewModel(tableModel)),
            columnGroupModels: [] as ColumnGroupModel[],
            columnModels,
            relationViewModels: relationModels.map(relationModel => initRelationViewModel(relationModel))
        });
    };

    test('親テーブルを削除すると、そのテーブルを親とするリレーションも削除される', () => {
        const nextDocument = initDocument().deleteTable('table-a');

        expect(nextDocument.findRelationViewModel('relation-ab')).toBeNull();
    });

    test('子テーブルを削除すると、そのテーブルを子とするリレーションも削除される', () => {
        const nextDocument = initDocument().deleteTable('table-b');

        expect(nextDocument.findRelationViewModel('relation-ab')).toBeNull();
    });

    test('削除したテーブルと関係のないリレーションは維持される', () => {
        const nextDocument = initDocument().deleteTable('table-a');

        expect(nextDocument.findRelationViewModel('relation-cd')).not.toBeNull();
    });

    test('削除したテーブルIDが perspective から取り除かれる', () => {
        const perspective = PerspectiveModel.create('p1')
            .updateContainId('table-a', 'add')
            .updateContainId('table-c', 'add');
        const erdSettingModel = ErdSettingModel.create('test-document').update({ perspectiveModels: [perspective] });
        const document = initDocument(erdSettingModel);

        const nextDocument = document.deleteTable('table-a');

        const nextPerspective = nextDocument.erdSettingModel.findPerspectiveModel(perspective.perspectiveId);
        expect(nextPerspective?.getContainIds()).toEqual(['table-c']);
    });

    test('削除したメモのIDが perspective から取り除かれる', () => {
        const memo = MemoViewModel.create(
            new RectangleViewModel({ positionX: 0, positionY: 0, width: 10, height: 10 }), HEADER_COLOR
        );
        const perspective = PerspectiveModel.create('p1')
            .updateContainId(memo.memoId, 'add')
            .updateContainId('table-c', 'add');
        const erdSettingModel = ErdSettingModel.create('test-document').update({ perspectiveModels: [perspective] });
        const document = initDocument(erdSettingModel).addMemo(memo);
        expect(document.erdSettingModel.findPerspectiveModel(perspective.perspectiveId)?.getContainIds())
            .toContain(memo.memoId);

        const nextDocument = document.deleteMemo(memo.memoId);

        const nextPerspective = nextDocument.erdSettingModel.findPerspectiveModel(perspective.perspectiveId);
        expect(nextPerspective?.getContainIds()).toEqual(['table-c']);
    });
});
