import { v4 as uuidV4 } from 'uuid';
import React from "react";
import {
    Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider,
    FormControlLabel, Paper, Stack, TableCell, TableHead, TableRow, TextField, Typography
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { Trans, useLingui } from "@lingui/react/macro";

import DraggableDialog from "~/components/DraggableDialog";
import EdgedIconButton from '~/components/EdgedIconButton';
import useAutoFocus from '~/components/keyboard/useAutoFocus';
import ResizableTextField from "~/components/ResizableTextField";
import { ColumnShareModelStorageContext } from "~/context/ColumnShareModelStorageContext";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import {
    toColumnWrapModels, initHandleChangeWithSyncPhysicalName,
    initHandleCloseDialog, ColumnWrapModel,
    validateNameColumnWraps,
    initializeValidateNonRecursive
} from "~/features/editor/support";
import ColumnViewTable from "~/features/editor/ColumnViewTable";
import { useOverrideNamePanel } from "~/features/editor/view-support";
import ColumnEntry from "~/models/database/ColumnEntry";
import ColumnModel from '~/models/database/ColumnModel';
import StructColumnModel from "~/models/database/StructColumnModel";
import StructColumnShareModel from "~/models/database/StructColumnShareModel";
import ColumnModelStorage from '~/models/ColumnModelStorage';
import ColumnShareModelStorage from "~/models/ColumnShareModelStorage";
import ErdDocument from "~/models/ErdDocument";
import { overrideColumnName } from '~/models/database/support';
import EditLockNotice from "~/features/editor/EditLockNotice";
import { useInitializeSearchDialog } from '~/features/editor/SearchContentDialog';

type StructColumnEditDialogProps = {
    isOpen: boolean;
    structColumn: StructColumnModel;
    structNestCount: number;
    ancestorStructShareIds: readonly string[];
    onUpdateWrapColumnModels: (updateFunction: (previous: ColumnWrapModel[]) => ColumnWrapModel[]) => void;
    onClose: () => void;
};

const StructColumnEditDialog = ({
    isOpen, structColumn, structNestCount, ancestorStructShareIds, onUpdateWrapColumnModels, onClose
}: StructColumnEditDialogProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);

    const { columnShareStorage, updateShareStorage, columnStorage, updateColumnStorage } =
        React.useContext(ColumnShareModelStorageContext);

    const erdDocument = documentsHolder.current();
    const structShare = columnShareStorage.findStructShare(structColumn.structShareModelId);

    const [checkedNotNull, setNotNull] = React.useState<boolean>(structColumn.notNull);
    const [structShareId, setStructShareId] = React.useState<string>(structColumn.structShareModelId);
    const [physicalName, setPhysicalName] = React.useState<string>(structShare ? structShare.physicalName : "");
    const [logicalName, setLogicalName] = React.useState<string>(structShare ? structShare.logicalName : "");
    const [isArray, setArray] = React.useState<boolean>(structShare ? structShare.isArray : false);
    const [columnWrapModels, setColumnWrapModels] = React.useState<ColumnWrapModel[]>(
        initColumnWrapModels(erdDocument, columnShareStorage, columnStorage, structColumn)
    );
    const [description, setDescription] = React.useState<string>(structShare ? structShare.description : "");
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();

    const validateNonRecursive = initializeValidateNonRecursive(erdDocument, columnShareStorage, columnStorage);

    // 自身を祖先に含める。配下の struct が同じ share を再び参照すれば、それが再帰の定義そのもの。
    // share 未確定 (新規作成中) は参照されようがないため除外する。
    const ancestorStructShareIdsWithSelf = (structShareId.length === 0)
        ? ancestorStructShareIds : [...ancestorStructShareIds, structShareId];

    const validStruct = (columnWraps: ColumnWrapModel[]) => {
        const isValidName = validateNameColumnWraps(columnWraps, erdDocument, columnShareStorage);
        if (isValidName === false) {
            return false;
        }

        return validateNonRecursive(columnWraps, ancestorStructShareIdsWithSelf)
    };

    const validatedValue = (physicalName.length > 0) && (logicalName.length > 0)
        && (columnWrapModels.length > 0) && validStruct(columnWrapModels);

    const handleCompleted = (overriddenName: { physical: string, logical: string }) => {
        if (validatedValue === false) {
            return;
        }

        const columnEntries: ColumnEntry[] = columnWrapModels.map(wrapModel => {
            if ((wrapModel.modelType === "single") || (wrapModel.modelType === "struct")) {
                return { modelType: "single", columnModelId: wrapModel.columnModel.columnModelId };
            }

            return { modelType: "group", columnGroupId: wrapModel.columnGroupModel.columnGroupId };
        });

        const updatedShare = new StructColumnShareModel({
            structShareModelId: structShareId ? structShareId : uuidV4(),
            physicalName: physicalName,
            logicalName: logicalName.trim(),
            columnEntries: columnEntries,
            isArray: isArray,
            description: description.trim()
        });

        const updatedColumn = new StructColumnModel({
            columnModelId: structColumn.columnModelId,
            structShareModelId: updatedShare.structShareModelId,
            physicalName: overriddenName.physical,
            logicalName: overriddenName.logical.trim(),
            notNull: checkedNotNull
        });

        onUpdateWrapColumnModels(previousColumns => {
            const previousColumnIds = new Set(previousColumns
                .flatMap(column => (column.modelType === "struct") ? [column.columnModel.columnModelId] : [])
            );

            // 新規の場合は追加
            if (previousColumnIds.has(updatedColumn.columnModelId) === false) {
                return [...previousColumns, { modelType: "struct", columnModel: updatedColumn }];
            }

            return previousColumns.map(previous =>
                (
                    (previous.modelType === "struct") &&
                    (previous.columnModel.columnModelId === updatedColumn.columnModelId)
                ) ? { modelType: "struct", columnModel: updatedColumn } : previous
            );
        });

        // このセッションで確定したメンバー ColumnModel を、テーブル編集完了時まで持ち越すため蓄積する。
        // (struct のメンバーは columnShareModelStorage には載らず、document の columnModelMap へ
        // 直接反映される必要があるため、テーブル側のアキュムレータに合流させる)
        updateColumnStorage(previous => {
            const nextColumns = columnWrapModels.flatMap(wrapModel => {
                return (wrapModel.modelType === "group") ? [] : [wrapModel.columnModel];
            });


            return previous.addColumn(nextColumns);
        });

        updateShareStorage(columnShareStorage.addStructShare(updatedShare));
        onClose();
    };

    const { overriddenPanel, overriddenName } = useOverrideNamePanel({
        physicalName: structColumn.physicalName,
        logicalName: structColumn.logicalName
    });

    const columnNamePanel = (
        <Stack direction="row" spacing={2}>
            <FormControlLabel label={t`Not Null`} sx={{ flex: 2 }} control={
                <Checkbox checked={checkedNotNull} disabled={isLocked}
                    onChange={event => setNotNull(event.target.checked)} />} />
            <Box sx={{ flex: 10 }} >{overriddenPanel}</Box>
        </Stack>
    );

    // 論理名が物理名と合致もしくは論理名が空の場合は、論理名に物理名の値を設定する
    const handleChangePhysicalName: ((event: React.ChangeEvent<HTMLInputElement>) => void)
        = initHandleChangeWithSyncPhysicalName({
            physicalName: physicalName, setPhysicalName: setPhysicalName,
            logicalName: logicalName, setLogicalName: setLogicalName
        });

    const structShareNamePanel = (
        <Stack direction="row" spacing={1}>
            <TextField inputRef={autoFocusRef} required fullWidth variant="outlined" sx={{ flex: 5 }}
                disabled={isLocked}
                label={t`Physical Name`} value={physicalName} onChange={handleChangePhysicalName} />
            {withLogicalName && (
                <TextField label={t`Logical Name`} required fullWidth variant="outlined" sx={{ flex: 5 }}
                    disabled={isLocked}
                    value={logicalName} onChange={event => setLogicalName(event.target.value)} />
            )}
            <FormControlLabel label={t`isArray`} sx={{ flex: 2 }} control={
                <Checkbox checked={isArray}
                    disabled={isLocked} onChange={event => setArray(event.target.checked)} />} />
        </Stack>
    );

    const associateStructColumn = (nextStruct: StructColumnShareModel) => {
        const nextColumnWraps = toColumnWrapModels(erdDocument, nextStruct, columnStorage)

        setStructShareId(nextStruct.structShareModelId);
        setPhysicalName(nextStruct.physicalName);
        setLogicalName(nextStruct.logicalName);
        setArray(nextStruct.isArray);
        setColumnWrapModels(nextColumnWraps);
        setDescription(nextStruct.description);
    };

    const attributePanel = (
        <Paper elevation={4} sx={{ p: 2 }}>
            <Stack direction="column" spacing={1}>
                <StructColumnModelPanel
                    structShareId={structShareId}
                    associateStructColumn={associateStructColumn}
                    unlinkColumnModel={() => setStructShareId("")} />
                {structShareNamePanel}
                <Box sx={{ width: "100%", display: "flex", flexDirection: "column", paddingTop: 2, paddingBottom: 2 }}>
                    <ColumnViewTable columnWrapModels={columnWrapModels} structNestCount={structNestCount + 1}
                        ancestorStructShareIds={ancestorStructShareIdsWithSelf}
                        availableColumnGroup={true} availableKeyConstraints={false}
                        isChildRelation={() => false} isEditableColumnType={() => true}
                        onUpdateColumnWrapModels={setColumnWrapModels} onUpdateCheckExpression={() => { }} />
                </Box>
                <ResizableTextField variant="outlined" label={t`Description`} rows={3} disabled={isLocked}
                    value={description} onChange={event => setDescription(event.target.value)} />
            </Stack>
        </Paper>
    );

    const handleCloseDialog = (event: React.MouseEvent) => {
        event.stopPropagation();
        onClose();
    };

    return (
        // struct は自身の中に struct を開けるため、同じ種類のダイアログが同時に複数生きる。
        // 深さを鍵に含めないと、子が親と同一の矩形を復元して親を覆い隠し、親を掴めなくする。
        <DraggableDialog layoutName={`struct-column-edit:${structNestCount}`}
            fullWidth maxWidth={withLogicalName ? "xl" : "lg"} sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
            onSubmitRequest={isLocked ? undefined : (() => handleCompleted(overriddenName))}>
            <DialogTitle><Trans>Edit struct column</Trans>{structNestCount > 0 ? ` (${structNestCount + 1})` : ""}</DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    {columnNamePanel}
                    {attributePanel}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={handleCloseDialog}><Trans>Cancel</Trans></Button>
                <Button variant="contained" disabled={isLocked || (validatedValue === false)}
                    onClick={() => handleCompleted(overriddenName)}>OK</Button>
            </DialogActions>
        </DraggableDialog>
    );
};

