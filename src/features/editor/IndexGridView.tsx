import { v4 as uuidV4 } from 'uuid';
import React from "react";
import {
    Button, Checkbox, DialogActions, DialogContent, DialogTitle, Divider,
    FormControl, FormControlLabel, InputLabel, MenuItem, Select, SelectChangeEvent, Stack, TableCell, TextField
} from "@mui/material";
import { Trans, useLingui } from "@lingui/react/macro";

import DraggableDialog from "~/components/DraggableDialog";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import ColumnModel from "~/models/database/ColumnModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import TableIndexModel, { IndexColumnModel } from "~/models/database/TableIndexModel";
import { ColumnShareModelStorageContext } from "~/context/ColumnShareModelStorageContext";
import useEditLocked from "~/context/useEditLocked";
import TableIndexSupport, { TableIndexOption, TableIndexType } from "~/models/database/TableIndexSupport";
import {
    ColumnWrapModel, initHandleChangePhysicalName, initHandleCloseDialog
} from "~/features/editor/support";
import ColumnShareModel from '~/models/database/ColumnShareModel';
import { overrideColumnName } from '~/models/database/support';
import { Database } from '~/models/database';
import { NullsOrderType, SortOrderType } from '~/models/database/ValueType';
import BaseGridView from '~/components/BaseGridView';
import ResizableTextField from "~/components/ResizableTextField";
import ColumnTransferPanel from '~/features/editor/ColumnTransferPanel';
import EditLockNotice from "~/features/editor/EditLockNotice";
import { initGridColumnHeaders } from '~/features/editor/view-support';

type IndexGridViewProps = {
    database: Database,
    columnWrapModels: ColumnWrapModel[],
    tableIndexModels: TableIndexModel[],
    isChildRelation: (columnModelId: string) => boolean,
    onUpdateTableIndexModels: (updateFunction: ((previous: TableIndexModel[]) => TableIndexModel[])) => void
};

const IndexGridView = ({
    database, columnWrapModels, tableIndexModels, isChildRelation, onUpdateTableIndexModels
}: IndexGridViewProps) => {
    const { t } = useLingui();

    const { columnShareStorage } = React.useContext(ColumnShareModelStorageContext);
    const isLocked = useEditLocked();
    const [onEditingModel, setEditingModel] = React.useState<TableIndexModel | null>(null);

    const columnModels: SimpleColumnModel[] = columnWrapModels.flatMap(model => {
        if (model.modelType === "single") {
            return [model.columnModel];
        }

        // struct はインデックス候補から除外する
        if (model.modelType === "struct") {
            return [];
        }

        // group 内の struct も除外する
        return model.columnModels.filter(ColumnModel.isSimpleColumn);
    });

    // 各インデックスに対する列順序のマッピングを計算
    const indexModelWithOrders = React.useMemo(() => {
        const existedColumnModelIds = new Set(columnModels.map(columnModel => columnModel.columnModelId));

        return tableIndexModels.map(tableIndexModel => {
            const columnIdToOrder = new Map<string, string>(tableIndexModel.indexColumnModels
                .filter(indexColumnModel => existedColumnModelIds.has(indexColumnModel.columnModelId))
                .map((indexColumnModel, index) => [indexColumnModel.columnModelId, `${index + 1}`])
            );

            return { indexModelId: tableIndexModel.tableIndexModelId, columnIdToOrder };
        });
    }, [columnModels, tableIndexModels]);

    // ヘッダ情報
    const { headerTitle, attributeHeaders }
        = initGridColumnHeaders(columnModels, columnShareStorage, isChildRelation);

    const records = indexModelWithOrders.map(indexModelWithOrder => {
        const { indexModelId, columnIdToOrder } = indexModelWithOrder;

        return {
            key: indexModelId,
            findAttribute: (columnModelId: string) => {
                return {
                    value: columnIdToOrder.get(columnModelId) || ""
                };
            }
        };
    });

    const doFindIndexModel = (indexModelId: string) =>
        tableIndexModels.find(model => (model.tableIndexModelId === indexModelId));

    const operations = {
        onAdd: () => {
            const newModel = new TableIndexModel({
                tableIndexModelId: uuidV4(),
                physicalName: "",
                indexColumnModels: [],
            });

            setEditingModel(newModel);
        },
        onEdit: (indexModelId: string) => {
            const indexModel = doFindIndexModel(indexModelId);
            if (indexModel == null) {
                console.warn(`TableIndexModel not found for tableIndexModelId: ${indexModelId}`);
                return;
            }

            setEditingModel(indexModel);
        },
        onRemove: (indexModelId: string) => {
            onUpdateTableIndexModels(previousModels =>
                previousModels.filter(model => (model.tableIndexModelId !== indexModelId))
            );
        }
    };

    return (
        <>
            <BaseGridView
                modelName={t`index`}
                readOnly={isLocked}
                headerTitle={headerTitle}
                attributeHeaders={attributeHeaders}
                records={records}
                operations={operations}
                onUpdateRecords={onUpdateTableIndexModels}
            />
            {(onEditingModel != null) && (
                <IndexEditDialog
                    isOpen={onEditingModel != null}
                    database={database}
                    tableIndexModel={onEditingModel}
                    columnModels={columnModels}
                    isChildRelation={isChildRelation}
                    onUpdateTableIndexModels={onUpdateTableIndexModels}
                    onClose={() => setEditingModel(null)}
                />)}
        </>
    );
};

