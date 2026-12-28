import React from "react";
import ReactDOM from "react-dom";
import {
    Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Grid, IconButton,
    Stack, Table, TableBody, TableCell, TableContainer, TableRow, Tooltip
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import VisibilityIcon from '@mui/icons-material/Visibility';
import { Trans, useLingui } from "@lingui/react/macro";

import ColorSelector from "~/components/ColorSelector";
import TopLeftTooltip from "~/components/TopLeftTooltip";
import KeyColor from "~/components/icons/KeyColor";
import PrimaryKeyIcon from "~/components/icons/PrimaryKeyIcon";
import ForeignKeyIcon from "~/components/icons/ForeignKeyIcon";
import ViewportContext from "~/context/ViewportContext";
import { DragAction, DragActionContext } from "~/context/DragActionContext";
import EditModeContext from "~/context/EditModeContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import { LocalSettingContext } from "~/context/LocalSettingContext";
import { RELEASE_ACTION, SelectEntityContext } from "~/context/SelectEntityContext";
import PortalCanvasContext from "~/context/PortalCanvasContext";
import ThemePreferenceContext from "~/context/ThemePreferenceContext";
import useEditLocked from "~/context/useEditLocked";
import useTrackEditing from "~/context/useTrackEditing";
import DescriptionTooltip from "~/features/canvas/DescriptionTooltip";
import EditAction from "~/features/canvas/EditAction";
import TableTabNavigation from "~/features/canvas/TableTabNavigation";
import KeyboardFocusSelection from "~/features/canvas/KeyboardFocusSelection";
import { handlePreventMouseEvent, withMultiSelectKey } from "~/features/canvas/support";
import TableViewModel from "~/models/TableViewModel";
import ColorValue, { ColorTheme } from "~/models/ColorValue";
import { EditModeType } from "~/models/EditMode";
import { ColumnRowEntry, expandColumnRows, isColumnRowVisible } from "~/models/column-row-expansion";
import ErdDocument from "~/models/ErdDocument";
import LineViewModel from "~/models/LineViewModel";
import RelationViewModel from "~/models/RelationViewModel";
import ColumnModel from "~/models/database/ColumnModel";
import RelationModel from "~/models/database/RelationModel";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import TableModel from "~/models/database/TableModel";
import TableIndexModel from "~/models/database/TableIndexModel";
import TableUniqueKeysModel from "~/models/database/TableUniqueKeysModel";
import TableNotation from "~/features/canvas/TableNotation";

import styleClasses from "./ErdCanvas.module.css";
import SelectState from "~/models/SelectState";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";
import useAutoFocus from "~/components/keyboard/useAutoFocus";

export const ERD_TABLE_VIEW_CLASS_NAME = "erd-table-view";
/** Attribute holding the description text of a table, column or key, for renderings without MUI tooltips. */
export const ERD_DESCRIPTION_ATTRIBUTE = "data-erd-description";

type ErdTableViewProps = {
    tableView: TableViewModel,
    visible?: boolean,
    onEditAction: (editAction: EditAction) => void,
    onDragAction: (dragAction: DragAction) => void
};

const ErdTableView = ({ tableView, visible = true, onEditAction, onDragAction }: ErdTableViewProps) => {
    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { scaleState } = React.useContext(ViewportContext);
    const { editMode } = React.useContext(EditModeContext);
    const { selectState } = React.useContext(SelectEntityContext);
    const dragState = React.useContext(DragActionContext);
    const { colorTheme } = React.useContext(ThemePreferenceContext);

    const [openDeletingDialog, setOpenDeleteDialog] = React.useState(false);
    useTrackEditing(openDeletingDialog);

    const erdDocument = documentsHolder.current();

    const tableContentCache = React.useMemo(() => {
        const tableModel = tableView.tableModel;
        const displayStyle = erdDocument.getDisplayColumnStyle();

        const allColumns = (displayStyle.equals(DisplayColumnStyle.NONE))
            ? [] : erdDocument.toAllColumnsWithStruct(tableModel);
        const markerStyle = erdDocument.getDisplayMarkerStyle();
        const columnRows = expandColumnRows(erdDocument, allColumns)
            .filter(row => isColumnRowVisible(erdDocument, tableModel, row));
        const tableRows = (columnRows.length > 0)
            ? columnRows.map(row => initTableColumnRow(row, tableModel, erdDocument, markerStyle, selectState))
            : (<TableRow><TableCell></TableCell></TableRow>);

        return (<>
            <DescriptionTooltip title={tableModel.description} placement="top-end">
                <Box sx={HEADER_STYLE} {...toDescriptionAttribute(tableModel.description)}>
                    {TableNotation.tableName(erdDocument, tableModel)}
                </Box>
            </DescriptionTooltip>
            <Box sx={BODY_STYLE}>
                <TableContainer>
                    <Table size="small">
                        <TableBody sx={{ fontSize: "0.875em" }}>{tableRows}</TableBody>
                    </Table>
                </TableContainer>
            </Box>
        </>);
        // oxlint-disable-next-line react/exhaustive-deps
    }, [
        erdDocument.lastUpdatedAt,
        // リレーション選択時に外部制約があるカラムの背景色を変更するので、それに対する検証
        // oxlint-disable-next-line react/exhaustive-deps
        (selectState.relationId || "")
    ]);

    const selected = selectState.tableIds.has(tableView.tableId);

    // scale が 50未満の場合は必ずtooltipを表示する制御
    const displayStyle = erdDocument.getDisplayColumnStyle();
    const showTableTooltip = selected && (dragState.status !== "on_dragging") && (scaleState.phase === "idle")
        && ((scaleState.scale < 0.5) || (displayStyle.equals(DisplayColumnStyle.ALL) === false));
    const withTableName = showTableTooltip && (scaleState.scale < 0.5);

    const wrapTableTooltip = React.useMemo(() => {
        return initWrapContentTooltip(tableView, erdDocument, colorTheme, showTableTooltip, withTableName);
        // oxlint-disable-next-line react/exhaustive-deps
    }, [erdDocument.lastUpdatedAt, showTableTooltip, withTableName, colorTheme]);

    const viewCache = React.useMemo(() => {
        return (
            <InnerErdTableView
                tableView={tableView}
                onEditAction={onEditAction}
                onDragAction={onDragAction}
                tableContentCache={tableContentCache}
                selected={selected}
                visible={visible}
                isOpenDeletingDialog={openDeletingDialog}
                wrapTableTooltip={wrapTableTooltip}
                onOpenDeleteDialog={setOpenDeleteDialog} />
        );
        // oxlint-disable-next-line react/exhaustive-deps
    }, [
        erdDocument.lastUpdatedAt,
        // 選択状態、およびドラッグ状態に対する検証
        // oxlint-disable-next-line react/exhaustive-deps
        selected, (selected ? dragState : ""),
        // 表示状態に対する検証
        visible,
        // リレーション作成時の制御に対する検証
        // oxlint-disable-next-line react/exhaustive-deps
        editMode, (editMode === EditModeType.CREATE_RELATION ? [...selectState.tableIds].join(",") : ""),
        // テーブルキャッシュに対する検証
        tableContentCache, wrapTableTooltip,
        // 削除確認ダイアログ表示に対する検証
        openDeletingDialog
    ]);

    return viewCache;
};

const HEADER_STYLE = {
    padding: "6px",
    paddingLeft: "8px",
    paddingRight: "8px",
    borderBottom: "1px solid var(--mui-palette-erd-tableBorder)",
    display: "flex",
    whiteSpace: "nowrap",
    fontSize: "0.95em"
};

const BODY_STYLE = {
    flex: "1 1 auto",
    display: "flex", flexDirection: "column", alignItems: "stretch",
    backgroundColor: "var(--mui-palette-erd-tableBody)"
};

const initTableColumnRow = (
    row: ColumnRowEntry, tableModel: TableModel, erdDocument: ErdDocument,
    markerStyle: DisplayMarkerStyle, selectState: SelectState = SelectState.NONE
): React.JSX.Element => {
    if (isSimpleColumnRow(row)) {
        return initTableSingleColumn(row, tableModel, erdDocument, markerStyle, selectState);
    }

    return initTableStructColumnRow(row, tableModel, erdDocument, markerStyle);
};

const isSimpleColumnRow = (row: ColumnRowEntry): row is ColumnRowEntry & { columnModel: SimpleColumnModel } => {
    return ColumnModel.isSimpleColumn(row.columnModel);
};

const initTableSingleColumn = (
    row: ColumnRowEntry & { columnModel: SimpleColumnModel }, tableModel: TableModel,
    erdDocument: ErdDocument, markerStyle: DisplayMarkerStyle, selectState: SelectState
) => {
    const columnModel = row.columnModel;
    const columnShare = erdDocument.findColumnShareModel(columnModel.columnShareModelId);
    if (columnShare == null) {
        console.warn(`columnShareModel is not existed. columnShareModelId = ${columnModel.columnShareModelId}`)
        return (<></>);
    }

    const selectedRelationColumn = isSelectedRelationColumn(columnModel.columnModelId, erdDocument, selectState);

    const displayColumnName = TableNotation.columnName(erdDocument, columnModel, columnShare);
    const inChildRelation = erdDocument.inChildRelation(tableModel.tableModelId, columnModel.columnModelId);
    const displayColumnType = TableNotation.columnType(columnShare, inChildRelation);
    const displayOption = TableNotation.simpleOption(columnModel);

    const uniqueKeysModels = tableModel.uniqueKeysModels;
    const tableIndexModels = tableModel.tableIndexModels;

    const fontColor = initTableColumnFontColor(columnModel, inChildRelation);
    const styleRow = selectedRelationColumn ? { backgroundColor: "var(--mui-palette-erd-selectionRow)" } : {};
    const styleTextCell = { whiteSpace: "nowrap", color: fontColor };
    const styleAttributeCell = { whiteSpace: "nowrap", color: fontColor, fontSize: "0.914em" };
    const indentStyle = { marginLeft: `${TableNotation.indentWidth(row.nestCount)}px` };

    return (
        <TableRow key={`erd-table-column_${row.rowId}`}
            data-column-id={row.rowId} sx={styleRow}>
            <TableCell align="center" sx={STYLE_PRIMARY_CELL} >
                {columnModel.primaryKey && <PrimaryKeyIcon />}
            </TableCell>
            <TableCell align="center" sx={STYLE_FOREIGN_CELL} >
                {inChildRelation && <ForeignKeyIcon />}
            </TableCell>

            <DescriptionTooltip title={columnShare.description} placement="top">
                <TableCell sx={styleTextCell} {...toDescriptionAttribute(columnShare.description)}>
                    <span style={indentStyle}>{displayColumnName}</span>
                </TableCell>
            </DescriptionTooltip>

            <TableCell sx={styleAttributeCell}>
                <span style={indentStyle}>{displayColumnType}</span>
            </TableCell>
            <TableCell align="center" sx={styleAttributeCell}>{displayOption}</TableCell>
            {initUniqueKeysMarkers(columnModel, uniqueKeysModels, markerStyle)}
            {initTableIndexMarkers(columnModel, tableIndexModels, markerStyle)}
        </TableRow >
    );
};

const initTableStructColumnRow = (
    row: ColumnRowEntry & { columnModel: StructColumnModel }, tableModel: TableModel,
    erdDocument: ErdDocument, markerStyle: DisplayMarkerStyle
): React.JSX.Element => {
    const structColumn = row.columnModel;
    const structShare = erdDocument.findStructColumnShareModel(structColumn.structShareModelId);
    if (structShare == null) {
        console.warn(`structColumnShareModel is not existed. structColumnShareId = ${structColumn.structShareModelId}`)
        return (<></>);
    }

    const columnName = TableNotation.columnName(erdDocument, structColumn, structShare);
    const displayColumnType = structShare.simpleColumnType();
    const displayOption = TableNotation.structOption(structColumn);

    const indentStyle = { marginLeft: `${TableNotation.indentWidth(row.nestCount)}px` };

    return (
        <TableRow key={`erd-table-column_${row.rowId}`}
            data-column-id={row.rowId}>
            <TableCell align="center" sx={STYLE_PRIMARY_CELL} />
            <TableCell align="center" sx={STYLE_FOREIGN_CELL} />

            <DescriptionTooltip title={structShare.description} placement="top">
                <TableCell sx={TEXT_CELL_STYLE} {...toDescriptionAttribute(structShare.description)}>
                    <span style={indentStyle}>{columnName}</span>
                </TableCell>
            </DescriptionTooltip>

            <TableCell sx={ATTRIBUTE_CELL_STYLE}>
                <span style={indentStyle}>{displayColumnType}</span>
            </TableCell>
            <TableCell align="center" sx={ATTRIBUTE_CELL_STYLE}>{displayOption}</TableCell>
            {initEmptyMarkerCell(tableModel.uniqueKeysModels, markerStyle)}
            {initEmptyMarkerCell(tableModel.tableIndexModels, markerStyle)}
        </TableRow>
    );
};

const TEXT_CELL_STYLE = { whiteSpace: "nowrap", color: "var(--mui-palette-erd-tableText)" } as const;
const ATTRIBUTE_CELL_STYLE = {
    whiteSpace: "nowrap", color: "var(--mui-palette-erd-tableText)", fontSize: "0.914em"
} as const;

/**
 * Marks an element with the description the canvas shows in a MUI tooltip.
 * MUI tooltips are not part of the canvas DOM, so the HTML export reads this attribute instead.
 */
const toDescriptionAttribute = (description: string) => {
    return (description !== "") ? { [ERD_DESCRIPTION_ATTRIBUTE]: description } : {};
};

const initEmptyMarkerCell = (
    markerModels: readonly (TableUniqueKeysModel | TableIndexModel)[], markerStyle: DisplayMarkerStyle
) => {
    if ((markerModels.length === 0) || markerStyle.equals(DisplayMarkerStyle.NONE)) {
        return (<></>);
    }

    return (<TableCell sx={STYLE_MARKER_CELL} />);
};

const initTableColumnFontColor = (columnModel: SimpleColumnModel, inChildRelation: boolean) => {
    if (columnModel.primaryKey && inChildRelation) {
        return KeyColor.primaryAndForeign;
    }

    if (columnModel.primaryKey) {
        return KeyColor.primary;
    }

    return inChildRelation ? KeyColor.foreign : "var(--mui-palette-erd-tableText)";
};

const isSelectedRelationColumn = (columnId: string, erdDocument: ErdDocument, selectState: SelectState) => {
    if (selectState.relationId == null) {
        return false;
    }

    const viewModel = erdDocument.findRelationViewModel(selectState.relationId)
    if (viewModel == null) {
        return false;
    }

    for (const pair of viewModel.relationModel.relationPairs) {
        if ((pair.parentColumnModelId === columnId) || (pair.childColumnModelId === columnId)) {
            return true;
        }
    }

    return false;
}

type MarkerSource = {
    keyId: string,
    keyName: string,
    /** Column model ids in the order of the definition, including the columns hidden on the canvas. */
    columnModelIds: readonly string[]
};

const initUniqueKeysMarkers = (
    columnModel: ColumnModel, uniqueKeysModels: readonly TableUniqueKeysModel[], markerStyle: DisplayMarkerStyle
) => {
    const sources = uniqueKeysModels.map((uniqueKeysModel): MarkerSource => {
        return {
            keyId: `table-unique_${uniqueKeysModel.tableUniqueKeysModelId}`,
            keyName: uniqueKeysModel.physicalName,
            columnModelIds: uniqueKeysModel.uniqueKeysColumnModels.map(keyColumn => keyColumn.columnModelId)
        };
    });

    return initMarkersCell(columnModel, sources, "+", markerStyle);
};

const initTableIndexMarkers = (
    columnModel: ColumnModel, tableIndexModels: readonly TableIndexModel[], markerStyle: DisplayMarkerStyle
) => {
    const sources = tableIndexModels.map((tableIndex): MarkerSource => {
        return {
            keyId: `table-index_${tableIndex.tableIndexModelId}`,
            keyName: tableIndex.physicalName,
            columnModelIds: tableIndex.indexColumnModels.map(indexColumn => indexColumn.columnModelId)
        };
    });

    return initMarkersCell(columnModel, sources, "*", markerStyle);
};

const initMarkersCell = (
    columnModel: ColumnModel, sources: readonly MarkerSource[], symbol: string, markerStyle: DisplayMarkerStyle
) => {
    if ((sources.length === 0) || markerStyle.equals(DisplayMarkerStyle.NONE)) {
        return (<></>);
    }

    return (
        <TableCell sx={STYLE_MARKER_CELL}>
            <Grid container columns={sources.length} spacing="1" sx={{ flexWrap: 'nowrap' }}>
                {sources.map(source => (
                    <Grid key={source.keyId} sx={STYLE_MARKER_GRID}>
                        {initMarker(columnModel, source, symbol, markerStyle)}
                    </Grid>
                ))}
            </Grid>
        </TableCell>
    );
};

const initMarker = (
    columnModel: ColumnModel, source: MarkerSource, symbol: string, markerStyle: DisplayMarkerStyle
) => {
    // 行ごとに独立した Grid のため、連番の有無や桁数で幅が変わると以降のマーカーの縦位置が行間でずれる。
    const numberWidth = markerStyle.maxNumberLength(source.columnModelIds.length) * DisplayMarkerStyle.NUMBER_SCALE;
    const numberedStyle = markerStyle.equals(DisplayMarkerStyle.NUMBERED)
        ? {
            display: "inline-block", textAlign: "center", width: `${1 + numberWidth}ch`
        } as const : undefined;

    const columnIndex = source.columnModelIds.indexOf(columnModel.columnModelId);
    if (columnIndex < 0) {
        return (<span style={numberedStyle ?? STYLE_MARKER_MARGIN}></span>);
    }

    const numberText = markerStyle.numberText(columnIndex + 1);
    return (
        <TopLeftTooltip title={source.keyName}>
            <span style={numberedStyle} {...toDescriptionAttribute(source.keyName)}>
                {symbol}{(numberText !== "") && (<span style={STYLE_MARKER_NUMBER}>{numberText}</span>)}
            </span>
        </TopLeftTooltip>
    );
};

const STYLE_PRIMARY_CELL = {
    whiteSpace: "nowrap",
    paddingTop: "4px", paddingBottom: "4px",
    paddingLeft: "12px", paddingRight: "2px"
};
const STYLE_FOREIGN_CELL = {
    whiteSpace: "nowrap",
    paddingTop: "4px", paddingBottom: "4px",
    paddingLeft: "2px", paddingRight: "12px"
};
const STYLE_MARKER_CELL = {
    paddingLeft: "0px", paddingRight: "10px"
};
const STYLE_MARKER_GRID = {
    whiteSpace: "nowrap", paddingLeft: "6px", paddingRight: "6px"
};
const STYLE_MARKER_MARGIN = { margin: "2.8px" };
const STYLE_MARKER_NUMBER = { fontSize: `${DisplayMarkerStyle.NUMBER_SCALE}em` };

// 自己関連を作成する制御にあたり、１つ目のテーブル選択時に自己関連を作成しないように制御するための状態
type SelfSelectableMode = "none" | "start_selecting" | "self_selectable";

type InnerErdTableViewProps = {
    tableView: TableViewModel,
    onEditAction: (editAction: EditAction) => void,
    onDragAction: (dragAction: DragAction) => void,
    tableContentCache: React.JSX.Element,
    selected: boolean,
    isOpenDeletingDialog: boolean,
    visible: boolean,
    wrapTableTooltip: (content: React.JSX.Element) => React.JSX.Element,
    onOpenDeleteDialog: (open: boolean) => void
};

const InnerErdTableView = ({
    tableView, onEditAction, onDragAction,
    tableContentCache, selected, isOpenDeletingDialog, visible, wrapTableTooltip, onOpenDeleteDialog
}: InnerErdTableViewProps) => {

    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { viewport } = React.useContext(ViewportContext);
    const { editMode } = React.useContext(EditModeContext);
    const { selectState, dispatchSelectAction } = React.useContext(SelectEntityContext);
    const dragState = React.useContext(DragActionContext);
    const { colorTheme } = React.useContext(ThemePreferenceContext);
    const isLocked = useEditLocked();

    const containerRef = React.useRef<HTMLDivElement>(null);
    const tableElementRef = React.useRef<HTMLDivElement>(null);
    const operationPanelRef = React.useRef<HTMLDivElement>(null);
    const [selfSelectableMode, setSelfSelectableMode] = React.useState<SelfSelectableMode>("none");
    const focusRef = useAutoFocus<HTMLButtonElement>(isOpenDeletingDialog);

    const erdDocument = documentsHolder.current();
    const tableModel = tableView.tableModel;

    const handleMouseDown = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        const mousePosition = viewport.getLogicalPosition(event);
        if (editMode === EditModeType.SELECT) {
            event.stopPropagation();

            setSelfSelectableMode("none");
            if (isLocked === false) {
                onDragAction({ type: "start_dragging", start: mousePosition });
            }

            if (selectState.tableIds.has(tableView.tableId)) {
                return;
            }

            const withMultiSelection = withMultiSelectKey(event);
            dispatchSelectAction({
                type: "table", tableId: tableView.tableId, withMultiSelection
            });

            return;
        }

        if (editMode === EditModeType.CREATE_RELATION) {
            event.stopPropagation();

            onDragAction({ type: "start_dragging", start: mousePosition });

            if (selectState.tableIds.size !== 1) {
                dispatchSelectAction({ type: "table", tableId: tableView.tableId });
                setSelfSelectableMode(current => (current === "none") ? "start_selecting" : current);
            }

            return;
        }

        setSelfSelectableMode("none");
    };

    const handleMouseUp = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        if (editMode === EditModeType.SELECT) {
            const didDrag = (dragState.status === "on_dragging")
                && ((dragState.delta().x !== 0) || (dragState.delta().y !== 0));
            if (didDrag) {
                return;
            }

            if ((selectState.status === "on_selecting")
                && (selectState.tableIds.has(tableView.tableId))) {
                dispatchSelectAction({ type: "completed" });
                return;
            }

            const withMultiSelection = withMultiSelectKey(event);
            dispatchSelectAction({
                type: "table", tableId: tableView.tableId, withMultiSelection
            });

            return;
        }

        if (editMode === EditModeType.CREATE_RELATION) {
            if (selectState.tableIds.size !== 1) {
                return;
            }

            const parentTableId = selectState.tableIds.values().next().value as string;
            // 選択を開始した直後に限り、親と子が同じテーブルの場合は無視する
            if ((parentTableId === tableView.tableId) && (selfSelectableMode === "start_selecting")) {
                setSelfSelectableMode("self_selectable");
                return;
            }

            const parentTableView = erdDocument.findTableViewModel(parentTableId);
            if (parentTableView == null) {
                console.error(`Not found tableViewModel. tableId = ${parentTableId}`);
                dispatchSelectAction(RELEASE_ACTION);
                return;
            }

            const relationModel = new RelationModel({
                parentTableModelId: parentTableId,
                childTableModelId: tableView.tableId
            });
            const lineViewModel = new LineViewModel({});

            onEditAction({
                editType: "relation",
                relationView: new RelationViewModel({ relationModel, lineViewModel }),
                parentTable: parentTableView.tableModel,
                childTable: tableModel
            });
            dispatchSelectAction(RELEASE_ACTION);
            setSelfSelectableMode("none");
        }
    };

    const handleClick = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        event.stopPropagation();
    };

    const handleDoubleClick = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        handleOpenEditDialog(event);
    };

    // Tab / Shift+Tab による移動でフォーカスされたときだけ、そのテーブルを選択する。
    // マウス操作でもフォーカスは移るが、その選択は handleMouseDown / handleMouseUp が担うため、ここでは何もしない。
    const handleFocus = (event: React.FocusEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget) {
            return;
        }

        const focusedElement = event.currentTarget;
        if (KeyboardFocusSelection.isKeyboardFocus(focusedElement) === false) {
            return;
        }

        // viewport はブラウザにスクロールさせないため、表示領域外のときはアプリ側で viewport を移動して見える位置にする
        const logicalCorner = { x: tableView.corner.left, y: tableView.corner.top };
        viewport.ensureVisible(focusedElement.getBoundingClientRect(), logicalCorner);

        const selectAction = KeyboardFocusSelection.findSelectAction({
            tableId: tableView.tableId, editMode, selectState
        });
        if (selectAction == null) {
            return;
        }

        dispatchSelectAction(selectAction);
    };

    // 操作パネルは全テーブルの後ろに portal で描画され、DOM 順の Tab では届かないため、テーブルからパネルの先頭へ移す
    const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget) {
            return;
        }

        const entryElement = TableTabNavigation.findEntry(event, operationPanelRef.current);
        if (entryElement == null) {
            return;
        }

        event.preventDefault();
        entryElement.focus();
    };

    const handleOpenEditDialog = (event: React.MouseEvent) => {
        if (editMode != EditModeType.SELECT) {
            return;
        }

        event.stopPropagation();

        onEditAction({ editType: "table", tableView });
        dispatchSelectAction(RELEASE_ACTION);
    };

    const handleDeleteTable = (event: React.MouseEvent) => {
        const loggingMessage = `Delete table: ${JSON.stringify(tableView)}`;
        documentsHolder.deleteTable(tableView.tableId, loggingMessage);
        handleCloseDeletingDialog(event);
    };

    const handleCloseDeletingDialog = (event: React.MouseEvent) => {
        event.stopPropagation();
        onOpenDeleteDialog(false)
    };

    const moving = (selected && (dragState.status === "on_dragging")) ? dragState.delta() : { x: 0, y: 0 };
    const physicalPosition = viewport.toPhysicalPosition(
        { x: tableView.corner.left + moving.x, y: tableView.corner.top + moving.y }
    );

    const tableStyle = {
        position: "absolute", zIndex: selected ? 100 : "auto",
        left: physicalPosition.x, top: physicalPosition.y,
        display: "flex", flexDirection: "column", justifyContent: "flex-start",
        userSelect: "none",
        ...((visible === false) && { opacity: 0, pointerEvents: 'none' })
    };
    const boundStyle = {
        paddingBottom: "4px",
        border: "2px solid var(--mui-palette-erd-tableBorder)",
        borderRadius: "10px",
        backgroundColor: tableView.headerColor.background.toRgba(colorTheme),
        color: tableView.headerColor.foreground.toRgba(colorTheme)
    };

    const tableClassName = selected
        ? `${ERD_TABLE_VIEW_CLASS_NAME} ${styleClasses.selectedBox}`
        : ERD_TABLE_VIEW_CLASS_NAME;

    const quotedTableName = `'${tableModel.physicalName}'`;

    return (
        <Box sx={tableStyle} ref={containerRef}>
            {wrapTableTooltip(
                <Box id={tableView.tableId} ref={tableElementRef} tabIndex={visible ? 0 : -1} sx={boundStyle}
                    style={{ cursor: 'pointer' }} className={tableClassName} data-entity-id={tableView.tableId}
                    onMouseDown={handleMouseDown} onMouseUp={handleMouseUp}
                    onClick={handleClick} onDoubleClick={handleDoubleClick}
                    onFocus={handleFocus} onKeyDown={handleKeyDown}>
                    {tableContentCache}
                </Box>
            )}
            <TableOperationPanel
                tableView={tableView} containerRef={containerRef} selected={selected}
                tableElementRef={tableElementRef} operationPanelRef={operationPanelRef}
                onEditAction={onEditAction} onOpenDeleteDialog={onOpenDeleteDialog} />

            <Dialog open={isOpenDeletingDialog} onClose={handleCloseDeletingDialog}>
                <DialogTitle><Trans>Delete table?</Trans></DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        <Trans>Are you sure to delete the table {quotedTableName} ?</Trans>
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCloseDeletingDialog}><Trans>Cancel</Trans></Button>
                    <Button variant="contained" color="error" ref={focusRef} disabled={isLocked}
                        onClick={handleDeleteTable}><Trans>Delete</Trans></Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