const initColumnWrapModels = (
    erdDocument: ErdDocument, columnShareStorage: ColumnShareModelStorage, columnStorage: ColumnModelStorage,
    columnStruct: StructColumnModel
): ColumnWrapModel[] => {
    const structShare = columnShareStorage.findStructShare(columnStruct.structShareModelId);
    if (structShare == null) {
        return [];
    }

    return toColumnWrapModels(erdDocument, structShare, columnStorage);
};

type StructColumnModelPanelProps = {
    structShareId: string;
    associateStructColumn: (nextStruct: StructColumnShareModel) => void;
    unlinkColumnModel: () => void;
};

const StructColumnModelPanel = ({
    structShareId, associateStructColumn, unlinkColumnModel
}: StructColumnModelPanelProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { columnShareStorage, columnStorage } = React.useContext(ColumnShareModelStorageContext);

    const [isOpenDialog, setOpenDialog] = React.useState<"search" | "unlink" | "">("");
    const autoFocusRef = useAutoFocus<HTMLButtonElement>(isOpenDialog === "unlink");
    const isLocked = useEditLocked();

    const erdDocument = documentsHolder.current();
    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();
    const handleFiltering = useInitFilteringHandler(erdDocument, columnShareStorage, columnStorage, withLogicalName);
    const initRecord = useInitRecordInitializer(erdDocument, columnShareStorage, columnStorage, withLogicalName);

    const tableHeader = React.useMemo(() => initSearchTableHeader(withLogicalName), [withLogicalName]);

    const searchDialog = useInitializeSearchDialog({
        dialogTitle: t`Search struct column model`,
        tableHeader: tableHeader,
        identity: toStructShareId,
        onFiltering: handleFiltering,
        initRecord: initRecord
    });

    const structShare = columnShareStorage.findStructShare(structShareId);

    const searchButton = (<>
        <EdgedIconButton withText
            tooltip={(structShare == null) ? t`Reuse existing struct` : t`Change`}
            disabled={isLocked || (columnShareStorage.getStructShareModels().length === 0)}
            onClick={() => { setOpenDialog("search") }}>
            <SearchIcon />
        </EdgedIconButton>
        {searchDialog({
            isOpen: (isOpenDialog === "search"),
            onCompleted: associateStructColumn,
            onClose: () => setOpenDialog("")
        })}
    </>);

    if (structShare == null) {
        return (
            <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                <Typography variant="body2"><Trans>New struct definition</Trans></Typography>
                {searchButton}
            </Stack>
        );
    }

    const handleOpenUnlinkDialog = (event: React.MouseEvent) => {
        event.stopPropagation();
        if (isLocked) {
            return;
        }

        setOpenDialog("unlink");
    };
    const handleCloseUnlinkDialog = (event: React.MouseEvent) => {
        event.stopPropagation();
        setOpenDialog("")
    };
    const handleCompletedUnlink = (event: React.MouseEvent) => {
        event.stopPropagation();

        unlinkColumnModel();
        setOpenDialog("");
    };

    const unlinkDialog = (
        <Dialog open={isOpenDialog === "unlink"} onClose={handleCloseUnlinkDialog}>
            <DialogTitle><Trans>Unlink column model?</Trans></DialogTitle>
            <DialogContent>
                <DialogContentText><Trans>Are you sure to unlink the struct column model ?</Trans></DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={handleCloseUnlinkDialog}><Trans>Cancel</Trans></Button>
                <Button variant="contained" color="warning" ref={autoFocusRef} disabled={isLocked}
                    onClick={handleCompletedUnlink}>
                    <Trans>Unlink</Trans>
                </Button>
            </DialogActions>
        </Dialog>
    );

    const associatedName = withLogicalName ? structShare.logicalName : structShare.physicalName;

    return (
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
            <Typography variant="body2"><Trans>Shared definition :</Trans></Typography>
            <Chip variant="outlined" color="primary" label={associatedName} disabled={isLocked}
                onDelete={handleOpenUnlinkDialog} />
            {searchButton}
            {unlinkDialog}
        </Stack>
    );
};

