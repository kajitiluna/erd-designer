import React from "react";
import {
    Alert, Box, Button, Checkbox, DialogActions, DialogContent, DialogTitle, Divider, Stack, TextField, Typography
} from "@mui/material";
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { Trans, useLingui } from "@lingui/react/macro";

import DraggableDialog from "~/components/DraggableDialog";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import ThemePreferenceContext from "~/context/ThemePreferenceContext";
import useEditLocked from "~/context/useEditLocked";
import type { ColorTheme } from "~/models/ColorValue";
import ErdDocument from "~/models/ErdDocument";
import ColorValue from "~/models/ColorValue";
import PerspectiveModel from "~/models/PerspectiveModel";
import EditLockNotice from "~/features/editor/EditLockNotice";
import { SELECTED_CELL_COLOR, initHandleCloseDialog } from "~/features/editor/support";
import EdgedIconButton from "~/components/EdgedIconButton";
import RowKeyNavigation from "~/components/keyboard/RowKeyNavigation";
import useRowFocusRequest from "~/components/keyboard/useRowFocusRequest";
import ResizableTextField from "~/components/ResizableTextField";
import { handlePreventMouseEvent } from "~/features/canvas/support";

type PerspectiveViewProps = {
    isOpen: boolean;
    onClose: () => void;
};

