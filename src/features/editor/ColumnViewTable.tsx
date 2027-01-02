import React from "react";
import { Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import CheckIcon from "@mui/icons-material/Check";
import DataObjectIcon from '@mui/icons-material/DataObject';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd';
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import { Trans, useLingui } from "@lingui/react/macro";

import ForeignKeyIcon from "~/components/icons/ForeignKeyIcon";
import PrimaryKeyIcon from "~/components/icons/PrimaryKeyIcon";
import EdgedIconButton from "~/components/EdgedIconButton";
import RowKeyNavigation from "~/components/keyboard/RowKeyNavigation";
import useRowFocusRequest from "~/components/keyboard/useRowFocusRequest";
import ColumnGroupModel from "~/models/database/ColumnGroupModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import { ColumnShareModelStorageContext } from "~/context/ColumnShareModelStorageContext";
import { overrideColumnName } from "~/models/database/support";
import ColumnEditDialog from "~/features/editor/ColumnEditDialog";
import { ColumnWrapModel, SELECTED_CELL_COLOR } from "~/features/editor/support";
import ColumnGroupView from "~/features/editor/ColumnGroupView";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import StructColumnEditDialog from "~/features/editor/StructColumnEditDialog";

type ColumnViewTableProps = {
    columnWrapModels: ColumnWrapModel[],
    availableColumnGroup: boolean,
    availableKeyConstraints?: boolean,
    structNestCount?: number,
    ancestorStructShareIds?: readonly string[],
    isChildRelation: (columnModelId: string) => boolean,
    isEditableColumnType: (columnModel: SimpleColumnModel) => boolean,
    onUpdateColumnWrapModels: (updateFunction: ((previous: ColumnWrapModel[]) => ColumnWrapModel[])) => void,
    onUpdateCheckExpression: (updateFunction: ((previous: string) => string)) => void
};

type ColumnEditModeType = "column" | "add_struct" | "edit_struct" | "add_group" | "edit_group" | "";

const ColumnViewTable = ({
    columnWrapModels, availableColumnGroup, availableKeyConstraints = true, structNestCount = 0,
    ancestorStructShareIds = [],
    isChildRelation, isEditableColumnType, onUpdateColumnWrapModels, onUpdateCheckExpression
}: ColumnViewTableProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { columnShareStorage } = React.useContext(ColumnShareModelStorageContext);
    const isLocked = useEditLocked();

    const [selectedWrappedModel, setSelectedWrappedModel] = React.useState<ColumnWrapModel | null>(null);
    const [editMode, setEditMode] = React.useState<ColumnEditModeType>("");

    const [dragState, setDragState] = React.useState<ColumnDragState>(IDLE_DRAG_STATE);

    // 削除ボタンは選択が外れると無効化されフォーカスを失うため、削除後に残った行へフォーカスを戻す。
    const { containerRef: tableBodyRef, requestFocus } = useRowFocusRequest<HTMLTableSectionElement>();

    const erdDocument = documentsHolder.current();
    const database = erdDocument.getDatabase();

    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();
    // 名前列 + Type + NotNull + Unique。空行はさらに選択セル (と PK/FK) を跨ぐ。
    const groupRowSpan = withLogicalName ? 5 : 4;
    const emptyRowSpan = groupRowSpan + (availableKeyConstraints ? 3 : 1);

    const selectedIndex: number = (selectedWrappedModel == null) ? -1
        : columnWrapModels.findIndex(wrappedModel => {
            if (wrappedModel.modelType !== selectedWrappedModel.modelType) {
                return false;
            }

            if ((wrappedModel.modelType === "single") && (selectedWrappedModel.modelType === "single")
                && (wrappedModel.columnModel.columnModelId === selectedWrappedModel.columnModel.columnModelId)) {
                return true;
            }

            if ((wrappedModel.modelType === "group") && (selectedWrappedModel.modelType === "group")
                && (wrappedModel.columnGroupModel.columnGroupId === selectedWrappedModel.columnGroupModel.columnGroupId)) {
                return true;
            }

            if ((wrappedModel.modelType === "struct") && (selectedWrappedModel.modelType === "struct")
                && (wrappedModel.columnModel.columnModelId === selectedWrappedModel.columnModel.columnModelId)) {
                return true;
            }

            return false;
        });

    // Tab 移動で止まる行は常に1つ(未選択なら先頭行)。行数ぶん Tab 停止が増えるのを避けるための roving tabindex。
    const focusableIndex = (selectedIndex < 0) ? 0 : selectedIndex;

    // 挿入先は行そのものではなく行と行の間なので、ドロップ位置の境界線だけを描き、行の見た目は変えない。
    const insertionBoundary = (dragState.status === "dragging") ? visibleInsertionBoundary(dragState) : null;

    const initRowStyle = (targetIndex: number) => {
        const rowStyle = (selectedIndex === targetIndex)
            ? { backgroundColor: SELECTED_CELL_COLOR, height: "33px" } : BASE_ROW_STYLE;
        const insertionLineStyle = initInsertionLineStyle(insertionBoundary, targetIndex, columnWrapModels.length);

        if ((dragState.status === "dragging") && (dragState.startIndex === targetIndex)) {
            return { ...rowStyle, ...insertionLineStyle, opacity: 0.2 };
        }

        return { ...rowStyle, ...insertionLineStyle };
    };

    const initColumnModelRow = (columnWrapModel: ColumnWrapModel, targetIndex: number) => {
        let cells;
        if (columnWrapModel.modelType === "single") {
            cells = doInitSingleColumnRow(columnWrapModel.columnModel);
        } else if (columnWrapModel.modelType === "struct") {
            cells = doInitStructColumnRow(columnWrapModel.columnModel);
        } else {
            cells = doInitGroupColumnRow(columnWrapModel.columnGroupModel);
        }

        const handleRowClicked = () => {
            setSelectedWrappedModel((selectedWrappedModel !== columnWrapModel) ? columnWrapModel : null);
        };

        const handleEditColumn = () => {
            setSelectedWrappedModel(columnWrapModel);
            setEditMode(TO_EDIT_MODE[columnWrapModel.modelType]);
        };

        const handleDragStart = (event: React.DragEvent) => {
            setDragState({ status: "dragging", startIndex: targetIndex, insertionBoundary: null });
            event.dataTransfer.effectAllowed = "move";
        };

        // この表の行をドラッグしている間だけドロップを受け付ける。ファイル等の外部からのドラッグは対象外。
        const dropHandlers = (dragState.status === "dragging") ? initDropHandlers(dragState, targetIndex) : {};

        const handleDragEnd = () => {
            setDragState(IDLE_DRAG_STATE);
        };

        const selectRowAt = (nextIndex: number) => {
            const wrapModel = columnWrapModels[nextIndex];
            if (wrapModel != null) {
                setSelectedWrappedModel(wrapModel);
            }
        };

        const handleReorder = (shift: (1 | -1)) => {
            reorderColumnByKeyboard(targetIndex, shift);
        };

        const handleRemove = () => {
            removeColumnIfAllowed(targetIndex);
        };

        const handleKeyDown = RowKeyNavigation.initHandleKeyDown({
            orientation: "vertical", index: targetIndex, lastIndex: columnWrapModels.length - 1,
            selectAt: selectRowAt, onSelect: handleRowClicked, onActivate: handleEditColumn,
            onReorder: isLocked ? undefined : handleReorder, onRemove: isLocked ? undefined : handleRemove
        });

        return (
            <TableRow key={`column-view-${targetIndex}`}
                sx={initRowStyle(targetIndex)} style={{ cursor: 'pointer' }}
                draggable={(isLocked === false) && (columnWrapModels.length > 1)}
                tabIndex={(targetIndex === focusableIndex) ? 0 : -1}
                onDragStart={handleDragStart} {...dropHandlers} onDragEnd={handleDragEnd}
                onClick={handleRowClicked} onDoubleClick={handleEditColumn} onKeyDown={handleKeyDown}>
                <TableCell align="center">{(selectedIndex === targetIndex) && "✔"}</TableCell>
                {cells}
            </TableRow>
        );
    };

    const initDropHandlers = (draggingColumn: DraggingColumn, targetIndex: number) => {
        const handleDragOver = (event: React.DragEvent<HTMLElement>) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";

            const nextBoundary = insertionBoundaryAt(event, targetIndex);
            if (nextBoundary !== draggingColumn.insertionBoundary) {
                setDragState({ ...draggingColumn, insertionBoundary: nextBoundary });
            }
        };

        const handleDrop = (event: React.DragEvent<HTMLElement>) => {
            event.preventDefault();

            const startIndex = draggingColumn.startIndex;
            const movedIndex = toMovedIndex(startIndex, insertionBoundaryAt(event, targetIndex));
            setDragState(IDLE_DRAG_STATE);
            if (movedIndex === startIndex) {
                return;
            }

            onUpdateColumnWrapModels(previous => {
                const nextColumnWrapModels = [...previous];
                nextColumnWrapModels.splice(startIndex, 1);
                nextColumnWrapModels.splice(movedIndex, 0, previous[startIndex]);

                return nextColumnWrapModels
            });
        };

        return { onDragOver: handleDragOver, onDrop: handleDrop };
    };

    // dragleave は行やセルの境目を越えるたびにも発生するため、行ではなく tbody で受け、
    // 移動先が tbody の外のときだけ挿入線を消す。表の外では落としても並びは変わらないので、線を残さない。
    const handleBodyDragLeave = (event: React.DragEvent<HTMLElement>) => {
        if (dragState.status !== "dragging") {
            return;
        }

        if (isPointerStillInside(event)) {
            return;
        }

        setDragState({ ...dragState, insertionBoundary: null });
    };

    const columnViewHeader = (
        <TableHead>
            <TableRow>
                <TableCell sx={{ width: "5px", paddingRight: "8px" }} align="center"></TableCell>
                {availableKeyConstraints && (<>
                    <TableCell sx={{ width: "10px" }} align="center">PK</TableCell>
                    <TableCell sx={{ width: "10px" }} align="center">FK</TableCell>
                </>)}
                <TableCell><Trans>Physical Name</Trans></TableCell>
                {withLogicalName && (<TableCell><Trans>Logical Name</Trans></TableCell>)}
                <TableCell><Trans>Type</Trans></TableCell>
                <TableCell sx={{ width: "50px" }} align="center"><Trans>NotNull</Trans></TableCell>
                <TableCell sx={{ width: "50px" }} align="center"><Trans>Unique</Trans></TableCell>
            </TableRow>
        </TableHead>
    );

    const doInitSingleColumnRow = (columnModel: SimpleColumnModel) => {
        const columnShareModel = columnShareStorage.findColumnShare(columnModel.columnShareModelId);
        if (columnShareModel == null) {
            console.warn(`ColumnShareModel not found for columnModelId: ${columnModel.columnModelId}`);
            return (<></>);
        }

        const overrideName = overrideColumnName(columnModel, columnShareModel);
        const inChildRelation = isChildRelation(columnModel.columnModelId);

        return (<>
            {availableKeyConstraints && (<>
                <TableCell align="center">{columnModel.primaryKey && <PrimaryKeyIcon />}</TableCell>
                <TableCell align="center">{inChildRelation && <ForeignKeyIcon />}</TableCell>
            </>)}
            <TableCell>{overrideName.physicalName}</TableCell>
            {withLogicalName && (<TableCell>{overrideName.logicalName}</TableCell>)}
            <TableCell>{columnShareModel.specifiedColumnType(inChildRelation)}</TableCell>
            <TableCell align="center">
                {columnModel.notNull && <CheckIcon fontSize="small" sx={CELL_ICON_STYLE} />}
            </TableCell>
            <TableCell align="center">
                {columnModel.unique && <CheckIcon fontSize="small" sx={CELL_ICON_STYLE} />}
            </TableCell>
        </>);
    };

    const doInitGroupColumnRow = (columnGroupModel: ColumnGroupModel) => {
        return (<>
            {availableKeyConstraints && (<>
                <TableCell align="center"></TableCell>
                <TableCell align="center"></TableCell>
            </>)}
            <TableCell colSpan={groupRowSpan}>{columnGroupModel.groupName}</TableCell>
        </>);
    }

    const doInitStructColumnRow = (columnModel: StructColumnModel) => {
        const structShare = columnShareStorage.findStructShare(columnModel.structShareModelId);
        if (structShare == null) {
            console.warn(`StructColumnShareModel not found for structColumnModelId: ${columnModel.columnModelId}`);
            return (<></>);
        }

        const overrideName = overrideColumnName(columnModel, structShare);

        return (<>
            {availableKeyConstraints && (<>
                <TableCell align="center"></TableCell>
                <TableCell align="center"></TableCell>
            </>)}
            <TableCell>{overrideName.physicalName}</TableCell>
            {withLogicalName && (<TableCell>{overrideName.logicalName}</TableCell>)}
            <TableCell>{structShare.simpleColumnType()}</TableCell>
            <TableCell align="center">
                {columnModel.notNull && <CheckIcon fontSize="small" sx={CELL_ICON_STYLE} />}
            </TableCell>
            <TableCell align="center"></TableCell>
        </>);
    }

    const handleAddColumn = () => {
        const columnModel = new SimpleColumnModel({ columnShareModelId: "" });
        setSelectedWrappedModel({ modelType: "single", columnModel });
        setEditMode("column");
    };

    const handleAddStructColumn = () => {
        const columnModel = new StructColumnModel({ structShareModelId: "" });
        setSelectedWrappedModel({ modelType: "struct", columnModel });
        setEditMode("add_struct");
    };

    const handleAddColumnGroup = () => {
        setEditMode("add_group");
    };

    const addButtonPanel = (
        <Stack direction="row" spacing={5} sx={{ justifyContent: "flex-start", alignItems: "center" }}>
            <EdgedIconButton tooltip={t`Add column`} withText disabled={isLocked} onClick={handleAddColumn}>
                <AddIcon />
            </EdgedIconButton>
            {database.supportsStructType && (
                <EdgedIconButton tooltip={t`Add struct column`} withText
                    disabled={isLocked || (structNestCount >= 10)}
                    onClick={handleAddStructColumn}>
                    <DataObjectIcon />
                </EdgedIconButton>
            )}
            {availableColumnGroup && (
                <EdgedIconButton tooltip={t`Add group column`} withText disabled={isLocked}
                    onClick={handleAddColumnGroup}>
                    <PlaylistAddIcon />
                </EdgedIconButton>
            )}
        </Stack>
    );

    const handleEditColumn = () => {
        if (selectedWrappedModel == null) {
            return;
        }

        setEditMode(TO_EDIT_MODE[selectedWrappedModel.modelType]);
    };

    const initHandleShiftColumn = (shift: (1 | -1)) => {
        return () => {
            shiftColumnAt(selectedIndex, shift);
        };
    };

    // 行は描画し直されるとフォーカスを失うため、移動先の位置を描画後にフォーカスし直す。
    const reorderColumnByKeyboard = (index: number, shift: (1 | -1)) => {
        setSelectedWrappedModel(columnWrapModels[index]);

        const shifted = shiftColumnAt(index, shift);
        if (shifted) {
            requestFocus(index + shift);
        }
    };

    const shiftColumnAt = (index: number, shift: (1 | -1)): boolean => {
        if ((index < 0) || (index + shift < 0) || (index + shift >= columnWrapModels.length)) {
            return false;
        }

        onUpdateColumnWrapModels(previous => {
            const nextColumnWrapModels = [...previous];
            nextColumnWrapModels[index] = previous[index + shift];
            nextColumnWrapModels[index + shift] = previous[index];

            return nextColumnWrapModels
        });

        return true;
    };

    // 削除ボタンが無効になる行 (リレーションの子カラムを含む行) は、キー操作でも削除しない。
    const removeColumnIfAllowed = (targetIndex: number) => {
        if (isRemovalBlocked(targetIndex)) {
            return;
        }

        removeColumnAt(targetIndex);
    };

    const isRemovalBlocked = (targetIndex: number) => {
        const columnWrapModel = columnWrapModels[targetIndex];
        if (columnWrapModel.modelType === "single") {
            return isChildRelation(columnWrapModel.columnModel.columnModelId);
        }
        if (columnWrapModel.modelType === "struct") {
            return false; // struct はリレーションに関与しないため、常に削除可能
        }

        return columnWrapModel.columnModels
            .some(columnModel => isChildRelation(columnModel.columnModelId));
    };

    const handleRemoveColumn = () => {
        if (selectedIndex < 0) {
            return;
        }

        removeColumnAt(selectedIndex);
    };

    const removeColumnAt = (targetIndex: number) => {
        const neighbourIndex = RowKeyNavigation.neighbourIndexAfterRemoval(columnWrapModels.length, targetIndex);
        if (neighbourIndex >= 0) {
            requestFocus(neighbourIndex);
        }

        setSelectedWrappedModel(null);
        onUpdateColumnWrapModels(previous => previous.filter((_, index) => (targetIndex !== index)));
    };

    const editButtonPanel = (
        <Stack direction="row" spacing={2} sx={{ justifyContent: "flex-end" }}>
            <EdgedIconButton tooltip={t`Edit column`} disabled={selectedIndex < 0}
                onClick={handleEditColumn}>
                <EditIcon fontSize="small" />
            </EdgedIconButton>
            <EdgedIconButton tooltip={t`Move up`} disabled={isLocked || (selectedIndex <= 0)}
                onClick={initHandleShiftColumn(-1)}>
                <ArrowUpwardIcon fontSize="small" />
            </EdgedIconButton>
            <EdgedIconButton tooltip={t`Move down`}
                disabled={isLocked || (selectedIndex < 0) || (selectedIndex === columnWrapModels.length - 1)}
                onClick={initHandleShiftColumn(1)}>
                <ArrowDownwardIcon fontSize="small" />
            </EdgedIconButton>
            <EdgedIconButton tooltip={t`Remove column`}
                disabled={isLocked || (selectedIndex < 0) || isRemovalBlocked(selectedIndex)}
                onClick={handleRemoveColumn}>
                <DeleteIcon fontSize="small" />
            </EdgedIconButton>
        </Stack>
    );

    const handleUpdateColumnGroup = (columnWrapModel: ColumnWrapModel) => {
        setSelectedWrappedModel(null);

        if (editMode == "") {
            return;
        }

        if (editMode === "add_group") {
            onUpdateColumnWrapModels(previous => [...previous, columnWrapModel]);
            return;
        }

        onUpdateColumnWrapModels(previous => {
            if ((selectedIndex < 0) || (selectedIndex >= previous.length)) {
                return previous;
            }

            const nextColumnWrapModels = [...previous];
            nextColumnWrapModels[selectedIndex] = columnWrapModel;

            return nextColumnWrapModels;
        });
    };

    const editingColumnGroupId = ((editMode === "edit_group") && (selectedWrappedModel?.modelType === "group"))
        ? selectedWrappedModel.columnGroupModel.columnGroupId : undefined;

    return (<>
        <TableContainer sx={{ maxHeight: window.innerHeight - 550 }}>
            <Table stickyHeader size="small" aria-label={t`column view table`} style={{ tableLayout: "fixed" }}>
                {columnViewHeader}
                <TableBody ref={tableBodyRef} onDragLeave={handleBodyDragLeave}>
                    {(columnWrapModels.length > 0)
                        ? columnWrapModels.map((columnWrapModel: ColumnWrapModel, index: number) =>
                            initColumnModelRow(columnWrapModel, index))
                        : (
                            <TableRow>
                                <TableCell colSpan={emptyRowSpan} align="center" sx={{ p: 2 }}>
                                    <Trans>(No columns)</Trans>
                                </TableCell>
                            </TableRow>
                        )}
                </TableBody>
            </Table>
        </TableContainer>
        <Stack direction="row" sx={{ justifyContent: "space-between", margin: 1, marginBottom: 0.5 }}>
            {addButtonPanel}
            {editButtonPanel}
        </Stack>
        {(editMode === "column") && (selectedWrappedModel?.modelType === "single") && (
            <ColumnEditDialog
                isOpen={(editMode === "column") && (selectedWrappedModel?.modelType === "single")}
                columnModel={selectedWrappedModel.columnModel}
                availableKeyConstraints={availableKeyConstraints}
                isEditableColumnType={isEditableColumnType}
                onUpdateWrapColumnModels={onUpdateColumnWrapModels}
                onUpdateCheckExpression={onUpdateCheckExpression}
                onClose={() => setEditMode("")} />
        )}
        {((editMode === "add_struct") || (editMode === "edit_struct"))
            && (selectedWrappedModel?.modelType === "struct") && (
                <StructColumnEditDialog
                    isOpen={((editMode === "add_struct") || (editMode === "edit_struct"))}
                    structColumn={selectedWrappedModel.columnModel}
                    structNestCount={structNestCount}
                    ancestorStructShareIds={ancestorStructShareIds}
                    onUpdateWrapColumnModels={onUpdateColumnWrapModels}
                    onClose={() => setEditMode("")} />
            )}
        {((editMode === "add_group") || (editMode === "edit_group")) && (
            <ColumnGroupView
                isOpen={((editMode === "add_group") || (editMode === "edit_group"))}
                viewMode="select" initialColumnGroupId={editingColumnGroupId}
                onSelect={handleUpdateColumnGroup} onClose={() => setEditMode("")} />
        )}
    </>);
};