const initSearchTableHeader = (withLogicalName: boolean) => {
    return (
        <TableHead>
            <TableRow>
                <TableCell sx={{ width: "12px" }} align="center"></TableCell>
                <TableCell><Trans>Physical Struct Name</Trans></TableCell>
                {withLogicalName && (<TableCell><Trans>Logical Struct Name</Trans></TableCell>)}
                <TableCell><Trans>Physical Field Name</Trans></TableCell>
                {withLogicalName && (<TableCell><Trans>Logical Field Name</Trans></TableCell>)}
                <TableCell><Trans>Type</Trans></TableCell>
                <TableCell><Trans>Description</Trans></TableCell>
            </TableRow>
        </TableHead>
    );
};

const toStructShareId = (structShare: StructColumnShareModel) => structShare.structShareModelId;

const useInitFilteringHandler = (
    erdDocument: ErdDocument, columnShareStorage: ColumnShareModelStorage, columnStorage: ColumnModelStorage,
    withLogicalName: boolean
) => {
    const structShareModels = columnShareStorage.getStructShareModels();

    const initSearchEntry = React.useCallback((columnId: string) => {
        const column = columnStorage.findColumn(columnId) || erdDocument.findColumnModel(columnId);
        if (column == null) {
            return [];
        }

        if (ColumnModel.isStructColumn(column)) {
            const structShare = columnShareStorage.findStructShare(column.structShareModelId);
            if (structShare == null) {
                return [];
            }

            const overrideName = overrideColumnName(column, structShare);
            return [{
                physicalName: overrideName.physicalName,
                logicalName: overrideName.logicalName,
                columnType: structShare.simpleColumnType(),
                description: structShare.description
            }];
        }

        const columnShare = columnShareStorage.findColumnShare(column.columnShareModelId);
        if (columnShare == null) {
            return [];
        }

        const overrideName = overrideColumnName(column, columnShare);
        return [{
            physicalName: overrideName.physicalName,
            logicalName: overrideName.logicalName,
            columnType: columnShare.specifiedColumnType(),
            description: columnShare.description
        }];
    }, [columnShareStorage, columnStorage, erdDocument]);

    const searchingEntryMap = React.useMemo(() => new Map(structShareModels.map(structShare => {
        const structEntry = {
            physicalName: structShare.physicalName,
            logicalName: structShare.logicalName,
            columnType: structShare.simpleColumnType(),
            description: structShare.description
        };
        const innerColumns = structShare.columnEntries.flatMap(entry => {
            if (entry.modelType === "single") {
                return initSearchEntry(entry.columnModelId);
            }

            const columnGroup = erdDocument.findColumnGroupModel(entry.columnGroupId);
            if (columnGroup == null) {
                return [];
            }

            return columnGroup.columnModelIds.flatMap(columnId => initSearchEntry(columnId));
        });

        return [structShare.structShareModelId, [structEntry, ...innerColumns]];
    })), [structShareModels, erdDocument, initSearchEntry]);

    return React.useCallback((keywords: string[]) => {
        if (keywords.length === 0) {
            return structShareModels;
        }

        return structShareModels.filter(structShare => {
            const searchEntries = searchingEntryMap.get(structShare.structShareModelId);
            if (searchEntries == null) {
                return false;
            }

            return searchEntries.some(entry => {
                return keywords.some(keyword => {
                    const matchesLogicalName = withLogicalName && entry.logicalName.includes(keyword);

                    return entry.physicalName.includes(keyword) || matchesLogicalName
                        || entry.columnType.includes(keyword) || entry.description.includes(keyword);
                });
            });
        });
    }, [structShareModels, searchingEntryMap, withLogicalName]);
};

