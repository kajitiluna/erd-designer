import { v4 as uuidV4 } from 'uuid';
import React from "react";
import {
    Alert, Box, Button, DialogActions, DialogContent, DialogTitle, Divider,
    FormControl, FormControlLabel, Grid, InputLabel, MenuItem, Paper, Select, SelectChangeEvent, Stack, Switch,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography
} from "@mui/material";
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import { Trans, useLingui } from "@lingui/react/macro";

import DraggableDialog from "~/components/DraggableDialog";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import EditModeContext from "~/context/EditModeContext";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import { EditModeType } from "~/models/EditMode";
import RelationModel, {
    CardinalityType, RelationType, TableReferenceActionType
} from "~/models/database/RelationModel";
import RelationPair from "~/models/database/RelationPair";
import TableModel from "~/models/database/TableModel";
import ErdDocument from "~/models/ErdDocument";
import RelationViewModel from "~/models/RelationViewModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import EditLockNotice from "~/features/editor/EditLockNotice";
import { initHandleChangePhysicalName, initHandleCloseDialog } from '~/features/editor/support';
import { overrideColumnName } from '~/models/database/support';
import LabelViewModel from '~/models/LabelViewModel';

type RelationEditViewProps = {
    isOpen: boolean,
    relationViewModel: RelationViewModel,
    parentTableModel: TableModel,
    childTableModel: TableModel,
    onClose: () => void
};

const RelationEditView = ({
    isOpen, relationViewModel, parentTableModel, childTableModel, onClose
}: RelationEditViewProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { editMode, dispatchEditMode } = React.useContext(EditModeContext);
    const erdDocument = documentsHolder.current();

    const relation: RelationModel = relationViewModel.relationModel;
    const parentPrimaryColumns = erdDocument.toAllColumnsExceptStruct(parentTableModel)
        .filter(columnModel => columnModel.primaryKey);

    const [relationType, setRelationType] = React.useState<RelationType>(relation.relationType);
    const [relationName, setRelationName] = React.useState<string>(relation.relationName);
    const [relationPairs, setRelationPairs] = React.useState<RelationPair[]>(() => {
        const previousRelationMap = new Map(relation.relationPairs
            .map(pair => [pair.parentColumnModelId, pair.childColumnModelId])
        );

        return parentPrimaryColumns.map(primaryColumn => new RelationPair({
            parentColumnModelId: primaryColumn.columnModelId,
            childColumnModelId: previousRelationMap.get(primaryColumn.columnModelId) || ""
        }));
    });
    const [parentCardinality, setParentCardinality] = React.useState<CardinalityType>(relation.parentCardinality);
    const [childCardinality, setChildCardinality] = React.useState<CardinalityType>(relation.childCardinality);
    const [updateActionType, setUpdateActionType] = React.useState<TableReferenceActionType>(relation.onUpdateAction);
    const [deleteActionType, setDeleteActionType] = React.useState<TableReferenceActionType>(relation.onDeleteAction);
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const existedPairs = React.useMemo(() => {
        return new Set(
            erdDocument.getRelationViewModels()
                .filter(relation => (relation.relationId !== relationViewModel.relationId))
                .map(relation => initComparableValue(relation.relationModel.relationPairs))
        );
    }, [erdDocument, relationViewModel.relationId]);

    if (parentPrimaryColumns.length === 0) {
        // 親テーブルに primary key が存在しないので中断
        console.warn(`No primary key columns in parent table: ${parentTableModel.physicalName}`);

        onClose();
        return (<></>);
    }

    const editValueValidated = (relationPairs.length > 0)
        && relationPairs.every(pair => pair.childColumnModelId !== "")
        && (existedPairs.has(initComparableValue(relationPairs)) === false);

    const handleCompleted = () => {
        if (editValueValidated === false) {
            return;
        }

        const nextRelationPairs = relationPairs.map(pair => {
            if (pair.childColumnModelId !== INDICATING_FOR_NEW_COLUMN) {
                return pair;
            }

            return new RelationPair({
                parentColumnModelId: pair.parentColumnModelId,
                childColumnModelId: uuidV4()
            });
        });

        const nextRelationModel = new RelationModel({
            relationModelId: relationViewModel.relationId,
            relationType: relationType,
            relationName: relationName,
            parentTableModelId: parentTableModel.tableModelId,
            parentCardinality: parentCardinality,
            childTableModelId: childTableModel.tableModelId,
            childCardinality: childCardinality,
            relationPairs: nextRelationPairs,
            onUpdateAction: updateActionType,
            onDeleteAction: deleteActionType
        });

        const labelModel = relationViewModel.labelViewModel;
        const nextLabelModel = (relationName === labelModel.label) ? labelModel : (
            (relationName !== "") ? new LabelViewModel({ ...labelModel, label: relationName })
                : new LabelViewModel({ label: "" })
        );

        const nextRelationView = new RelationViewModel({
            ...relationViewModel,
            relationModel: nextRelationModel,
            labelViewModel: nextLabelModel
        });

        const loggingMessage = "Update Relation. " +
            JSON.stringify({ before: relation, after: nextRelationModel });
        documentsHolder.updateRelation(nextRelationView, loggingMessage);

        // 作成モードからの確定は作成操作の完了なので SELECT へ戻す。
        // モード切替は選択解除を伴うため、SELECT 中の編集では dispatch しない。
        if (editMode !== EditModeType.SELECT) {
            dispatchEditMode(EditModeType.SELECT);
        }

        onClose();
    };

    return (
        <DraggableDialog layoutName="relation-edit" fullWidth maxWidth="md" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle><Trans>Edit Relation</Trans></DialogTitle>
            <DialogContent>
                <Stack direction="column" spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                        <TextField id="relationName" inputRef={autoFocusRef} variant="outlined"
                            label={t`Relation Name`} value={relationName} disabled={isLocked} sx={{ flexGrow: 1 }}
                            onChange={initHandleChangePhysicalName(setRelationName)} />
                        <RelationTypeSwitch relationType={relationType} disabled={isLocked}
                            onUpdateRelationType={setRelationType} />
                    </Stack>
                    <RelationReferencesPanel
                        erdDocument={erdDocument}
                        parentTableModel={parentTableModel}
                        childTableModel={childTableModel}
                        parentPrimaryColumns={parentPrimaryColumns}
                        relationPairs={relationPairs} disabled={isLocked}
                        updateRelationPairs={setRelationPairs} />
                    {(parentTableModel.tableModelId === childTableModel.tableModelId) && (
                        <Alert>
                            <Trans>
                                To create a self-referencing relation,
                                add the child column to this table first, then link it here.
                            </Trans>
                        </Alert>
                    )}
                    <RelationCardinalityPanel disabled={isLocked}
                        parentCardinality={parentCardinality} onUpdateParentCardinality={setParentCardinality}
                        childCardinality={childCardinality} onUpdateChildCardinality={setChildCardinality} />
                    <RelationActionPanel disabled={isLocked || (relationType === "virtual")}
                        updateActionType={updateActionType} onUpdateActionType={setUpdateActionType}
                        deleteActionType={deleteActionType} onDeleteActionType={setDeleteActionType} />
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}><Trans>Cancel</Trans></Button>
                <Button variant="contained" disabled={isLocked || (editValueValidated === false)}
                    onClick={handleCompleted}>OK</Button>
            </DialogActions>
        </DraggableDialog>
    );
};