/** Insertion boundary `n` is the border just above row `n`; the row count is the border below the last row. */
type DraggingColumn = { status: "dragging", startIndex: number, insertionBoundary: number | null };

type ColumnDragState = { status: "idle" } | DraggingColumn;

const IDLE_DRAG_STATE: ColumnDragState = { status: "idle" } as const;

// 行の上半分なら行の上、下半分なら行の下の境界を挿入先とする。
const insertionBoundaryAt = (event: React.DragEvent<HTMLElement>, rowIndex: number): number => {
    const rectangle = event.currentTarget.getBoundingClientRect();
    const inUpperHalf = event.clientY < rectangle.top + (rectangle.height / 2);

    return inUpperHalf ? rowIndex : rowIndex + 1;
};

// ドラッグ中の行の直上・直下の境界は、落としても並びが変わらないので挿入先として示さない。
const visibleInsertionBoundary = (draggingColumn: DraggingColumn): number | null => {
    const { startIndex, insertionBoundary } = draggingColumn;
    if ((insertionBoundary == null) || (insertionBoundary === startIndex) || (insertionBoundary === startIndex + 1)) {
        return null;
    }

    return insertionBoundary;
};

// 取り除いた行より後ろの境界は、取り除いた分だけ前へずれる。
const toMovedIndex = (startIndex: number, insertionBoundary: number): number => {
    return (insertionBoundary > startIndex) ? insertionBoundary - 1 : insertionBoundary;
};