const initWrapContentTooltip = (
    tableView: TableViewModel, erdDocument: ErdDocument, colorTheme: ColorTheme,
    showTooltip: boolean, withTableName: boolean
) => {
    const columnTooltip = initColumnTooltip(tableView, erdDocument, colorTheme, showTooltip, withTableName);
    const wrapContentTooltip = (content: React.JSX.Element) => {
        return (
            <Tooltip title={columnTooltip} placement="right" arrow slotProps={TABLE_TOOLTIP_STYLE}>
                {content}
            </Tooltip>
        );
    };

    // react/display-name ルール対応のため、一度変数に代入したものを返却する
    return wrapContentTooltip;
};

const TABLE_TOOLTIP_STYLE = {
    tooltip: {
        sx: {
            maxWidth: "none",
            padding: 0,
            backgroundColor: "var(--mui-palette-erd-tableBody)",
            border: "1px solid var(--mui-palette-erd-floatingBorder)",
            borderRadius: "10px",
            boxShadow: "0 8px 24px var(--mui-palette-erd-floatingShadow)"
        }
    },
    arrow: { sx: { color: "var(--mui-palette-erd-tableBody)" } }
} as const;

const initColumnTooltip = (
    tableView: TableViewModel, erdDocument: ErdDocument, colorTheme: ColorTheme,
    showTooltip: boolean, withTableName: boolean
) => {
    if (showTooltip === false) {
        return "";
    }

    const allColumns = erdDocument.toAllColumnsWithStruct(tableView.tableModel);
    const columnRows = expandColumnRows(erdDocument, allColumns);
    if ((columnRows.length === 0) && (withTableName === false)) {
        return "";
    }

    // ツールチップは詳細を確認する場所なので、キャンバスの表示スタイルによらず順序まで示す。
    const tableRows = columnRows.map(row => {
        return initTableColumnRow(row, tableView.tableModel, erdDocument, DisplayMarkerStyle.NUMBERED);
    });

    const tableNamePanel = withTableName && (
        <Box sx={{
            ...HEADER_STYLE,
            borderBottom: "none", fontSize: "0.75rem",
            backgroundColor: tableView.headerColor.background.toRgba(colorTheme),
            color: tableView.headerColor.foreground.toRgba(colorTheme)
        }}>{TableNotation.tableName(erdDocument, tableView.tableModel)}</Box>
    );

    return (
        <TableContainer sx={{ overflow: "hidden", borderRadius: "10px" }}>
            {tableNamePanel}
            {(tableRows.length > 0) && (
                <Table size="small" sx={COLUMN_TOOLTIP_STYLE}>
                    <TableBody>{tableRows}</TableBody>
                </Table>
            )}
        </TableContainer>
    );
};