const useInitRecordInitializer = (
    erdDocument: ErdDocument, columnShareStorage: ColumnShareModelStorage, columnStorage: ColumnModelStorage,
    withLogicalName: boolean
) => {

    const initInnerColumnRecord = React.useCallback((
        columnId: string, attributes: React.ComponentProps<typeof TableRow>
    ) => {
        const column = columnStorage.findColumn(columnId) || erdDocument.findColumnModel(columnId)
        if (column == null) {
            return [];
        }

        if (ColumnModel.isStructColumn(column)) {
            const structShare = columnShareStorage.findStructShare(column.structShareModelId);
            if (structShare == null) {
                return [];
            }

            const overrideName = overrideColumnName(column, structShare);
            return [(
                <TableRow key={`search-struct_struct-${column.columnModelId}`} {...attributes} tabIndex={-1} >
                    <TableCell>{overrideName.physicalName}</TableCell>
                    {withLogicalName && (<TableCell>{overrideName.logicalName}</TableCell>)}
                    <TableCell>{structShare.simpleColumnType()}</TableCell>
                    <TableCell>{structShare.description}</TableCell>
                </TableRow>
            )];
        }

        const columnShare = columnShareStorage.findColumnShare(column.columnShareModelId);
        if (columnShare == null) {
            return [];
        }

        const overrideName = overrideColumnName(column, columnShare);
        return [(
            <TableRow key={`search-struct_simple-${column.columnModelId}`} {...attributes} tabIndex={-1} >
                <TableCell>{overrideName.physicalName}</TableCell>
                {withLogicalName && (<TableCell>{overrideName.logicalName}</TableCell>)}
                <TableCell>{columnShare.specifiedColumnType()}</TableCell>
                <TableCell>{columnShare.description}</TableCell>
            </TableRow>
        )];
    }, [columnShareStorage, columnStorage, erdDocument, withLogicalName]);

    return React.useCallback((
        structShare: StructColumnShareModel, selected: boolean, attributes: React.ComponentProps<typeof TableRow>
    ) => {
        const innerColumns = structShare.columnEntries.flatMap(entry => {
            if (entry.modelType === "single") {
                return initInnerColumnRecord(entry.columnModelId, attributes);
            }

            const columnGroup = erdDocument.findColumnGroupModel(entry.columnGroupId);
            if (columnGroup == null) {
                return [];
            }

            return columnGroup.columnModelIds.flatMap(columnId => initInnerColumnRecord(columnId, attributes));
        });

        const spanSize = innerColumns.length + 1;

        const structRow = (
            <TableRow key={`search-struct_${structShare.structShareModelId}`} {...attributes} >
                <TableCell align="center" rowSpan={spanSize}>{selected && "✔"}</TableCell>
                <TableCell rowSpan={spanSize}>{structShare.physicalName}</TableCell>
                {withLogicalName && (<TableCell rowSpan={spanSize}>{structShare.logicalName}</TableCell>)}
                <TableCell></TableCell>
                {withLogicalName && (<TableCell></TableCell>)}
                <TableCell>{structShare.simpleColumnType()}</TableCell>
                <TableCell>{structShare.description}</TableCell>
            </TableRow>
        );

        return [structRow, ...innerColumns];
    }, [erdDocument, initInnerColumnRecord, withLogicalName]);
};

export default StructColumnEditDialog;