// WebKit などでは、ドラッグ中の dragleave の relatedTarget が null になる。その場合はポインタ座標が矩形内に残るかで判定する。
const isPointerStillInside = (event: React.DragEvent<HTMLElement>): boolean => {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node) {
        return event.currentTarget.contains(nextTarget);
    }

    const rectangle = event.currentTarget.getBoundingClientRect();
    return (event.clientX > rectangle.left) && (event.clientX < rectangle.right)
        && (event.clientY > rectangle.top) && (event.clientY < rectangle.bottom);
};

// 境界線は行の高さを変えないよう、セルの内側の影として描く。最下段の境界だけは最終行の下辺に描く。
const initInsertionLineStyle = (insertionBoundary: number | null, rowIndex: number, rowCount: number) => {
    if (insertionBoundary === rowIndex) {
        return { "& > td": { boxShadow: INSERTION_LINE_ABOVE } };
    }

    if ((insertionBoundary === rowCount) && (rowIndex === rowCount - 1)) {
        return { "& > td": { boxShadow: INSERTION_LINE_BELOW } };
    }

    return {};
};

const INSERTION_LINE_ABOVE = "inset 0 3px 0 0 var(--mui-palette-primary-main)";
const INSERTION_LINE_BELOW = "inset 0 -3px 0 0 var(--mui-palette-primary-main)";

const BASE_ROW_STYLE = {
    height: "33px",
    '&:nth-of-type(odd)': { backgroundColor: 'action.hover' }
} as const;

const TO_EDIT_MODE: { [key in ColumnWrapModel["modelType"]]: ColumnEditModeType } = {
    "single": "column",
    "group": "edit_group",
    "struct": "edit_struct",
} as const;

const CELL_ICON_STYLE = { verticalAlign: "top" } as const;

export default ColumnViewTable;
