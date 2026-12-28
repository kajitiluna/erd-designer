import React from "react";
import {
    Button, Checkbox, DialogActions, DialogContent, DialogTitle, Divider, Stack,
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField
} from "@mui/material";
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import { Trans, useLingui } from "@lingui/react/macro";

import DraggableDialog from "~/components/DraggableDialog";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import DbSchemaModel from "~/models/database/DbSchemaModel";
import DbSchemaConfig from "~/models/DbSchemaConfig";
import ErdDocument from "~/models/ErdDocument";
import EdgedIconButton from "~/components/EdgedIconButton";
import RowKeyNavigation from "~/components/keyboard/RowKeyNavigation";
import useRowFocusRequest from "~/components/keyboard/useRowFocusRequest";
import ResizableTextField from "~/components/ResizableTextField";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import EditLockNotice from "~/features/editor/EditLockNotice";
import useEditLocked from "~/context/useEditLocked";
import {
    initHandleChangePhysicalName, initHandleCloseDialog, SELECTED_CELL_COLOR
} from "~/features/editor/support";
import { handlePreventMouseEvent } from "~/features/canvas/support";

type DbSchemaViewProps = {
    isOpen: boolean;
    onClose: () => void;
};

const DbSchemaView = ({ isOpen, onClose }: DbSchemaViewProps) => {
    const { t } = useLingui();
    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const erdDocument: ErdDocument = documentsHolder.current();
    const schemaConfig = erdDocument.schemaConfig;

    const isLocked = useEditLocked();
    const [defaultSchemaId, setDefaultSchemaId] = React.useState(schemaConfig.defaultSchemaId);
    const [schemaModels, setSchemaModels] = React.useState(schemaConfig.getSchemas());

    const [isOpenEditDialog, setOpenEditDialog] = React.useState<boolean>(false);
    const [targetSchema, setTargetSchema] = React.useState<DbSchemaModel | null>(null);

    const [draggingStartIndex, setDraggingStartIndex] = React.useState<number | null>(null);
    const [draggingOverIndex, setDraggingOverIndex] = React.useState<number | null>(null);

    // 並べ替えで行が入れ替わるとフォーカスを失うため、動かした行へ描画後に戻す。
    const { containerRef: tableBodyRef, requestFocus } = useRowFocusRequest<HTMLTableSectionElement>();

    const selectedIndex = (targetSchema == null) ? -1
        : schemaModels.findIndex(schema => (schema.schemaId === targetSchema.schemaId));

    // Tab 移動で止まる行は常に1つ(未選択なら先頭行)。行数ぶん Tab 停止が増えるのを避けるための roving tabindex。
    const focusableIndex = (selectedIndex < 0) ? 0 : selectedIndex;

    const initRowStyle = (targetIndex: number) => {
        const rowStyle = (selectedIndex === targetIndex)
            ? { backgroundColor: SELECTED_CELL_COLOR, height: "43px" } : BASE_ROW_STYLE;

        // ドラッグ中の行は半透明にする
        if (draggingStartIndex === targetIndex) {
            return { ...rowStyle, opacity: 0.2 };
        }

        // ドラッグオーバー中の行は色を変える
        if (draggingOverIndex === targetIndex) {
            return { height: "43px", backgroundColor: 'lightblue' };
        }

        return rowStyle;
    };

    const initDragEventHandler = (schemaIndex: number) => {
        const handleDragStart = (event: React.DragEvent) => {
            setDraggingStartIndex(schemaIndex);
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData('text/html', '');
        };

        const handleDragOver = (event: React.DragEvent) => {
            event.preventDefault();

            setDraggingOverIndex(previous => {
                if (previous === schemaIndex) {
                    return previous;
                }

                event.dataTransfer.dropEffect = "move";
                return schemaIndex;
            });
        };

        const handleDrop = (event: React.DragEvent) => {
            event.preventDefault();

            if ((draggingStartIndex == null) || (draggingStartIndex === schemaIndex)) {
                return;
            }

            setSchemaModels(previous => {
                const nextSchemaModels = [...previous];
                nextSchemaModels.splice(draggingStartIndex, 1);
                nextSchemaModels.splice(schemaIndex, 0, previous[draggingStartIndex]);

                return nextSchemaModels;
            });
        };

        const handleDragEnd = () => {
            setDraggingStartIndex(null);
            setDraggingOverIndex(null);
        };

        return {
            onDragStart: handleDragStart,
            onDragOver: handleDragOver,
            onDragLeave: () => setDraggingOverIndex(null),
            onDrop: handleDrop,
            onDragEnd: handleDragEnd
        };
    };

    const initRowClickHandler = (schema: DbSchemaModel) => {
        const rowActions = initRowActions(schema);

        return {
            onClick: rowActions.select,
            onDoubleClick: rowActions.edit
        };
    };

    const initRowActions = (schema: DbSchemaModel) => {
        const handleSelected = () => {
            const nextSchema = (targetSchema !== schema) ? schema : null;
            setTargetSchema(nextSchema);
        };
        const handleEditSchema = () => {
            setTargetSchema(schema);
            setOpenEditDialog(true);
        };

        return { select: handleSelected, edit: handleEditSchema };
    };

    const initRowKeyDownHandler = (schema: DbSchemaModel, schemaIndex: number) => {
        const rowActions = initRowActions(schema);

        const selectRowAt = (targetIndex: number) => {
            const targetSchemaModel = schemaModels[targetIndex];
            if (targetSchemaModel != null) {
                setTargetSchema(targetSchemaModel);
            }
        };

        const handleReorder = (shift: (1 | -1)) => {
            reorderSchemaByKeyboard(schemaIndex, shift);
        };

        return RowKeyNavigation.initHandleKeyDown({
            orientation: "vertical", index: schemaIndex, lastIndex: schemaModels.length - 1,
            selectAt: selectRowAt, onSelect: rowActions.select, onActivate: rowActions.edit,
            onReorder: isLocked ? undefined : handleReorder
        });
    };

    const initHandleChanged = (schema: DbSchemaModel) => {
        return (event: React.ChangeEvent<HTMLInputElement>) => {
            event.stopPropagation();

            const checked = event.target.checked;
            const nextDefaultId = checked ? schema.schemaId : "";
            setDefaultSchemaId(nextDefaultId);
        };
    };

    const initRecordRow = (index: number, schema: DbSchemaModel) => {

        const clickHandler = initRowClickHandler(schema);

        return (
            <TableRow key={`schema-table_${schema.schemaId}`}
                sx={initRowStyle(index)} style={{ cursor: 'pointer' }}
                draggable={(isLocked === false) && (schemaModels.length > 1)}
                tabIndex={(index === focusableIndex) ? 0 : -1}
                onKeyDown={initRowKeyDownHandler(schema, index)}
                {...initDragEventHandler(index)}>
                <TableCell align="center" {...clickHandler}>{(selectedIndex === index) && "✔"}</TableCell>
                <TableCell {...clickHandler}>{schema.schemaName}</TableCell>
                <TableCell {...clickHandler}>{schema.description}</TableCell>
                <TableCell {...clickHandler}>
                    <Checkbox size="small"
                        checked={schema.schemaId === defaultSchemaId} disabled={isLocked}
                        onClick={handlePreventMouseEvent}
                        onDoubleClick={handlePreventMouseEvent}
                        onChange={initHandleChanged(schema)} />
                </TableCell>
            </TableRow>
        );
    };

    const settingTable = (
        <TableContainer>
            <Table stickyHeader size="small" style={{ tableLayout: "fixed" }}>
                <TableHead>
                    <TableRow>
                        <TableCell sx={{ width: "40px" }} />
                        <TableCell><Trans>Schema</Trans></TableCell>
                        <TableCell><Trans>Description</Trans></TableCell>
                        <TableCell><Trans>Default</Trans></TableCell>
                    </TableRow>
                </TableHead>
                <TableBody ref={tableBodyRef}>
                    {schemaModels.length > 0
                        ? schemaModels.map((schema, index) => initRecordRow(index, schema))
                        : (
                            <TableRow>
                                <TableCell colSpan={4} align="center" sx={{ p: 2 }}>
                                    <Trans>(No schemas)</Trans>
                                </TableCell>
                            </TableRow>
                        )}
                </TableBody>
            </Table>
        </TableContainer>
    );

    const handleAddSchema = () => {
        setTargetSchema(null);
        setOpenEditDialog(true);
    };

    const initHandleShiftColumn = (shift: (1 | -1)) => {
        return () => {
            shiftSchemaAt(selectedIndex, shift);
        };
    };

    // 行は描画し直されるとフォーカスを失うため、移動先の位置を描画後にフォーカスし直す。
    const reorderSchemaByKeyboard = (index: number, shift: (1 | -1)) => {
        setTargetSchema(schemaModels[index]);

        const shifted = shiftSchemaAt(index, shift);
        if (shifted) {
            requestFocus(index + shift);
        }
    };

    const shiftSchemaAt = (index: number, shift: (1 | -1)): boolean => {
        if ((index < 0) || (index + shift < 0) || (index + shift >= schemaModels.length)) {
            return false;
        }

        setSchemaModels(previous => {
            const nextModels = [...previous]
            nextModels[index] = previous[index + shift];
            nextModels[index + shift] = previous[index];

            return nextModels;
        });

        return true;
    };

    const handleRemoveIndex = () => setSchemaModels(
        previousModels => previousModels.filter((_, indexIndex) => (selectedIndex !== indexIndex))
    );

    const operationPanel = (
        <Stack direction="row" sx={{ justifyContent: "space-between", margin: 1, marginBottom: 0.5 }}>
            <EdgedIconButton tooltip={t`Add schema`} withText disabled={isLocked} onClick={handleAddSchema}>
                <AddIcon />
            </EdgedIconButton>

            <Stack direction="row" spacing={2} sx={{ justifyContent: "flex-end" }}>
                <EdgedIconButton tooltip={t`Edit schema`} disabled={selectedIndex < 0}
                    onClick={() => setOpenEditDialog(true)}>
                    <EditIcon fontSize="small" />
                </EdgedIconButton>
                <EdgedIconButton tooltip={t`Move forward`} disabled={isLocked || (selectedIndex <= 0)}
                    onClick={initHandleShiftColumn(-1)}>
                    <ArrowUpwardIcon fontSize="small" />
                </EdgedIconButton>
                <EdgedIconButton tooltip={t`Move backward`}
                    disabled={isLocked || (selectedIndex < 0) || (selectedIndex >= schemaModels.length - 1)}
                    onClick={initHandleShiftColumn(1)}>
                    <ArrowDownwardIcon fontSize="small" />
                </EdgedIconButton>
                <EdgedIconButton tooltip={t`Remove schema`} disabled={isLocked || (selectedIndex < 0)}
                    onClick={handleRemoveIndex}>
                    <DeleteIcon fontSize="small" />
                </EdgedIconButton>
            </Stack>
        </Stack>
    );

    const handleCompleted = () => {
        const nextSchemaConfig = DbSchemaConfig.create({
            defaultSchemaId: defaultSchemaId,
            schemas: schemaModels
        });

        const message = `Update schema config. ${JSON.stringify({ before: schemaConfig, after: nextSchemaConfig })}`;
        documentsHolder.updateSchema(nextSchemaConfig, message);
        onClose();
    };

    return (
        <DraggableDialog layoutName="db-schema-view" fullWidth maxWidth="md" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle><Trans>Schema</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    {settingTable}
                    {operationPanel}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}><Trans>Cancel</Trans></Button>
                <Button variant="contained" disabled={isLocked} onClick={handleCompleted}>OK</Button>
            </DialogActions>
            {isOpenEditDialog && <DbSchemaEditDialog
                isOpen={isOpenEditDialog}
                schemaModel={targetSchema}
                onUpdateSchema={setSchemaModels}
                onClose={() => setOpenEditDialog(false)}
            />}
        </DraggableDialog>
    );
};