const initComparableValue = (relationPairs: readonly RelationPair[]) =>
    [...relationPairs].sort((first, second) => first.parentColumnModelId.localeCompare(second.parentColumnModelId))
        .map(pair => `${pair.parentColumnModelId}:${pair.childColumnModelId}`)
        .join(",");

type RelationTypeSwitchProps = {
    relationType: RelationType,
    disabled: boolean,
    onUpdateRelationType: (value: RelationType) => void
};

const RelationTypeSwitch = ({ relationType, disabled, onUpdateRelationType }: RelationTypeSwitchProps) => {
    const { t } = useLingui();
    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        onUpdateRelationType(event.target.checked ? "virtual" : "real");
    };

    return (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexShrink: 0 }}>
            <FormControlLabel label={t`Virtual`} sx={{ marginRight: 0 }} control={
                <Switch checked={relationType === "virtual"} disabled={disabled} onChange={handleChange} />
            } />
            <Tooltip placement="left" arrow title={messageForVirtualRelation}>
                <HelpOutlineOutlinedIcon fontSize="small" />
            </Tooltip>
        </Stack>
    );
};

const messageForVirtualRelation = (<>
    <Trans>
        A virtual relation is drawn on the canvas as a dashed line,
        but is not output as a foreign key constraint in DDL and is ignored in schema comparison.
        ON UPDATE / ON DELETE cannot be edited while it is virtual.
    </Trans>
</>);

type RelationReferencesPanelProps = {
    erdDocument: ErdDocument,
    parentTableModel: TableModel,
    childTableModel: TableModel,
    parentPrimaryColumns: SimpleColumnModel[],
    relationPairs: RelationPair[],
    disabled: boolean,
    updateRelationPairs: (updateFunction: (previous: RelationPair[]) => RelationPair[]) => void
};