const PerspectiveView = ({ isOpen, onClose }: PerspectiveViewProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { colorTheme } = React.useContext(ThemePreferenceContext);

    const erdDocument: ErdDocument = documentsHolder.current();
    const erdSettingModel = erdDocument.erdSettingModel;

    const isLocked = useEditLocked();
    const [perspectiveModels, setPerspectiveModels] = React.useState(erdSettingModel.getPerspectiveModels());

    const [isOpenEditDialog, setOpenEditDialog] = React.useState<boolean>(false);
    const [targetPerspective, setTargetPerspective] = React.useState<PerspectiveModel | null>(null);

    const [draggingStartIndex, setDraggingStartIndex] = React.useState<number | null>(null);
    const [draggingOverIndex, setDraggingOverIndex] = React.useState<number | null>(null);

    // スクロール連動のためのref
    const headerScrollRef = React.useRef<HTMLDivElement>(null);
    const columnScrollRef = React.useRef<HTMLDivElement>(null);
    // 並べ替えで列が入れ替わるとフォーカスを失うため、動かした列へ描画後に戻す。
    const { containerRef: recordsRef, requestFocus } = useRowFocusRequest<HTMLDivElement>();

    const tableViewModels = erdDocument.getTableViewModels()
        .sort((first, second) =>
            first.tableModel.physicalName.localeCompare(second.tableModel.physicalName)
        );
    const { frontMemos, backMemos } = erdDocument.getMemoViewModels();

    const selectedIndex = (targetPerspective == null) ? -1
        : perspectiveModels.findIndex(target =>
            (target.perspectiveId === targetPerspective.perspectiveId));

    // Tab 移動で止まる列は常に1つ(未選択なら先頭)。列数ぶん Tab 停止が増えるのを避けるための roving tabindex。
    const focusableIndex = (selectedIndex < 0) ? 0 : selectedIndex;

    const initDragEventHandler = (perspectiveIndex: number) => {
        const handleDragStart = (event: React.DragEvent) => {
            setDraggingStartIndex(perspectiveIndex);
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData('text/html', '');
        };

        const handleDragOver = (event: React.DragEvent) => {
            event.preventDefault();

            setDraggingOverIndex(previous => {
                if (previous === perspectiveIndex) {
                    return previous;
                }

                event.dataTransfer.dropEffect = "move";
                return perspectiveIndex;
            });
        };

        const handleDrop = (event: React.DragEvent) => {
            event.preventDefault();

            if ((draggingStartIndex == null) || (draggingStartIndex === perspectiveIndex)) {
                return;
            }

            setPerspectiveModels(previous => {
                const nextPerspectiveModels = [...previous];
                nextPerspectiveModels.splice(draggingStartIndex, 1);
                nextPerspectiveModels.splice(perspectiveIndex, 0, previous[draggingStartIndex]);

                return nextPerspectiveModels;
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

    const isSelectedPerspective = (perspectiveIndex: number) => {
        if (targetPerspective == null) {
            return false;
        }

        return (perspectiveModels[perspectiveIndex].perspectiveId === targetPerspective.perspectiveId);
    };

    const initHeaderCellStyle = (perspectiveIndex: number) => {
        const style: React.CSSProperties = {
            textAlign: "center",
            paddingLeft: "8px",
            paddingRight: "8px",
            minWidth: "96px",
            maxWidth: "96px",
            minHeight: "48px",
            maxHeight: "48px",
            cursor: "pointer"
        };

        if (draggingStartIndex === perspectiveIndex) {
            return { ...style, opacity: 0.5 };
        }
        if ((draggingOverIndex === perspectiveIndex) && (draggingStartIndex !== null)) {
            return { ...style, backgroundColor: 'lightblue' };
        }

        const isSelected = isSelectedPerspective(perspectiveIndex);
        return isSelected ? { ...style, backgroundColor: SELECTED_CELL_COLOR } : style;
    };

    const initRecordClickHandler = (perspective: PerspectiveModel) => {
        const recordActions = initRecordActions(perspective);

        return {
            onClick: recordActions.select,
            onDoubleClick: recordActions.edit
        };
    };

    const initRecordActions = (perspective: PerspectiveModel) => {
        const handleSelected = () => {
            const nextPerspective = (perspective !== targetPerspective)
                ? perspective : null;
            setTargetPerspective(nextPerspective);
        }
        const handleEditPerspective = () => {
            setTargetPerspective(perspective);
            setOpenEditDialog(true);
        };

        return { select: handleSelected, edit: handleEditPerspective };
    };

    // パースペクティブは横並びの列なので、列そのものを roving tabindex の対象にして左右キーで移動する。
    const initRecordKeyDownHandler = (perspective: PerspectiveModel, perspectiveIndex: number) => {
        const recordActions = initRecordActions(perspective);

        const selectRecordAt = (targetIndex: number) => {
            const targetPerspectiveModel = perspectiveModels[targetIndex];
            if (targetPerspectiveModel != null) {
                setTargetPerspective(targetPerspectiveModel);
            }
        };

        const handleReorder = (shift: (1 | -1)) => {
            reorderPerspectiveByKeyboard(perspectiveIndex, shift);
        };

        return RowKeyNavigation.initHandleKeyDown({
            orientation: "horizontal", index: perspectiveIndex, lastIndex: perspectiveModels.length - 1,
            selectAt: selectRecordAt, onSelect: recordActions.select, onActivate: recordActions.edit,
            onReorder: isLocked ? undefined : handleReorder
        });
    };

    const initRecordHeaderCell = (perspective: PerspectiveModel, perspectiveIndex: number) => {
        const handleChanged = (event: React.ChangeEvent<HTMLInputElement>) => {
            event.stopPropagation();

            const checked = event.target.checked;
            const nextContainIds = checked ? [...viewIds] : [];
            const nextPerspective = perspective.updateAllContainIds(nextContainIds);
            if (nextPerspective === perspective) {
                return;
            }

            setPerspectiveModels(previousModels => {
                return previousModels.map(previous =>
                    (previous.perspectiveId === nextPerspective.perspectiveId)
                        ? nextPerspective : previous
                );
            });
        };

        return (
            <Stack key={`perspective-table_header-${perspectiveIndex}`}
                direction="column" sx={{
                    alignItems: "center",
                    justifyContent: "center",
                    ...BASE_CELL_STYLE,
                    ...initHeaderCellStyle(perspectiveIndex)
                }} {...initRecordClickHandler(perspective)}>
                <Box sx={RECORD_TITLE_STYLE}>{perspective.perspectiveName}</Box>
                <Checkbox size="small" sx={{ padding: "4px" }} disabled={isLocked}
                    onClick={handlePreventMouseEvent}
                    onDoubleClick={handlePreventMouseEvent}
                    onChange={handleChanged} />
            </Stack>
        );
    };

    const tableKind = t({ message: "table", context: "kind" });
    const memoKind = t({ message: "memo", context: "kind" });

    const tableHeader = (
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "flex-start" }}>
            <Box sx={initHeaderStyle(KIND_COLUMN_WIDTH)}><Trans context="kind">Type</Trans></Box>
            <Box sx={initHeaderStyle(170)}><Trans>Name</Trans></Box>
            <Box ref={headerScrollRef} sx={{ overflow: "hidden" }}>
                <Stack direction="row" sx={{ alignItems: "center", justifyContent: "flex-start" }}>
                    {perspectiveModels.map((perspective, index) => initRecordHeaderCell(perspective, index))}
                </Stack>
            </Box>
        </Stack>
    );

    const attributeHeaders = (
        <Stack direction="column" sx={{ alignItems: "center", justifyContent: "flex-start" }}>
            {tableViewModels.map((tableView, index) =>
                initAttributeHeadCell(`table-${index}`, tableKind, tableView.tableModel.physicalName,
                    tableView.headerColor.background, tableView.headerColor.foreground, colorTheme)
            )}
            {backMemos.map((memoView, index) =>
                initAttributeHeadCell(`back-memo-${index}`, memoKind, memoView.memo,
                    memoView.backgroundColor, memoView.foregroundColor, colorTheme))}
            {frontMemos.map((memoView, index) =>
                initAttributeHeadCell(`front-memo-${index}`, memoKind, memoView.memo,
                    memoView.backgroundColor, memoView.foregroundColor, colorTheme)
            )}
        </Stack>
    );

    const viewIds = [
        ...tableViewModels.map(model => model.tableId),
        ...backMemos.map(model => model.memoId),
        ...frontMemos.map(model => model.memoId)
    ];

    const initHandleChange = (perspective: PerspectiveModel, viewId: string) => {
        return (event: React.ChangeEvent<HTMLInputElement>) => {
            event.stopPropagation();

            const checked = event.target.checked;

            setPerspectiveModels(previous => {
                const nextPerspectives = [...previous];

                for (const [index, target] of nextPerspectives.entries()) {
                    if (target.perspectiveId !== perspective.perspectiveId) {
                        continue;
                    }

                    nextPerspectives[index] =
                        target.updateContainId(viewId, checked ? "add" : "remove");
                    break;
                }

                return nextPerspectives;
            });
        };
    };

    const initCurrentCellStyle = (perspectiveIndex: number) => {
        if (draggingOverIndex === perspectiveIndex) {
            return { backgroundColor: 'lightblue' };
        }

        const isSelected = isSelectedPerspective(perspectiveIndex);
        const baseStyle = isSelected ? { backgroundColor: SELECTED_CELL_COLOR }
            : ((perspectiveIndex % 2 === 1) ? { backgroundColor: "action.hover" } : {});

        if (draggingStartIndex === perspectiveIndex) {
            return { ...baseStyle, opacity: 0.5 };
        }

        return baseStyle;
    };

    const initRecordBox = (perspective: PerspectiveModel, perspectiveIndex: number) => {
        const cellStyle: React.CSSProperties = {
            ...BASE_CELL_STYLE,
            paddingLeft: "8px",
            paddingRight: "8px",
            minWidth: "96px",
            maxWidth: "96px",
            justifyContent: "center",
            ...initCurrentCellStyle(perspectiveIndex),
            textAlign: "center",
            cursor: "pointer"
        };

        const cells = viewIds.map(viewId => (
            <Box key={`perspective-record_${perspective.perspectiveId}-${viewId}`}
                sx={cellStyle} {...initRecordClickHandler(perspective)}>
                <Checkbox checked={perspective.containsModel(viewId)} disabled={isLocked}
                    onClick={handlePreventMouseEvent}
                    onDoubleClick={handlePreventMouseEvent}
                    onChange={initHandleChange(perspective, viewId)} />
            </Box>
        ));

        return (
            <Stack key={`perspective-record_${perspective.perspectiveId}`}
                direction="column" sx={{ alignItems: "center", justifyContent: "center" }}
                draggable={(isLocked === false) && (perspectiveModels.length > 1)}
                tabIndex={(perspectiveIndex === focusableIndex) ? 0 : -1}
                onKeyDown={initRecordKeyDownHandler(perspective, perspectiveIndex)}
                {...initDragEventHandler(perspectiveIndex)}>
                {cells}
            </Stack>
        );
    };

    const handleScroll = () => {
        if ((headerScrollRef.current == null) || (columnScrollRef.current == null)) {
            return;
        }

        headerScrollRef.current.scrollLeft = columnScrollRef.current.scrollLeft;
    };

    const settingTable = (perspectiveModels.length > 0) ? (
        <Stack direction="column" sx={{ overflow: 'hidden' }}>
            {tableHeader}
            <Box sx={SCROLL_STYLE}>
                <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "flex-start" }}>
                    <Box sx={{
                        position: 'sticky', left: 0, zIndex: 1,
                        borderRight: '1px solid var(--mui-palette-erd-cellBorder)'
                    }}>
                        {attributeHeaders}
                    </Box>
                    <Box ref={columnScrollRef} onScroll={handleScroll} sx={{ overflow: 'auto' }}>
                        <Stack ref={recordsRef} direction="row"
                            sx={{ alignItems: "flex-start", justifyContent: "flex-start" }}>
                            {perspectiveModels.map((perspectiveModel, index) => initRecordBox(perspectiveModel, index))}
                        </Stack>
                    </Box>
                </Stack>
            </Box>
        </Stack>
    ) : (<>
        <Typography><Trans>No perspectives.</Trans></Typography>
        <Alert severity="info">
            <Trans>Perspectives help you:</Trans><br />
            - <Trans>Group tables and memos by functionality</Trans><br />
            - <Trans>Display only relevant information</Trans><br />
            - <Trans>Manage multiple views of your design</Trans>
        </Alert>
    </>);

    const handleAddPerspective = () => {
        setTargetPerspective(null);
        setOpenEditDialog(true);
    };

    const initHandleShiftColumn = (shift: (1 | -1)) => {
        return () => {
            shiftPerspectiveAt(selectedIndex, shift);
        };
    };

    // 列は描画し直されるとフォーカスを失うため、移動先の位置を描画後にフォーカスし直す。
    const reorderPerspectiveByKeyboard = (index: number, shift: (1 | -1)) => {
        setTargetPerspective(perspectiveModels[index]);

        const shifted = shiftPerspectiveAt(index, shift);
        if (shifted) {
            requestFocus(index + shift);
        }
    };

    const shiftPerspectiveAt = (index: number, shift: (1 | -1)): boolean => {
        if ((index < 0) || (index + shift < 0) || (index + shift >= perspectiveModels.length)) {
            return false;
        }

        setPerspectiveModels(previous => {
            const nextModels = [...previous]
            nextModels[index] = previous[index + shift];
            nextModels[index + shift] = previous[index];

            return nextModels;
        });

        return true;
    };

    const handleRemoveIndex = () => setPerspectiveModels(
        previousModels => previousModels.filter((_, indexIndex) => (selectedIndex !== indexIndex))
    );

    const operationPanel = (
        <Stack direction="row" sx={{ justifyContent: "space-between", margin: 1, marginBottom: 0.5 }}>
            <EdgedIconButton tooltip={t`Add perspective`} withText disabled={isLocked}
                onClick={handleAddPerspective}>
                <AddIcon />
            </EdgedIconButton>

            <Stack direction="row" spacing={2} sx={{ justifyContent: "flex-end" }}>
                <EdgedIconButton tooltip={t`Edit perspective`} disabled={selectedIndex < 0}
                    onClick={() => setOpenEditDialog(true)}>
                    <EditIcon fontSize="small" />
                </EdgedIconButton>
                <EdgedIconButton tooltip={t`Move forward`} disabled={isLocked || (selectedIndex <= 0)}
                    onClick={initHandleShiftColumn(-1)}>
                    <ArrowBackIcon fontSize="small" />
                </EdgedIconButton>
                <EdgedIconButton tooltip={t`Move backward`}
                    disabled={isLocked || (selectedIndex < 0) || (selectedIndex >= perspectiveModels.length - 1)}
                    onClick={initHandleShiftColumn(1)}>
                    <ArrowForwardIcon fontSize="small" />
                </EdgedIconButton>
                <EdgedIconButton tooltip={t`Remove perspective`} disabled={isLocked || (selectedIndex < 0)}
                    onClick={handleRemoveIndex}>
                    <DeleteIcon fontSize="small" />
                </EdgedIconButton>
            </Stack>
        </Stack>
    );

    const handleCompleted = () => {
        const nextErdSettingModel = erdSettingModel.update({ perspectiveModels });

        const loggingMessage = "Update perspective setting: " +
            JSON.stringify({ before: erdSettingModel.getPerspectiveModels(), after: perspectiveModels });
        documentsHolder.updateErdSetting(nextErdSettingModel, loggingMessage);

        onClose();
    };

    return (
        <DraggableDialog layoutName="perspective-view" fullWidth maxWidth="lg" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle><Trans>Perspective</Trans></DialogTitle>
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
            {isOpenEditDialog && <PerspectiveEditDialog
                isOpen={isOpenEditDialog}
                perspectiveModel={targetPerspective}
                onUpdatePerspective={setPerspectiveModels}
                onClose={() => setOpenEditDialog(false)}
            />}
        </DraggableDialog>
    );
};