const BASE_ROW_STYLE = {
    height: "43px",
    '&:nth-of-type(odd)': { backgroundColor: 'action.hover' }
};

type DbSchemaEditDialogProps = {
    isOpen: boolean;
    schemaModel?: DbSchemaModel | null;
    onUpdateSchema: (updateFunction: ((previous: DbSchemaModel[]) => DbSchemaModel[])) => void;
    onClose: () => void;
};

const DbSchemaEditDialog = ({
    isOpen, schemaModel, onUpdateSchema, onClose
}: DbSchemaEditDialogProps) => {
    const { t } = useLingui();
    const [schemaName, setSchemaName] = React.useState(schemaModel?.schemaName || "");
    const [description, setDescription] = React.useState(schemaModel?.description || "");
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const editValueValidated = (schemaName.length > 0);

    const handleCompleted = () => {
        if (editValueValidated === false) {
            return;
        }

        onUpdateSchema(previousModels => {
            if (schemaModel == null) {
                const addSchema = DbSchemaModel.create(schemaName, description);
                return [...previousModels, addSchema];
            }

            const nextSchema = schemaModel.update({ schemaName, description });
            return previousModels.map(previous =>
                (previous.schemaId === nextSchema.schemaId) ? nextSchema : previous
            );
        });

        onClose();
    };

    return (
        <DraggableDialog layoutName="db-schema-edit" fullWidth maxWidth="sm" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle><Trans>Edit Schema</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    <TextField inputRef={autoFocusRef} required fullWidth variant="outlined"
                        label={t`Schema Name`} value={schemaName} disabled={isLocked}
                        onChange={initHandleChangePhysicalName(setSchemaName)} />
                    <ResizableTextField variant="outlined" label={t`Description`} rows={3} disabled={isLocked}
                        value={description} onChange={event => setDescription(event.target.value)} />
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

export default DbSchemaView;