const RelationReferencesPanel = ({
    erdDocument, parentTableModel, childTableModel, parentPrimaryColumns, relationPairs, disabled,
    updateRelationPairs
}: RelationReferencesPanelProps) => {
    const { t } = useLingui();
    const displayNameStyle = erdDocument.getDisplayNameStyle();
    const childColumnDetails = erdDocument.toAllColumnsExceptStruct(childTableModel)
        .map(columnModel => {
            const columnShareModel = erdDocument.findColumnShareModel(columnModel.columnShareModelId);
            if (columnShareModel == null) {
                return null;
            }

            const columnName = overrideColumnName(columnModel, columnShareModel);

            return { columnModel, columnShareModel, columnName };
        })
        .filter(pair => (pair != null));

    const initRelationRow = (primaryColumn: SimpleColumnModel, targetIndex: number) => {
        const parentColumnShareModel = erdDocument.findColumnShareModel(primaryColumn.columnShareModelId)
        if (parentColumnShareModel == null) {
            return (<></>);
        }

        const parentColumnName = overrideColumnName(primaryColumn, parentColumnShareModel);

        // 子カラムを新規作成する際、親カラムと同じ物理名で作成するため、
        // 既に親カラムと同じカラムが存在する場合は、新規作成できないよう制限する
        const creatableNewColumn = (
            childColumnDetails.some(childColumn =>
                (childColumn.columnName.physicalName === parentColumnName.physicalName)
            ) === false
        )

        // 外部キー制約を指定できるのは、型定義が同一のカラムのみ。ただし、自己参照の場合、同じカラムは指定できない。
        const foreignDetails = childColumnDetails.filter(childPair =>
            childPair.columnShareModel.matchForReferenceType(parentColumnShareModel) &&
            (primaryColumn.columnModelId !== childPair.columnModel.columnModelId)
        );

        const labelId = `label-${primaryColumn.columnShareModelId}`
        const handleChangeForeign = (event: SelectChangeEvent<string>) => {
            updateRelationPairs(previousPairs => {
                const nextPairs = previousPairs.map(pair => {
                    if (pair.parentColumnModelId !== primaryColumn.columnModelId) {
                        return pair
                    }

                    return new RelationPair({
                        parentColumnModelId: pair.parentColumnModelId,
                        childColumnModelId: event.target.value
                    });
                });

                return nextPairs;
            });
        };

        const selector = (creatableNewColumn || (foreignDetails.length > 0)) ? (
            <FormControl fullWidth disabled={disabled}>
                <InputLabel id={labelId} required><Trans>Foreign column</Trans></InputLabel>
                <Select size="small" labelId={labelId} id={`selector-${primaryColumn.columnShareModelId}`}
                    label={t`Foreign column`} value={relationPairs[targetIndex].childColumnModelId}
                    sx={{ fontSize: "0.95em" }} onChange={handleChangeForeign}>
                    {creatableNewColumn &&
                        <MenuItem value={INDICATING_FOR_NEW_COLUMN}><Trans>(Create new column)</Trans></MenuItem>
                    }
                    {foreignDetails.map(childColumn => (
                        <MenuItem key={childColumn.columnModel.columnModelId}
                            value={childColumn.columnModel.columnModelId}>
                            {displayNameStyle.displayName(
                                childColumn.columnName.physicalName, childColumn.columnName.logicalName)}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        ) : (<Alert severity="warning"><Trans>No columns can be associated.</Trans></Alert>);

        return (
            <TableRow key={primaryColumn.columnShareModelId}>
                <TableCell>
                    {displayNameStyle.displayName(parentColumnName.physicalName, parentColumnName.logicalName)}
                </TableCell>
                <TableCell>{selector}</TableCell>
            </TableRow>
        );
    };

    return (
        <Box>
            <Stack direction="column">
                <Typography variant="subtitle1" gutterBottom><Trans>References</Trans></Typography>
                <Grid container>
                    <Grid size={{ xs: 6 }}>
                        <Typography variant="body2" gutterBottom>
                            {displayNameStyle.displayName(parentTableModel.physicalName, parentTableModel.logicalName)}
                        </Typography>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                        <Typography variant="body2" gutterBottom>
                            {displayNameStyle.displayName(childTableModel.physicalName, childTableModel.logicalName)}
                        </Typography>
                    </Grid>
                </Grid>
                <TableContainer>
                    <Table stickyHeader size="small" style={{ tableLayout: "fixed" }}>
                        <TableHead>
                            <TableRow>
                                <TableCell><Trans>Reference column (Parent)</Trans></TableCell>
                                <TableCell><Trans>Foreign column (Child)</Trans></TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {parentPrimaryColumns.map(
                                (primaryColumn, index) => initRelationRow(primaryColumn, index)
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>
            </Stack>
        </Box>
    );
};

const INDICATING_FOR_NEW_COLUMN = "[[NEW_COLUMN]]";

type RelationCardinalityPanelProps = {
    disabled: boolean,
    parentCardinality: CardinalityType,
    onUpdateParentCardinality: (updating: CardinalityType) => void,
    childCardinality: CardinalityType,
    onUpdateChildCardinality: (updating: CardinalityType) => void,
};

const RelationCardinalityPanel = ({
    disabled, parentCardinality, onUpdateParentCardinality, childCardinality, onUpdateChildCardinality
}: RelationCardinalityPanelProps) => {
    const { t } = useLingui();

    return (
        <Paper elevation={4} sx={{ p: 2 }}>
            <Stack direction="column">
                <Typography variant="subtitle1" gutterBottom><Trans>Cardinality</Trans></Typography>
                <Grid container spacing={2} sx={{ alignItems: "center" }}>
                    <Grid size={{ xs: 6 }}>
                        <CardinalitySelector sourceName="parent" label={t`parent cardinality`} disabled={disabled}
                            cardinalityType={parentCardinality}
                            setCardinalityType={onUpdateParentCardinality} />
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                        <CardinalitySelector sourceName="child" label={t`child cardinality`} disabled={disabled}
                            cardinalityType={childCardinality}
                            setCardinalityType={onUpdateChildCardinality} />
                    </Grid>
                </Grid>
            </Stack>
        </Paper>
    );
};

type CardinalitySelectorProps = {
    sourceName: "parent" | "child",
    label: string,
    disabled: boolean,
    cardinalityType: CardinalityType,
    setCardinalityType: (value: CardinalityType) => void
}

const CARDINALITY_TYPES: CardinalityType[] = ["1", "0..1", "0..N", "1..N"];

const CardinalitySelector = ({
    sourceName, label, disabled, cardinalityType, setCardinalityType
}: CardinalitySelectorProps) => {
    const labelId = `cardinality-label-${sourceName}`;

    return (
        <FormControl fullWidth disabled={disabled}>
            <InputLabel id={labelId}>{label}</InputLabel>
            <Select size="small" labelId={labelId} id={`cardinality-selector-${sourceName}`}
                label={label} value={cardinalityType}
                onChange={(event) => setCardinalityType(event.target.value as CardinalityType)}>
                {CARDINALITY_TYPES.map((cardinality) => (
                    <MenuItem key={cardinality} value={cardinality}>{cardinality}</MenuItem>
                ))}
            </Select>
        </FormControl>
    );
};

type TableReferenceActionTypeProps = {
    /** Locks both selectors while keeping their values, so turning virtual off restores them. */
    disabled: boolean,
    updateActionType: TableReferenceActionType,
    onUpdateActionType: (value: TableReferenceActionType) => void,
    deleteActionType: TableReferenceActionType,
    onDeleteActionType: (value: TableReferenceActionType) => void
};

const RelationActionPanel = ({
    disabled, updateActionType, onUpdateActionType, deleteActionType, onDeleteActionType
}: TableReferenceActionTypeProps) => {
    return (
        <Paper elevation={4} sx={{ p: 2 }}>
            <Stack direction="column">
                <Typography variant="subtitle1" gutterBottom><Trans>Actions</Trans></Typography>
                <Grid container spacing={2} sx={{ alignItems: "center" }}>
                    <Grid size={{ xs: 6 }}>
                        <Typography variant="body2" gutterBottom>ON UPDATE</Typography>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                        <ReferenceActionSelector actionName="update" disabled={disabled}
                            actionType={updateActionType}
                            setActionType={onUpdateActionType} />
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                        <Typography variant="body2" gutterBottom>ON DELETE</Typography>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                        <ReferenceActionSelector actionName="delete" disabled={disabled}
                            actionType={deleteActionType}
                            setActionType={onDeleteActionType} />
                    </Grid>
                </Grid>
            </Stack>
        </Paper>
    );
};

type ReferenceActionSelectorProps = {
    actionName: "update" | "delete",
    disabled: boolean,
    actionType: TableReferenceActionType,
    setActionType: (value: TableReferenceActionType) => void
};

const REFERENCE_TYPES: TableReferenceActionType[] = [
    "RESTRICT", "SET NULL", "CASCADE", "NO ACTION", "SET DEFAULT"
]

const ReferenceActionSelector = ({
    actionName, disabled, actionType, setActionType
}: ReferenceActionSelectorProps) => {
    const labelId = `reference-label-on-${actionName}`;
    const labelValue = `ON ${actionName.toUpperCase()}`;

    return (
        <FormControl fullWidth disabled={disabled}>
            <InputLabel id={labelId}>{labelValue}</InputLabel>
            <Select size="small" labelId={labelId} id={`reference-selector-on-${actionName}`}
                label={labelValue} value={actionType}
                onChange={(event) => setActionType(event.target.value as TableReferenceActionType)}>
                {REFERENCE_TYPES.map((referenceType) => (
                    <MenuItem key={referenceType} value={referenceType}>{referenceType}</MenuItem>
                ))}
            </Select>
        </FormControl>
    );
};

export default RelationEditView;