const BASE_CELL_STYLE: React.CSSProperties = {
    display: "flex",
    borderBottomColor: "var(--mui-palette-erd-cellBorder)",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    borderCollapse: "separate",
    padding: "6px 16px",
    alignItems: "center",
    textAlign: "left",
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
    fontSize: "0.875rem",
    fontWeight: 400,
    lineHeight: 1.43,
    letterSpacing: "0.01071em",
    minHeight: "30px",
    maxHeight: "30px"
} as const;

// 日本語の「テーブル」が折り返さない幅
const KIND_COLUMN_WIDTH = 60;

const initHeaderStyle = (width: number): React.CSSProperties => {
    return {
        ...BASE_CELL_STYLE,
        minWidth: `${width}px`,
        maxWidth: `${width}px`,
        minHeight: "48px",
        maxHeight: "48px"
    };
};

const initAttributeHeadCell = (
    keyPrefix: string, recordType: string, recordName: string,
    background: ColorValue, foreground: ColorValue, colorTheme: ColorTheme
) => {
    return (
        <Stack key={`perspective-table_attribute_${keyPrefix}`} direction="row" >
            <Box sx={initTitleStyle(KIND_COLUMN_WIDTH, background, foreground, colorTheme)}>{recordType}</Box>
            <Box sx={{
                ...initTitleStyle(170, background, foreground, colorTheme),
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
            }}>{recordName}</Box>
        </Stack>
    );
};

