import ColorValue from '~/models/ColorValue';
import DatabaseSettingModel from '~/models/DatabaseSettingModel';
import DisplayColumnStyle from '~/models/DisplayColumnStyle';
import ErdDocument from '~/models/ErdDocument';
import ErdSettingModel from '~/models/ErdSettingModel';
import LabelViewModel from '~/models/LabelViewModel';
import LineViewModel from '~/models/LineViewModel';
import MemoViewModel from '~/models/MemoViewModel';
import RectangleViewModel from '~/models/RectangleViewModel';
import RelationViewModel from '~/models/RelationViewModel';
import TableViewModel from '~/models/TableViewModel';
import { findDatabaseColumns } from '~/models/database/columns';
import ColumnShareModel from '~/models/database/ColumnShareModel';
import RelationModel from '~/models/database/RelationModel';
import RelationPair from '~/models/database/RelationPair';
import SimpleColumnModel from '~/models/database/SimpleColumnModel';
import StructColumnModel from '~/models/database/StructColumnModel';
import StructColumnShareModel from '~/models/database/StructColumnShareModel';
import TableIndexModel, { IndexColumnModel } from '~/models/database/TableIndexModel';
import TableModel from '~/models/database/TableModel';
import TableUniqueKeysModel, { UniqueKeysColumnModel } from '~/models/database/TableUniqueKeysModel';

// users (親) と orders (子) の 1 リレーション。orders.user_id は PK かつ FK、orders.ordered_at は時間帯付き型を持つ
const findColumnType = (baseQuery: string) => {
    const columnType = findDatabaseColumns('postgres').find(candidate => candidate.baseQuery === baseQuery);
    if (columnType == null) {
        throw new Error(`column type not found: ${baseQuery}`);
    }
    return columnType;
};

const columnShareModels = [
    new ColumnShareModel({
        columnShareModelId: 'share-user-id', physicalName: 'user_id', logicalName: 'User ID',
        columnType: findColumnType('BIGINT'), description: 'user identifier'
    }),
    new ColumnShareModel({
        columnShareModelId: 'share-email', physicalName: 'email', logicalName: 'Email',
        columnType: findColumnType('TEXT')
    }),
    new ColumnShareModel({
        columnShareModelId: 'share-ordered-at', physicalName: 'ordered_at', logicalName: 'Ordered at',
        columnType: findColumnType('TIME WITH TIME ZONE')
    }),
    new ColumnShareModel({
        columnShareModelId: 'share-city', physicalName: 'city', logicalName: 'City',
        columnType: findColumnType('TEXT')
    })
];

const structShareModels = [
    new StructColumnShareModel({
        structShareModelId: 'struct-address', physicalName: 'address', logicalName: 'Address',
        columnEntries: [{ modelType: 'single', columnModelId: 'col-city' }], description: 'postal address'
    })
];

const columnModels = [
    new SimpleColumnModel({ columnModelId: 'col-users-id', columnShareModelId: 'share-user-id', primaryKey: true }),
    new SimpleColumnModel({
        columnModelId: 'col-users-email', columnShareModelId: 'share-email', notNull: true, unique: true
    }),
    new StructColumnModel({ columnModelId: 'col-users-address', structShareModelId: 'struct-address', notNull: true }),
    new SimpleColumnModel({ columnModelId: 'col-city', columnShareModelId: 'share-city' }),
    new SimpleColumnModel({ columnModelId: 'col-orders-user-id', columnShareModelId: 'share-user-id', primaryKey: true }),
    new SimpleColumnModel({ columnModelId: 'col-orders-ordered-at', columnShareModelId: 'share-ordered-at' })
];

export const usersTable = new TableModel({
    tableModelId: 'table-users', physicalName: 'users', logicalName: 'Users', description: 'registered users',
    columnEntries: [
        { modelType: 'single', columnModelId: 'col-users-id' },
        { modelType: 'single', columnModelId: 'col-users-email' },
        { modelType: 'single', columnModelId: 'col-users-address' }
    ],
    uniqueKeysModels: [new TableUniqueKeysModel({
        tableUniqueKeysModelId: 'unique-email', physicalName: 'uq_users_email',
        uniqueKeysColumnModels: [new UniqueKeysColumnModel({ columnModelId: 'col-users-email', sortOrderType: '' })]
    })],
    tableIndexModels: [
        new TableIndexModel({
            tableIndexModelId: 'index-id', physicalName: 'idx_users_id',
            indexColumnModels: [new IndexColumnModel({ columnModelId: 'col-users-id' })]
        }),
        new TableIndexModel({
            tableIndexModelId: 'index-email', physicalName: 'idx_users_email',
            indexColumnModels: [new IndexColumnModel({ columnModelId: 'col-users-email' })]
        })
    ]
});

export const ordersTable = new TableModel({
    tableModelId: 'table-orders', physicalName: 'orders', logicalName: 'Orders',
    columnEntries: [
        { modelType: 'single', columnModelId: 'col-orders-user-id' },
        { modelType: 'single', columnModelId: 'col-orders-ordered-at' }
    ]
});

export const TABLE_BACKGROUND = ColorValue.fromHex('#90CAF9');
export const LINE_COLOR = ColorValue.fromHex('#3F51B5');
export const LABEL_COLOR = ColorValue.fromHex('#7B1FA2');

const initTableView = (tableModel: TableModel): TableViewModel => {
    return new TableViewModel({
        tableModel, corner: { top: 0, left: 0 },
        headerColor: { background: TABLE_BACKGROUND, foreground: ColorValue.BLACK }
    });
};

export const relationView = new RelationViewModel({
    relationModel: new RelationModel({
        relationModelId: 'relation-user-orders', relationName: 'fk_orders_user',
        parentTableModelId: 'table-users', parentCardinality: '1',
        childTableModelId: 'table-orders', childCardinality: '0..N',
        relationPairs: [new RelationPair({
            parentColumnModelId: 'col-users-id', childColumnModelId: 'col-orders-user-id'
        })],
        onUpdateAction: 'CASCADE', onDeleteAction: 'SET NULL'
    }),
    lineViewModel: new LineViewModel({ color: LINE_COLOR }),
    labelViewModel: new LabelViewModel({ label: 'fk_orders_user', color: LABEL_COLOR })
});

export const initDisplayFixture = (displayColumnStyle: DisplayColumnStyle = DisplayColumnStyle.ALL): ErdDocument => {
    const memo = MemoViewModel.create(
        new RectangleViewModel({ positionX: 0, positionY: 0, width: 100, height: 100 }),
        { background: ColorValue.WHITE, foreground: ColorValue.BLACK }
    );

    return ErdDocument.create({
        documentName: 'display-fixture',
        erdSettingModel: ErdSettingModel.create('display-fixture').update({ displayColumnStyle }),
        databaseSettingModel: DatabaseSettingModel.create('postgres'),
        tableViewModels: [initTableView(usersTable), initTableView(ordersTable)],
        columnModels,
        columnShareModels,
        structShareModels,
        relationViewModels: [relationView],
        foregroundMemoViewModels: [memo]
    });
};