const COLUMN_TOOLTIP_STYLE = {
    backgroundColor: "var(--mui-palette-erd-tableBody)",
    "& .MuiTableCell-root": { fontSize: "0.7rem" }
} as const;

type TableOperationPanelProps = {
    tableView: TableViewModel;
    containerRef: React.RefObject<HTMLDivElement | null>;
    selected: boolean;
    tableElementRef: React.RefObject<HTMLDivElement | null>;
    operationPanelRef: React.RefObject<HTMLDivElement | null>;
    onEditAction: (editAction: EditAction) => void;
    onOpenDeleteDialog: (open: boolean) => void;
};

const TableOperationPanel = ({
    tableView, containerRef, selected, tableElementRef, operationPanelRef, onEditAction, onOpenDeleteDialog
}: TableOperationPanelProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { scaleState } = React.useContext(ViewportContext);
    const { editMode } = React.useContext(EditModeContext);
    const { selectState, dispatchSelectAction } = React.useContext(SelectEntityContext);
    const dragState = React.useContext(DragActionContext);
    const { dispatchLocalSetting } = React.useContext(LocalSettingContext);
    const { canvasElement, toolbarCanvasElement } = React.useContext(PortalCanvasContext);
    const isLocked = useEditLocked();

    // oxlint-disable-next-line react/refs -- 選択中のテーブルにのみ描画するため、この時点でコンテナはマウント済み
    if ((containerRef.current == null) || (toolbarCanvasElement == null)) {
        return (<></>);
    }

    if ((selected === false) || (editMode !== EditModeType.SELECT)
        || (dragState.status === "on_dragging")
        || (selectState.tableIds.size + selectState.memoIds.size !== 1)) {
        return (<></>);
    }

    const erdDocument = documentsHolder.current();
    const erdSetting = erdDocument.erdSettingModel;
    const perspectives = erdSetting.getPerspectiveModels();

    const portalRect = toolbarCanvasElement.getBoundingClientRect();
    // oxlint-disable-next-line react/refs -- パネル位置の算出にコンテナの実寸が必要
    const containerRect = containerRef.current.getBoundingClientRect();
    const operationPanelStyle: React.CSSProperties = {
        justifyContent: "flex-end",
        position: "absolute",
        left: (containerRect.right - portalRect.left) / scaleState.scale,
        top: (containerRect.bottom - portalRect.top + 10) / scaleState.scale,
        transformOrigin: "top right",
        transform: `translateX(-100%) scale(${1 / scaleState.scale})`,
        pointerEvents: "auto",
    };

    const handleSetColor = (background: ColorValue, foreground: ColorValue) => {
        dispatchLocalSetting({ type: "defaultColor", color: { background, foreground } });

        const beforeColor = tableView.headerColor;
        const loggingMessage = `Update table color. ${JSON.stringify({
            tableId: tableView.tableId,
            before: { background: beforeColor.background.toHex(), foreground: beforeColor.foreground.toHex() },
            after: { background: background.toHex(), foreground: foreground.toHex() }
        })}`;
        documentsHolder.updateTableViewColor([tableView.tableId], background, foreground, loggingMessage);
    };

    const handleSettingPerspectiveDialog = (event: React.MouseEvent) => {
        if (editMode != EditModeType.SELECT) {
            return;
        }

        event.stopPropagation();

        onEditAction({ editType: "perspective", targetId: tableView.tableId });
        dispatchSelectAction(RELEASE_ACTION);
    };

    const handleOpenEditDialog = (event: React.MouseEvent) => {
        if (editMode != EditModeType.SELECT) {
            return;
        }

        event.stopPropagation();

        onEditAction({ editType: "table", tableView });
        dispatchSelectAction(RELEASE_ACTION);
    };

    const handleDuplicate = (event: React.MouseEvent) => {
        if (editMode != EditModeType.SELECT) {
            return;
        }

        event.stopPropagation();

        const duplicatedTableIds = documentsHolder.duplicateTables([tableView.tableId]);
        dispatchSelectAction({ type: "bulk", tableIds: duplicatedTableIds, memoIds: [], withMultiSelection: false });
    };

    // パネルの両端から Tab で抜けるときは、パネルの直前・直後にあるべきテーブルへ戻す。
    // 最後のテーブルでは次のテーブルがないため、既定の Tab 移動でキャンバスの後ろへ進ませる。
    const handleKeyDownOnPanel = (event: React.KeyboardEvent<HTMLElement>) => {
        const exit = TableTabNavigation.findExit(event, operationPanelRef.current);
        const tableElement = tableElementRef.current;
        if ((exit == null) || (tableElement == null)) {
            return;
        }

        const nextTarget = (exit === "backward") ? tableElement : findNextTableElement(tableElement, canvasElement);
        if (nextTarget == null) {
            return;
        }

        event.preventDefault();
        nextTarget.focus();
    };

    const controlMenu = (
        <Stack direction="row" sx={operationPanelStyle} ref={operationPanelRef}
            onKeyDown={handleKeyDownOnPanel} onClick={handlePreventMouseEvent}
            onMouseDown={handlePreventMouseEvent} onMouseUp={handlePreventMouseEvent}>
            <div style={OPERATION_PANEL_STYLE}>
                <ColorSelector key={`table-color-selector_${tableView.tableId}`}
                    color={tableView.headerColor.background} disabled={isLocked}
                    callback={handleSetColor} />
                {(perspectives.length > 0) && (
                    <Tooltip title={t`Perspective`} placement="top-end">
                        <IconButton onClick={handleSettingPerspectiveDialog}>
                            <VisibilityIcon />
                        </IconButton>
                    </Tooltip>
                )}
                <Tooltip title={t`Edit`} placement="top-end">
                    <IconButton onClick={handleOpenEditDialog}>
                        <EditIcon />
                    </IconButton>
                </Tooltip>
                <Tooltip title={t`Duplicate`} placement="top-end">
                    <span>
                        <IconButton aria-label={t`Duplicate`} disabled={isLocked} onClick={handleDuplicate}>
                            <ContentCopyIcon />
                        </IconButton>
                    </span>
                </Tooltip>
                <Tooltip title={t`Delete`} placement="top-end">
                    <span>
                        <IconButton aria-label={t`Delete`} disabled={isLocked} onClick={() => onOpenDeleteDialog(true)}>
                            <DeleteIcon />
                        </IconButton>
                    </span>
                </Tooltip>
            </div>
        </Stack>
    );

    return ReactDOM.createPortal(controlMenu, toolbarCanvasElement);
};

const findNextTableElement = (tableElement: HTMLElement, canvasElement: HTMLElement | null): HTMLElement | null => {
    if (canvasElement == null) {
        return null;
    }

    const tableElements = Array.from(canvasElement.querySelectorAll<HTMLElement>(`.${ERD_TABLE_VIEW_CLASS_NAME}`));
    return TableTabNavigation.findNextTabStop(tableElement, tableElements);
};


const OPERATION_PANEL_STYLE = {
    backgroundColor: "var(--mui-palette-erd-panelOverlay)",
    borderRadius: "10px"
} as const;

export default ErdTableView;