const RECORD_TITLE_STYLE = {
    maxHeight: "24px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
} as const;

const initTitleStyle = (
    width: number, backgroundColor: ColorValue, foregroundColor: ColorValue, colorTheme: ColorTheme
): React.CSSProperties => {
    return {
        ...BASE_CELL_STYLE,
        minWidth: `${width}px`,
        maxWidth: `${width}px`,
        backgroundColor: backgroundColor.toRgba(colorTheme),
        color: foregroundColor.toRgba(colorTheme)
    };
};

const SCROLL_STYLE = {
    overflow: 'auto',
    '&::-webkit-scrollbar': { width: '8px', },
    '&::-webkit-scrollbar-track': { background: 'var(--mui-palette-erd-scrollbarTrack)', },
    '&::-webkit-scrollbar-thumb': { background: 'var(--mui-palette-erd-scrollbarThumb)', borderRadius: '4px', },
    '&::-webkit-scrollbar-thumb:hover': { background: 'var(--mui-palette-erd-scrollbarThumbHover)', }
} as const;

type PerspectiveEditDialogProps = {
    isOpen: boolean,
    perspectiveModel?: PerspectiveModel | null,
    onUpdatePerspective: (updateFunction: ((previous: PerspectiveModel[]) => PerspectiveModel[])) => void,
    onClose: () => void
};

