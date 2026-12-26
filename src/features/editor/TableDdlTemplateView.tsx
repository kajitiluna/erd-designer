import React from "react";
import {
    Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider,
    Grid, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";

import DraggableDialog from "~/components/DraggableDialog";
import RowKeyNavigation from "~/components/keyboard/RowKeyNavigation";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import useRowFocusRequest from "~/components/keyboard/useRowFocusRequest";
import ResizableTextField from "~/components/ResizableTextField";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import { handlePreventMouseEvent } from "~/features/canvas/support";
import EditLockNotice from "~/features/editor/EditLockNotice";
import { initHandleCloseDialog, SELECTED_CELL_COLOR } from "~/features/editor/support";
import TableDdlTemplateModel from "~/models/TableDdlTemplateModel";

type TableDdlTemplateViewProps = {
    isOpen: boolean;
    onClose: () => void;
};

/** Which sub dialog is shown on top of the list. "add" has no target template; the others act on the selected one. */
type TemplateDialogMode = "" | "add" | "edit" | "delete";

const TableDdlTemplateView = ({ isOpen, onClose }: TableDdlTemplateViewProps) => {
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const erdSettingModel = documentsHolder.current().erdSettingModel;

    // 一覧は操作のたびに即時保存するため、複製を持たず描画ごとに最新のドキュメントから読む。
    // 複製を持つと、開いている間の外部からの更新を次の保存で巻き戻してしまう。
    const templates = erdSettingModel.tableDdlTemplates;

    // 更新のたびにモデルが作り直されるため、選択は templateId で保持する。
    const [selectedTemplateId, setSelectedTemplateId] = React.useState<string | null>(null);
    const isLocked = useEditLocked();
    const [dialogMode, setDialogMode] = React.useState<TemplateDialogMode>("");

    const [draggingStartIndex, setDraggingStartIndex] = React.useState<number | null>(null);
    const [draggingOverIndex, setDraggingOverIndex] = React.useState<number | null>(null);

    // 並べ替えで行が入れ替わるとフォーカスを失うため、動かした行へ描画後に戻す。
    const { containerRef: tableBodyRef, requestFocus } = useRowFocusRequest<HTMLTableSectionElement>();
    const deleteFocusRef = useAutoFocus<HTMLButtonElement>(dialogMode === "delete");

    const selectedIndex = (selectedTemplateId == null) ? -1
        : templates.findIndex(template => (template.templateId === selectedTemplateId));
    const selectedTemplate = (selectedIndex < 0) ? null : templates[selectedIndex];

    // Tab 移動で止まる行は常に1つ(未選択なら先頭行)。行数ぶん Tab 停止が増えるのを避けるための roving tabindex。
    const focusableIndex = (selectedIndex < 0) ? 0 : selectedIndex;

    const applyTemplates = (nextTemplates: TableDdlTemplateModel[]) => {
        const nextSetting = erdSettingModel.update({ tableDdlTemplates: nextTemplates });
        const loggingMessage = "Update DDL templates. " +
            JSON.stringify({ before: erdSettingModel.tableDdlTemplates, after: nextTemplates });
        documentsHolder.updateErdSetting(nextSetting, loggingMessage);
    };

    const initRowStyle = (targetIndex: number) => {
        const rowStyle = (selectedIndex === targetIndex)
            ? { backgroundColor: SELECTED_CELL_COLOR, height: "43px" } : BASE_ROW_STYLE;

        // ドラッグ中の行は半透明にする
        if (draggingStartIndex === targetIndex) {
            return { ...rowStyle, opacity: 0.2 };
        }

        // ドラッグオーバー中の行は色を変える
        if (draggingOverIndex === targetIndex) {
            return { height: "43px", backgroundColor: "lightblue" };
        }

        return rowStyle;
    };

    const initDragEventHandler = (templateIndex: number) => {
        const handleDragStart = (event: React.DragEvent) => {
            setDraggingStartIndex(templateIndex);
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/html", "");
        };

        const handleDragOver = (event: React.DragEvent) => {
            event.preventDefault();

            setDraggingOverIndex(previous => {
                if (previous === templateIndex) {
                    return previous;
                }

                event.dataTransfer.dropEffect = "move";
                return templateIndex;
            });
        };

        const handleDrop = (event: React.DragEvent) => {
            event.preventDefault();

            if ((draggingStartIndex == null) || (draggingStartIndex === templateIndex)) {
                return;
            }

            const movedTemplates = moveTemplate(templates, draggingStartIndex, templateIndex);
            applyTemplates(movedTemplates);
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

    const initRowActions = (template: TableDdlTemplateModel) => {
        const handleSelect = () => {
            const nextTemplateId = (selectedTemplateId !== template.templateId) ? template.templateId : null;
            setSelectedTemplateId(nextTemplateId);
        };
        const handleEdit = () => {
            setSelectedTemplateId(template.templateId);
            setDialogMode("edit");
        };

        return { select: handleSelect, edit: handleEdit };
    };

    const initRowKeyDownHandler = (template: TableDdlTemplateModel, templateIndex: number) => {
        const rowActions = initRowActions(template);

        const selectRowAt = (targetIndex: number) => {
            const targetTemplate = templates[targetIndex];
            if (targetTemplate != null) {
                setSelectedTemplateId(targetTemplate.templateId);
            }
        };

        const handleReorder = (shift: (1 | -1)) => {
            setSelectedTemplateId(template.templateId);

            const shifted = shiftTemplateAt(templateIndex, shift);
            if (shifted) {
                requestFocus(templateIndex + shift);
            }
        };

        return RowKeyNavigation.initHandleKeyDown({
            orientation: "vertical", index: templateIndex, lastIndex: templates.length - 1,
            selectAt: selectRowAt, onSelect: rowActions.select, onActivate: rowActions.edit,
            onReorder: isLocked ? undefined : handleReorder
        });
    };

    const shiftTemplateAt = (index: number, shift: (1 | -1)): boolean => {
        if ((index < 0) || (index + shift < 0) || (index + shift >= templates.length)) {
            return false;
        }

        const movedTemplates = moveTemplate(templates, index, index + shift);
        applyTemplates(movedTemplates);
        return true;
    };

    const initHandleChangeEnabled = (template: TableDdlTemplateModel) => {
        return (event: React.ChangeEvent<HTMLInputElement>) => {
            event.stopPropagation();

            const next = template.update({ enabled: event.target.checked });
            const nextTemplates = templates.map(current =>
                (current.templateId === template.templateId) ? next : current);

            applyTemplates(nextTemplates);
        };
    };

    const initRecordRow = (index: number, template: TableDdlTemplateModel) => {
        const rowActions = initRowActions(template);

        return (
            <TableRow key={`ddl-template_${template.templateId}`}
                sx={initRowStyle(index)} style={{ cursor: "pointer" }}
                draggable={(isLocked === false) && (templates.length > 1)}
                tabIndex={(index === focusableIndex) ? 0 : -1}
                onClick={rowActions.select} onDoubleClick={rowActions.edit}
                onKeyDown={initRowKeyDownHandler(template, index)}
                {...initDragEventHandler(index)}>
                <TableCell align="center">{(selectedIndex === index) && "✔"}</TableCell>
                <TableCell>{template.name}</TableCell>
                <TableCell>{(template.tableNamePattern === "") ? "(all)" : template.tableNamePattern}</TableCell>
                <TableCell>
                    {(template.columnNamePattern === "") ? "(any)" : template.columnNamePattern}
                </TableCell>
                <TableCell>
                    <Checkbox size="small" checked={template.enabled} disabled={isLocked}
                        onClick={handlePreventMouseEvent}
                        onDoubleClick={handlePreventMouseEvent}
                        onChange={initHandleChangeEnabled(template)} />
                </TableCell>
            </TableRow>
        );
    };

    const templateTable = (
        <TableContainer sx={{ flex: 1, overflow: "auto" }}>
            <Table stickyHeader size="small" style={{ tableLayout: "fixed" }}>
                <TableHead>
                    <TableRow>
                        <TableCell sx={{ width: "40px" }} />
                        <TableCell>Name</TableCell>
                        <TableCell>Table</TableCell>
                        <TableCell>Column</TableCell>
                        <TableCell sx={{ width: "70px" }}>Use</TableCell>
                    </TableRow>
                </TableHead>
                <TableBody ref={tableBodyRef}>
                    {(templates.length > 0)
                        ? templates.map((template, index) => initRecordRow(index, template))
                        : (
                            <TableRow>
                                <TableCell colSpan={5} align="center" sx={{ p: 2 }}>
                                    (No items)
                                </TableCell>
                            </TableRow>
                        )}
                </TableBody>
            </Table>
        </TableContainer>
    );

    const actionPanel = (
        <Box sx={{ mt: 1 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "center" }}>
                <Button variant="outlined" startIcon={<AddIcon />} disabled={isLocked}
                    onClick={() => setDialogMode("add")}>
                    Add
                </Button>
                <Button variant="outlined" startIcon={<EditIcon />}
                    disabled={selectedTemplate == null} onClick={() => setDialogMode("edit")}>
                    Edit
                </Button>
                <Button variant="outlined" startIcon={<DeleteIcon />} color="error"
                    disabled={isLocked || (selectedTemplate == null)} onClick={() => setDialogMode("delete")}>
                    Delete
                </Button>
            </Stack>
        </Box>
    );

    const mainPanel = (
        <Grid container spacing={3}>
            <Grid size={7}>
                <Paper elevation={4} sx={{ p: 1, display: "flex", flexDirection: "column", height: "360px" }}>
                    {templateTable}
                    {actionPanel}
                </Paper>
            </Grid>
            <Grid size={5}>
                <Paper elevation={4} sx={{ p: 1, overflowY: "auto", height: "360px" }}>
                    {initTemplateDetailPanel(selectedTemplate)}
                </Paper>
            </Grid>
        </Grid>
    );

    const handleCloseSubDialog = () => setDialogMode("");

    const handleSaveTemplate = (savedTemplate: TableDdlTemplateModel) => {
        const exists = templates.some(template => (template.templateId === savedTemplate.templateId));
        const nextTemplates = exists
            ? templates.map(template => (template.templateId === savedTemplate.templateId) ? savedTemplate : template)
            : [...templates, savedTemplate];

        applyTemplates(nextTemplates);
        setSelectedTemplateId(savedTemplate.templateId);
        setDialogMode("");
    };

    const handleDeleteTemplate = () => {
        if (selectedTemplate == null) {
            return;
        }

        const remainingTemplates = templates.filter(template => (template.templateId !== selectedTemplate.templateId));
        applyTemplates(remainingTemplates);
        setSelectedTemplateId(null);
        setDialogMode("");
    };

    const deleteDialog = ((selectedTemplate == null) || (dialogMode !== "delete")) ? null : (
        <Dialog open onClose={handleCloseSubDialog}>
            <DialogTitle>Delete DDL template?</DialogTitle>
            <DialogContent>
                <DialogContentText>
                    Are you sure to delete the DDL template {`'${selectedTemplate.name}'`} ?
                </DialogContentText>
            </DialogContent>
            <DialogActions>
                <Button onClick={handleCloseSubDialog}>Cancel</Button>
                <Button variant="contained" color="error" ref={deleteFocusRef} disabled={isLocked}
                    onClick={handleDeleteTemplate}>
                    Delete
                </Button>
            </DialogActions>
        </Dialog>
    );

    const showEditDialog = (dialogMode === "add") || ((dialogMode === "edit") && (selectedTemplate != null));

    return (<>
        <Dialog fullWidth maxWidth="lg" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}>
            <DialogTitle>DDL Templates</DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    {mainPanel}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
        {showEditDialog && (
            <TableDdlTemplateEditDialog
                isOpen={showEditDialog}
                template={(dialogMode === "edit") ? selectedTemplate : null}
                onSave={handleSaveTemplate}
                onClose={handleCloseSubDialog} />
        )}
        {deleteDialog}
    </>);
};

const BASE_ROW_STYLE = {
    height: "43px",
    "&:nth-of-type(odd)": { backgroundColor: "action.hover" }
};

const MONOSPACE_INPUT_SX = { fontFamily: "monospace" } as const;

const moveTemplate = (
    templates: TableDdlTemplateModel[], fromIndex: number, toIndex: number
): TableDdlTemplateModel[] => {
    const remained = templates.filter((_, index) => (index !== fromIndex));
    return [...remained.slice(0, toIndex), templates[fromIndex], ...remained.slice(toIndex)];
};

const initTemplateDetailPanel = (template: TableDdlTemplateModel | null) => {
    if (template == null) {
        return (
            <Box sx={{
                textAlign: "center", display: "flex",
                flexDirection: "column", justifyContent: "center", height: "100%"
            }}>
                <Typography variant="body2" gutterBottom>Select DDL template.</Typography>
            </Box>
        );
    }

    return (
        <Stack direction="column" spacing={2}>
            <ResizableTextField variant="outlined" label="Prologue (output once)" rows={6}
                slotProps={{ input: { readOnly: true, sx: MONOSPACE_INPUT_SX } }}
                value={template.prologue} />
            <ResizableTextField variant="outlined" label="Per-table query" rows={6}
                slotProps={{ input: { readOnly: true, sx: MONOSPACE_INPUT_SX } }}
                value={template.tableQuery} />
        </Stack>
    );
};

type TableDdlTemplateEditDialogProps = {
    isOpen: boolean;
    /** The template being edited; null creates a new one. */
    template: TableDdlTemplateModel | null;
    onSave: (template: TableDdlTemplateModel) => void;
    onClose: () => void;
};

const TableDdlTemplateEditDialog = ({ isOpen, template, onSave, onClose }: TableDdlTemplateEditDialogProps) => {
    const [name, setName] = React.useState(template?.name ?? "");
    const [tableNamePattern, setTableNamePattern] = React.useState(template?.tableNamePattern ?? "");
    const [columnNamePattern, setColumnNamePattern] = React.useState(template?.columnNamePattern ?? "");
    const [prologue, setPrologue] = React.useState(template?.prologue ?? "");
    const [tableQuery, setTableQuery] = React.useState(template?.tableQuery ?? "");
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const trimmedName = name.trim();
    const patternMessage = findInvalidPatternMessage([tableNamePattern, columnNamePattern]);
    const editValueValidated = (trimmedName.length > 0) && (patternMessage == null);

    const handleCompleted = () => {
        if (editValueValidated === false) {
            return;
        }

        const savedTemplate = (template == null)
            ? TableDdlTemplateModel.create({ name: trimmedName, tableNamePattern, columnNamePattern, prologue, tableQuery })
            : template.update({ name: trimmedName, tableNamePattern, columnNamePattern, prologue, tableQuery });

        onSave(savedTemplate);
    };

    return (
        <DraggableDialog layoutName="ddl-template-edit" fullWidth maxWidth="md" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle>{(template == null) ? "Add DDL Template" : "Edit DDL Template"}</DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    <TextField inputRef={autoFocusRef} required fullWidth variant="outlined"
                        label="Name" value={name} disabled={isLocked}
                        onChange={event => setName(event.target.value)} />
                    <Stack direction="row" spacing={2}>
                        <TextField fullWidth variant="outlined" label="Table name regex" disabled={isLocked}
                            helperText="Empty = all tables. The whole physical table name must match."
                            value={tableNamePattern} onChange={event => setTableNamePattern(event.target.value)} />
                        <TextField fullWidth variant="outlined" label="Column name regex" disabled={isLocked}
                            helperText={"Empty = any. The table must have a column whose whole physical name matches."}
                            value={columnNamePattern} onChange={event => setColumnNamePattern(event.target.value)} />
                    </Stack>

                    {(patternMessage != null) && (
                        <Alert severity="warning">Invalid regular expression: {patternMessage}</Alert>
                    )}

                    <ResizableTextField variant="outlined" rows={4} disabled={isLocked}
                        label="Prologue (output once per template; placeholders are not replaced)"
                        slotProps={{ input: { sx: MONOSPACE_INPUT_SX } }}
                        value={prologue} onChange={event => setPrologue(event.target.value)} />
                    <ResizableTextField variant="outlined" rows={6} label="Per-table query" disabled={isLocked}
                        slotProps={{ input: { sx: MONOSPACE_INPUT_SX } }}
                        value={tableQuery} onChange={event => setTableQuery(event.target.value)} />
                    <PlaceholderGuide />
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" disabled={isLocked || (editValueValidated === false)}
                    onClick={handleCompleted}>OK</Button>
            </DialogActions>
        </DraggableDialog>
    );
};

const findInvalidPatternMessage = (patterns: string[]): string | null => {
    const compilations = patterns.map(pattern => TableDdlTemplateModel.compilePattern(pattern));
    const invalid = compilations.find(compilation => (compilation.status === "invalid"));

    return (invalid?.status === "invalid") ? invalid.message : null;
};

const PlaceholderGuide = () => {
    // ダイアログ全体は選択不可だが、placeholder や例をコピーして貼れるよう説明だけ選択可能にする。
    return (
        <Alert severity="info" icon={false} sx={{ userSelect: "text" }}>
            <Typography variant="subtitle2" gutterBottom>Placeholders</Typography>
            {PLACEHOLDER_GUIDES.map(guide => (
                <Typography key={guide.placeholder} variant="body2" sx={{ mb: 0.5 }}>
                    <Box component="code" sx={MONOSPACE_INPUT_SX}>{guide.placeholder}</Box>
                    {` — ${guide.description} e.g. ${guide.example}`}
                </Typography>
            ))}
            <Typography variant="body2" sx={{ mt: 1 }}>Placeholders apply to Per-table query only.</Typography>
        </Alert>
    );
};

// テンプレート文字列リテラルではなく通常の文字列にするため、${...} を展開させない。
const PLACEHOLDER_GUIDES = [
    {
        placeholder: "${table}",
        description: "Table reference with schema, quoted if needed.",
        example: "public.\"user\""
    },
    {
        placeholder: "${simpleTable}",
        description: "Physical name only: no schema, never quoted. Use it to build names, e.g. trg_${simpleTable}_updated_at.",
        example: "user"
    },
    {
        placeholder: "${schema}",
        description: "Schema name, quoted if needed. Empty when the table has no schema.",
        example: "public"
    },
    {
        placeholder: "${column}",
        description: "Column matched by \"Column name regex\", quoted if needed. Not replaced when the column regex is empty.",
        example: "updated_at"
    }
] as const;

export default TableDdlTemplateView;