type IndexEditDialogProps = {
    isOpen: boolean,
    database: Database,
    tableIndexModel: TableIndexModel,
    columnModels: SimpleColumnModel[],
    isChildRelation: (columnModelId: string) => boolean,
    onUpdateTableIndexModels: (updateFunction: ((previous: TableIndexModel[]) => TableIndexModel[])) => void,
    onClose: () => void
};

type IndexModelAttribute = {
    columnModelId: string,
    sortOrderType: SortOrderType,
    nullsOrderType: NullsOrderType
}

const IndexEditDialog = ({
    isOpen, database, tableIndexModel, columnModels,
    isChildRelation, onUpdateTableIndexModels, onClose
}: IndexEditDialogProps) => {
    const { t } = useLingui();
    const [indexOption, setIndexOption] = React.useState<TableIndexOption>(tableIndexModel.indexOption);
    const [indexType, setIndexType] = React.useState<TableIndexType>(tableIndexModel.indexType);
    const [clustered, setClustered] = React.useState<boolean>(tableIndexModel.clustered);
    const [physicalName, setPhysicalName] = React.useState<string>(tableIndexModel.physicalName);
    const [indexedColumns, setIndexedColumns] = React.useState<IndexModelAttribute[]>(
        tableIndexModel.indexColumnModels.filter(model =>
            columnModels.some(columnModel => (columnModel.columnModelId === model.columnModelId))
        )
    );
    const [description, setDescription] = React.useState<string>(tableIndexModel.description);
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const tableIndexSupport: TableIndexSupport = database.tableIndexSupport;

    const indexOptionPanel = (
        <Stack direction="row" spacing={2}>
            {tableIndexSupport.indexOptions.map(targetOption => (
                <FormControlLabel key={`index_option_${targetOption}`} label={targetOption} control={
                    <Checkbox checked={targetOption === indexOption} disabled={isLocked}
                        onChange={event => setIndexOption((event.target.checked ? targetOption : ""))} />
                } />
            ))}
            {tableIndexSupport.supportsClustered && (
                <FormControlLabel label="CLUSTERED" control={
                    <Checkbox checked={clustered} disabled={isLocked}
                        onChange={event => setClustered(event.target.checked)} />
                } />
            )}
        </Stack>
    );

    const handleChangeIndexType = (event: SelectChangeEvent) => {
        const nextIndexType = event.target.value as TableIndexType;
        setIndexType(nextIndexType);
    }
    const tableIndexForm = (tableIndexSupport.indexTypes.length > 0) ? (
        <FormControl fullWidth sx={{ flex: 1 }} disabled={isLocked}>
            <InputLabel id="index-type"><Trans>Index Type</Trans></InputLabel>
            <Select label={t`Index Type`} labelId="index-type"
                value={indexType} onChange={handleChangeIndexType}>
                <MenuItem value=""><Trans>(Default)</Trans></MenuItem>
                {tableIndexSupport.indexTypes.map(targetIndexType => (
                    <MenuItem key={`index_type/${targetIndexType}`}
                        value={targetIndexType}>{targetIndexType}</MenuItem>
                ))}
            </Select>
        </FormControl>
    ) : (<></>);

    const handleNewIndexedColumn = (columnModelId: string): IndexModelAttribute => {
        return {
            columnModelId: columnModelId,
            sortOrderType: "",
            nullsOrderType: ""
        };
    };

    // 入力欄が2つ並ぶ分だけ横幅が要るため、ダイアログの大きさと列幅もこの値で決める。
    const withNullsOrder = database.tableIndexSupport.nullsOrder;
    const handleRenderIndexedColumn = (
        arg: {
            indexedColumn: IndexModelAttribute,
            columnModel: SimpleColumnModel,
            columnShareModel: ColumnShareModel
        },
        arrayIndex: number
    ) => {
        const { indexedColumn, columnModel, columnShareModel } = arg;

        const columnModelId = columnModel.columnModelId;
        const columnName = overrideColumnName(columnModel, columnShareModel);
        const inChildRelation = isChildRelation(columnModelId);
        const orderCellStyle = withNullsOrder ? PAIRED_ORDER_CELL_STYLE : undefined;

        const handleChangeSortOrder = (event: SelectChangeEvent) => {
            const nextSortOrderType = event.target.value as SortOrderType;
            setIndexedColumns(previousColumns =>
                previousColumns.map(previous =>
                    (previous.columnModelId !== columnModelId) ? previous : {
                        columnModelId: previous.columnModelId,
                        sortOrderType: nextSortOrderType,
                        nullsOrderType: previous.nullsOrderType
                    }
                )
            );
        };
        const handleChangeNullsOrder = (event: SelectChangeEvent) => {
            const nextNullsOrderType = event.target.value as NullsOrderType;
            setIndexedColumns(previousColumns =>
                previousColumns.map(previous =>
                    (previous.columnModelId !== columnModelId) ? previous : {
                        columnModelId: previous.columnModelId,
                        sortOrderType: previous.sortOrderType,
                        nullsOrderType: nextNullsOrderType
                    }
                )
            );
        };

        return (
            <>
                <TableCell align="right" sx={{ width: 10 }}>{arrayIndex + 1}</TableCell>
                <TableCell>{columnName.physicalName}</TableCell>
                <TableCell>{columnShareModel.specifiedColumnType(inChildRelation)}</TableCell>
                <TableCell sx={orderCellStyle}>
                    <FormControl fullWidth size="small" disabled={isLocked}>
                        <InputLabel id={`sort-order-${columnModelId}`}><Trans>Sort Order</Trans></InputLabel>
                        <Select label={t`Sort order`} labelId={`sort-order-${columnModelId}`}
                            value={indexedColumn.sortOrderType} onChange={handleChangeSortOrder}>
                            <MenuItem value=""><Trans>(Default)</Trans></MenuItem>
                            <MenuItem value="ASC">ASC</MenuItem>
                            <MenuItem value="DESC">DESC</MenuItem>
                        </Select>
                    </FormControl>
                </TableCell>
                {withNullsOrder && <TableCell sx={orderCellStyle}>
                    <FormControl fullWidth size="small" disabled={isLocked}>
                        <InputLabel id={`nulls-order-${columnModelId}`}><Trans>Nulls Order</Trans></InputLabel>
                        <Select label={t`Null order`} labelId={`nulls-order-${columnModelId}`}
                            value={indexedColumn.nullsOrderType} onChange={handleChangeNullsOrder}>
                            <MenuItem value=""><Trans>(Default)</Trans></MenuItem>
                            <MenuItem value="FIRST">FIRST</MenuItem>
                            <MenuItem value="LAST">LAST</MenuItem>
                        </Select>
                    </FormControl>
                </TableCell>}
            </>
        );
    };

    const transferPanel = (
        <ColumnTransferPanel
            columnModels={columnModels}
            indexedColumns={indexedColumns}
            isChildRelation={isChildRelation}
            onNewIndexedColumn={handleNewIndexedColumn}
            onRenderIndexedColumn={handleRenderIndexedColumn}
            minIndexedListWidth={withNullsOrder ? PAIRED_ORDER_LIST_MIN_WIDTH : undefined}
            onUpdateIndexedColumns={setIndexedColumns} />
    );

    const editValueValidated = (physicalName.length > 0) && (indexedColumns.length > 0)
    const handleCompleted = () => {
        if (editValueValidated === false) {
            return;
        }

        const nextTableIndexModel = new TableIndexModel({
            tableIndexModelId: tableIndexModel.tableIndexModelId,
            physicalName: physicalName,
            indexColumnModels: indexedColumns.map(model => new IndexColumnModel({ ...model })),
            indexOption: indexOption,
            indexType: indexType,
            clustered: clustered,
            description: description
        });

        onUpdateTableIndexModels(previousModels => {
            let hasChanged = false;
            const nextModels = previousModels.map(previous => {
                if (previous.tableIndexModelId !== tableIndexModel.tableIndexModelId) {
                    return previous;
                }

                hasChanged = true;
                return nextTableIndexModel;
            });

            return hasChanged ? nextModels : [...previousModels, nextTableIndexModel];
        });

        onClose();
    };

    return (
        <DraggableDialog layoutName="index-edit"
            fullWidth maxWidth={withNullsOrder ? "xl" : "lg"} sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle><Trans>Edit table index</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    {indexOptionPanel}
                    <Stack direction="row" spacing={2} sx={{ justifyContent: "center", alignItems: "center" }}>
                        <TextField id="physicalName" inputRef={autoFocusRef}
                            required fullWidth variant="outlined" sx={{ flex: 1 }}
                            label={t`Physical Name`} value={physicalName} disabled={isLocked}
                            onChange={initHandleChangePhysicalName(setPhysicalName)} />
                        {tableIndexForm}
                    </Stack>
                    {transferPanel}
                    <ResizableTextField id="description" variant="outlined" label={t`Description`}
                        rows={3} disabled={isLocked}
                        value={description} onChange={event => setDescription(event.target.value)} />
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={() => onClose()}><Trans>Cancel</Trans></Button>
                <Button variant="contained" disabled={isLocked || (editValueValidated === false)}
                    onClick={handleCompleted}>OK</Button>
            </DialogActions>
        </DraggableDialog>
    );
};

// Sort Order と Nulls Order が並ぶと、列幅の等分では入力欄の名前が途中で切れるため、全体が読める幅を確保する。
const PAIRED_ORDER_CELL_STYLE = { width: "136px", paddingLeft: "4px", paddingRight: "4px" } as const;
// 入力欄の幅を固定する分、物理名とデータ型が読めなくなるまで狭まらないように下限を設ける。
const PAIRED_ORDER_LIST_MIN_WIDTH = 560;

export default IndexGridView;