const PerspectiveEditDialog = ({
    isOpen, perspectiveModel: perspective, onUpdatePerspective, onClose
}: PerspectiveEditDialogProps) => {
    const { t } = useLingui();
    const [perspectiveName, setPerspectiveName] = React.useState<string>(perspective ? perspective.perspectiveName : "");
    const [description, setDescription] = React.useState<string>(perspective ? perspective.description : "");
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const editValueValidated = (perspectiveName.length > 0);

    const handleCompleted = () => {
        if (editValueValidated === false) {
            return;
        }

        onUpdatePerspective(previousModels => {
            if (perspective == null) {
                return [...previousModels, PerspectiveModel.create(perspectiveName, description)];
            }

            const nextPerspectiveModel = perspective.update(perspectiveName, description);

            return previousModels.map(previous =>
                (previous.perspectiveId === perspective.perspectiveId)
                    ? nextPerspectiveModel : previous
            );
        });

        onClose();
    };

    return (
        <DraggableDialog layoutName="perspective-edit" fullWidth maxWidth="sm" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
                onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle><Trans>Edit Perspective</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    <TextField inputRef={autoFocusRef} required fullWidth variant="outlined"
                        label={t`Perspective Name`} value={perspectiveName} disabled={isLocked}
                        onChange={event => setPerspectiveName(event.target.value)} />
                    <ResizableTextField variant="outlined" label={t`Description`} rows={3} disabled={isLocked}
                        value={description}
                        onChange={event => setDescription(event.target.value)} />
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

export default PerspectiveView;
