import React from "react";
import ReactDOM from "react-dom";
import {
    Box, Button, ButtonGroup, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
    Divider, FormControl, IconButton, MenuItem, Select, SelectChangeEvent, Stack, ToggleButton, Tooltip
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import FormatAlignJustifyIcon from "@mui/icons-material/FormatAlignJustify";
import FlipToBackIcon from "@mui/icons-material/FlipToBack";
import FlipToFrontIcon from "@mui/icons-material/FlipToFront";
import VerticalAlignTopIcon from "@mui/icons-material/VerticalAlignTop";
import VerticalAlignCenterIcon from "@mui/icons-material/VerticalAlignCenter";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import FormatAlignLeftIcon from "@mui/icons-material/FormatAlignLeft";
import FormatAlignCenterIcon from "@mui/icons-material/FormatAlignCenter";
import FormatAlignRightIcon from "@mui/icons-material/FormatAlignRight";
import VisibilityIcon from '@mui/icons-material/Visibility';
import { Trans, useLingui } from "@lingui/react/macro";

import ColorSelector from "~/components/ColorSelector";
import useStateRef from "~/components/useStateRef";
import PortalCanvasContext from "~/context/PortalCanvasContext";
import ViewportContext from "~/context/ViewportContext";
import { DragAction, DragActionContext } from "~/context/DragActionContext";
import EditModeContext from "~/context/EditModeContext";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import { LocalSettingContext } from "~/context/LocalSettingContext";
import ThemePreferenceContext from "~/context/ThemePreferenceContext";
import useEditLocked from "~/context/useEditLocked";
import useTrackEditing from "~/context/useTrackEditing";
import { RELEASE_ACTION, SelectEntityContext } from "~/context/SelectEntityContext";
import { handlePreventMouseEvent, withMultiSelectKey } from "~/features/canvas/support";
import MemoViewModel, { AlignType } from "~/models/MemoViewModel";
import RectangleViewModel from "~/models/RectangleViewModel";
import { EditModeType } from "~/models/EditMode";
import ColorValue from "~/models/ColorValue";

import styleClasses from "./ErdCanvas.module.css";
import SelectState from "~/models/SelectState";
import useAutoFocus from "~/components/keyboard/useAutoFocus";

export const ERD_MEMO_VIEW_CLASS_NAME = "erd-memo-view";

type StickyNoteViewProps = {
    memoViewModel: MemoViewModel,
    visible?: boolean,
    onSettingAction: () => void,
    onDragAction: (dragAction: DragAction) => void,
    foreground?: boolean
};

const StickyMemoView = ({
    memoViewModel, visible = true, onSettingAction, onDragAction, foreground = true
}: StickyNoteViewProps) => {
    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { viewport } = React.useContext(ViewportContext);
    const { editMode } = React.useContext(EditModeContext);
    const { selectState, dispatchSelectAction } = React.useContext(SelectEntityContext);
    const dragState = React.useContext(DragActionContext);
    const { colorTheme } = React.useContext(ThemePreferenceContext);
    const { dispatchLocalSetting } = React.useContext(LocalSettingContext);
    const isLocked = useEditLocked();

    const [stickyMemoEl, stickyMemoRef] = useStateRef<HTMLDivElement>();
    const textAreaRef = React.useRef<HTMLTextAreaElement>(null);
    const [isTextEdit, setTextEdit] = React.useState<boolean>(false);
    const [mouseCursorStyle, setMouseCursorStyle] = React.useState<string>("pointer");
    const [resizingDirection, setResizingDirection] = React.useState<ResizingDirection>(ResizingDirection.NO_RESIZING);

    useTrackEditing(isTextEdit);

    const selected = selectState.memoIds.has(memoViewModel.memoId);

    const handleDoubleClickPanel = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        event.stopPropagation();

        if (isLocked) {
            return;
        }

        setTextEdit(true);
        // テキスト編集モードの場合は選択状態を解除する
        // (選択状態でテキスト編集した際に backspace/delete キー押下すると、選択されたものが削除されるため)
        dispatchSelectAction({ type: "none" });
    };

    const currentRectangle = (
        (dragState.status !== "on_dragging") || (selected === false) || (resizingDirection.isResizing() === false)
    ) ? memoViewModel.rectangleViewModel
        : initCurrentRectangle(memoViewModel.rectangleViewModel, dragState.delta(), resizingDirection);

    const handleDragStart = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        if (editMode !== EditModeType.SELECT) {
            return;
        }

        event.stopPropagation();

        const mousePosition = viewport.getLogicalPosition(event);
        if (isLocked === false) {
            onDragAction({ type: "start_dragging", start: mousePosition });
        }

        if (selected === false) {
            const withMultiSelection = withMultiSelectKey(event);
            dispatchSelectAction({
                type: "memo", memoId: memoViewModel.memoId, withMultiSelection
            });
        }

        if (isLocked || (selectState.tableIds.size > 0)) {
            setMouseCursorStyle("pointer");
            return;
        }

        const direction = getResizingDirection(currentRectangle, mousePosition, selectState);

        setResizingDirection(direction);
    };

    const handleMouseMove = (event: React.MouseEvent) => {
        if ((editMode !== EditModeType.SELECT) || (dragState.status === "on_dragging")) {
            return;
        }

        if (isLocked) {
            setMouseCursorStyle("pointer");
            return;
        }

        const mousePosition = viewport.getLogicalPosition(event);
        const direction = getResizingDirection(currentRectangle, mousePosition, selectState);
        const nextStyle = initMouseCursorStyle(direction);
        setMouseCursorStyle(nextStyle);
    };

    const handleDragEnd = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        // ロック中はドラッグが始まらないため、ドラッグ状態を介さずに選択だけを確定する
        if (isLocked) {
            if ((editMode === EditModeType.SELECT) && (dragState.status !== "on_dragging") && selected) {
                completeSelection(event);
            }
            return;
        }

        if ((dragState.status !== "on_dragging") || (selected === false)) {
            return;
        }

        if (resizingDirection.isResizing() === false) {
            const delta = dragState.delta();
            if ((delta.x !== 0) || (delta.y !== 0)) {
                return;
            }

            completeSelection(event);
            return;
        }

        event.stopPropagation();

        const nextRectangle = initCurrentRectangle(
            memoViewModel.rectangleViewModel, dragState.delta(), resizingDirection);

        dispatchLocalSetting({
            type: "stickySize",
            size: { width: nextRectangle.width, height: nextRectangle.height }
        });
        const nextMemo = memoViewModel.updateRectangle(nextRectangle)

        const loggingMessage = `Update memo size. ${JSON.stringify({
            memoId: memoViewModel.memoId, before: memoViewModel.rectangleViewModel, after: nextRectangle
        })}`;
        documentsHolder.updateMemo(nextMemo, loggingMessage);

        setTextEdit(false);
        setResizingDirection(ResizingDirection.NO_RESIZING);
        setMouseCursorStyle("pointer");

        onDragAction({ type: "clear" });
    };

    const completeSelection = (event: React.MouseEvent) => {
        if ((selectState.status === "on_selecting")
            && (selectState.memoIds.has(memoViewModel.memoId))) {
            dispatchSelectAction({ type: "completed" });
            return;
        }

        const withMultiSelection = withMultiSelectKey(event);
        dispatchSelectAction({
            type: "memo", memoId: memoViewModel.memoId, withMultiSelection
        });
    };

    const handleClick = (event: React.MouseEvent) => {
        // 左クリック以外は無視
        if (event.button !== 0) {
            return;
        }

        event.stopPropagation();
    };

    const handleFocusOut = () => {
        setTextEdit(false);
        setResizingDirection(ResizingDirection.NO_RESIZING);
        setMouseCursorStyle("pointer");

        if (textAreaRef.current == null) {
            return;
        }

        const nextMemo = memoViewModel.updateMemo(textAreaRef.current.value);
        if (memoViewModel === nextMemo) {
            return;
        }

        const loggingMessage = `Update memo text. ${JSON.stringify({
            memoId: memoViewModel.memoId, before: memoViewModel.memo, after: nextMemo.memo
        })}`;
        documentsHolder.updateMemo(nextMemo, loggingMessage);
    };

    const moving = (
        selected && (dragState.status === "on_dragging") && (resizingDirection.isResizing() === false)
    ) ? dragState.delta() : { x: 0, y: 0 };

    const initTextAreaElement = () => {
        if (isTextEdit) {
            const textAreaStyle: React.CSSProperties = {
                width: `${currentRectangle.width - STICKY_PADDING * 2}px`,
                height: `${currentRectangle.height - STICKY_PADDING * 2}px`,
                color: memoViewModel.foregroundColor.toRgba(colorTheme),
                fontSize: `${memoViewModel.fontSize / 10}em`, lineHeight: "1.0",
                border: "none", background: "transparent", resize: "none", fontFamily: "inherit",
                textAlign: memoViewModel.horizontalAlign,
                overflow: "hidden", outline: "none", WebkitAppearance: "none",
                margin: `${STICKY_PADDING}px`
            };

            return (
                <textarea ref={textAreaRef} style={textAreaStyle} defaultValue={memoViewModel.memo} />
            );
        }

        const memoLines = memoViewModel.memo.split("\n");
        const baseStyle: React.CSSProperties = {
            width: "100%", height: "100%",
            color: memoViewModel.foregroundColor.toRgba(colorTheme),
            fontSize: `${memoViewModel.fontSize / 10}em`, lineHeight: "1.0",
            border: "none", background: "transparent", resize: "none", fontFamily: "inherit",
            display: "flex", flexDirection: "column",
            justifyContent: memoViewModel.verticalAlign,
            overflow: "hidden", cursor: mouseCursorStyle,
            userSelect: "none"
        };

        const initTextStyle = (index: number): React.CSSProperties => {
            return {
                textAlign: memoViewModel.horizontalAlign,
                marginLeft: `${STICKY_PADDING}px`,
                marginRight: `${STICKY_PADDING}px`,
                marginTop: (index === 0) ? `${STICKY_PADDING}px` : "0px",
                marginBottom: (index === memoLines.length - 1) ? `${STICKY_PADDING}px` : "0px"
            };
        };

        return (
            <Box sx={baseStyle}
                onMouseDown={handleDragStart} onMouseMove={handleMouseMove} onMouseUp={handleDragEnd}
                onClick={handleClick} onDoubleClick={handleDoubleClickPanel}>
                {memoLines.map((line, index) => (
                    <span key={`memo-text_${memoViewModel.memoId}-${index}`}
                        style={initTextStyle(index)}>
                        {line}<br />
                    </span>
                ))}
            </Box>
        );
    };

    // メモを編集可能にした際に、必ず textarea にフォーカスを当てる
    React.useEffect(() => {
        if (isTextEdit) {
            textAreaRef.current?.focus();
        }
    }, [isTextEdit]);

    const zIndex = (selected: boolean) => {
        if (foreground) {
            return selected ? 100 : "auto";
        }

        return selected ? -10 : -100;
    };

    const physicalPosition = viewport.toPhysicalPosition(
        { x: currentRectangle.left + moving.x, y: currentRectangle.top + moving.y }
    );
    const wrapperStyle: React.CSSProperties = {
        position: "absolute", overflow: "visible", zIndex: zIndex(selected),
        left: `${physicalPosition.x}px`, top: `${physicalPosition.y}px`,
        display: "flex", flexDirection: "column", justifyContent: "flex-start",
        boxShadow: selected ? "" : "0px 0px 7px 0px var(--mui-palette-erd-panelShadow)",
        // "&::-webkit-scrollbar": { display: "none" },
        msOverflowStyle: "none", scrollbarWidth: "none",
        ...((visible === false) && { opacity: 0, pointerEvents: 'none', userSelect: "none" })
    };
    const stickyStyle: React.CSSProperties = {
        width: `${currentRectangle.width}px`,
        height: `${currentRectangle.height}px`,
        backgroundColor: memoViewModel.backgroundColor.toRgba(colorTheme),
        // "&::-webkit-scrollbar": { display: "none" },
        msOverflowStyle: "none", scrollbarWidth: "none"
    };
    const stickyClassName = selected
        ? `${styleClasses.selectedBox} ${ERD_MEMO_VIEW_CLASS_NAME}`
        : ERD_MEMO_VIEW_CLASS_NAME;

    return (
        <Box style={wrapperStyle}>
            <Box id={memoViewModel.memoId} ref={stickyMemoRef} sx={stickyStyle}
                className={stickyClassName} data-entity-id={memoViewModel.memoId} onBlur={handleFocusOut}>
                {initTextAreaElement()}
            </Box>
            {stickyMemoEl && selected && (!isTextEdit) && (dragState.status !== "on_dragging")
                && (selectState.tableIds.size + selectState.memoIds.size === 1)
                && <StickyControlPane
                    memoViewModel={memoViewModel}
                    stickyDom={stickyMemoEl}
                    onSettingAction={onSettingAction} />}
        </Box>
    );
};

const STICKY_PADDING = 10;

type Horizontal = "none" | "left" | "right";
type Vertical = "none" | "top" | "bottom";

class ResizingDirection {

    static readonly NO_RESIZING: ResizingDirection = new ResizingDirection("none", "none");

    private static readonly MAPPING = ResizingDirection.initMapping();

    private constructor(
        public readonly horizontal: Horizontal, public readonly vertical: Vertical
    ) {
        // do nothing
    }

    private static initMapping(): Map<string, ResizingDirection> {
        return new Map([
            ["none:none", ResizingDirection.NO_RESIZING],
            ["none:top", new ResizingDirection("none", "top")],
            ["none:bottom", new ResizingDirection("none", "bottom")],
            ["left:none", new ResizingDirection("left", "none")],
            ["left:top", new ResizingDirection("left", "top")],
            ["left:bottom", new ResizingDirection("left", "bottom")],
            ["right:none", new ResizingDirection("right", "none")],
            ["right:top", new ResizingDirection("right", "top")],
            ["right:bottom", new ResizingDirection("right", "bottom")]
        ]);
    }

    static getInstance(horizontal: Horizontal, vertical: Vertical): ResizingDirection {
        return ResizingDirection.MAPPING.get(`${horizontal}:${vertical}`)
            || ResizingDirection.NO_RESIZING;
    }

    isResizing(): boolean {
        return (this.horizontal !== "none") || (this.vertical !== "none");
    }
}

const getResizingDirection = (
    rectangle: RectangleViewModel,
    mousePosition: { x: number, y: number },
    selectState: SelectState
): ResizingDirection => {

    if (selectState.tableIds.size + selectState.memoIds.size > 1) {
        return ResizingDirection.NO_RESIZING;
    }

    let horizontal: Horizontal = "none";
    if ((rectangle.left <= mousePosition.x) && (mousePosition.x <= rectangle.left + 10)) {
        horizontal = "left";
    } else if ((rectangle.right - 10 <= mousePosition.x) && (mousePosition.x <= rectangle.right)) {
        horizontal = "right";
    }

    let vertical: Vertical = "none";
    if ((rectangle.top <= mousePosition.y) && (mousePosition.y <= rectangle.top + 10)) {
        vertical = "top";
    } else if ((rectangle.bottom - 10 <= mousePosition.y) && (mousePosition.y <= rectangle.bottom)) {
        vertical = "bottom";
    }

    return ResizingDirection.getInstance(horizontal, vertical);
};

const initMouseCursorStyle = (direction: ResizingDirection) => {
    if (direction === ResizingDirection.NO_RESIZING) {
        return "pointer";
    }

    const horizontalPrefix = (direction.horizontal === "left") ? "w" : ((direction.horizontal === "right") ? "e" : "");
    const verticalPrefix = (direction.vertical === "top") ? "n" : ((direction.vertical === "bottom") ? "s" : "");

    return `${verticalPrefix}${horizontalPrefix}-resize`;
};

const MINIMUM_SIZE = 30;

const initCurrentRectangle = (
    base: RectangleViewModel, delta: { x: number, y: number }, direction: ResizingDirection
) => {
    let left = base.left;
    let right = base.right;
    let top = base.top;
    let bottom = base.bottom;

    // 横幅および縦幅が 100 未満になる場合は、幅を 100 にする
    if (direction.horizontal === "left") {
        left = (base.width - delta.x < MINIMUM_SIZE) ? base.right - MINIMUM_SIZE : base.left + delta.x;
    }
    if (direction.horizontal === "right") {
        right = (base.width + delta.x < MINIMUM_SIZE) ? base.left + MINIMUM_SIZE : base.right + delta.x;
    }
    if (direction.vertical === "top") {
        top = (base.height - delta.y < MINIMUM_SIZE) ? base.bottom - MINIMUM_SIZE : base.top + delta.y;
    }
    if (direction.vertical === "bottom") {
        bottom = (base.height + delta.y < MINIMUM_SIZE) ? base.top + MINIMUM_SIZE : base.bottom + delta.y;
    }

    return RectangleViewModel.createFromEdges({ left, top, right, bottom });
};

type StickyControlPaneProps = {
    memoViewModel: MemoViewModel,
    stickyDom: HTMLDivElement,
    onSettingAction: () => void
};

const StickyControlPane = ({ memoViewModel, stickyDom, onSettingAction }: StickyControlPaneProps) => {
    const { t } = useLingui();
    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const { editMode } = React.useContext(EditModeContext);
    const { dispatchSelectAction } = React.useContext(SelectEntityContext);
    const { toolbarCanvasElement } = React.useContext(PortalCanvasContext);
    const { dispatchLocalSetting } = React.useContext(LocalSettingContext);
    const { scaleState } = React.useContext(ViewportContext);
    const isLocked = useEditLocked();

    const [showAlignPanel, setShowAlignPanel] = React.useState<boolean>(false);
    const [isOpenDeleteDialog, setOpenDeleteDialog] = React.useState<boolean>(false);
    const focusRef = useAutoFocus<HTMLButtonElement>(isOpenDeleteDialog);
    useTrackEditing(isOpenDeleteDialog);

    const erdDocument = documentsHolder.current();
    const erdSetting = erdDocument.erdSettingModel;
    const perspectives = erdSetting.getPerspectiveModels();

    const handleSetColor = (background: ColorValue, foreground: ColorValue) => {
        dispatchLocalSetting({ type: "defaultColor", color: { background, foreground } });

        const nextMemoViewModel = memoViewModel.updateColor(background, foreground);
        if (nextMemoViewModel === memoViewModel) {
            return;
        }

        const loggingMessage = "Update memo color: " + JSON.stringify({
            memoId: memoViewModel.memoId,
            before: {
                background: memoViewModel.backgroundColor.toHex(),
                foreground: memoViewModel.foregroundColor.toHex()
            },
            after: { background: background.toHex(), foreground: foreground.toHex() }
        });
        documentsHolder.updateMemo(nextMemoViewModel, loggingMessage);
    }

    const handleChangeFontSize = (event: SelectChangeEvent<number>) => {
        const nextFontSize = Number(event.target.value);
        dispatchLocalSetting({ type: "stickyFontSize", fontSize: nextFontSize });

        const nextMemoViewModel = memoViewModel.updateFontSize(nextFontSize);
        if (nextMemoViewModel === memoViewModel) {
            return;
        }

        const loggingMessage = `Update memo font size: ${JSON.stringify({
            memoId: memoViewModel.memoId,
            before: memoViewModel.fontSize,
            after: nextFontSize
        })}`;
        documentsHolder.updateMemo(nextMemoViewModel, loggingMessage);
    };


    const handleSettingPerspectiveDialog = (event: React.MouseEvent) => {
        if (editMode != EditModeType.SELECT) {
            return;
        }

        event.stopPropagation();

        onSettingAction();
        dispatchSelectAction(RELEASE_ACTION);
    };

    const handleBackPosition = () => documentsHolder.arrangeMemo(memoViewModel.memoId, "back");
    const handleFrontPosition = () => documentsHolder.arrangeMemo(memoViewModel.memoId, "front");

    const colorForVerticalAlign = (target: AlignType) =>
        (memoViewModel.verticalAlign === target) ? "primary" : "default";
    const colorForHorizontalAlign = (target: AlignType) =>
        (memoViewModel.horizontalAlign === target) ? "primary" : "default"

    const initHandleVerticalAlign = (verticalAlign: AlignType) => {
        return () => {
            const nextMemoViewModel = memoViewModel.updateVerticalAlign(verticalAlign);
            if (nextMemoViewModel === memoViewModel) {
                return;
            }

            const loggingMessage = `Update memo vertical align: ${JSON.stringify({
                memoId: memoViewModel.memoId,
                before: memoViewModel.verticalAlign,
                after: verticalAlign
            })}`;
            documentsHolder.updateMemo(nextMemoViewModel, loggingMessage);
        };
    };

    const initHandleHorizontalAlign = (horizontalAlign: AlignType) => {
        return () => {
            const nextMemoViewModel = memoViewModel.updateHorizontalAlign(horizontalAlign);
            if (nextMemoViewModel === memoViewModel) {
                return;
            }

            const loggingMessage = `Update memo horizontal align: ${JSON.stringify({
                memoId: memoViewModel.memoId,
                before: memoViewModel.horizontalAlign,
                after: horizontalAlign
            })}`;
            documentsHolder.updateMemo(nextMemoViewModel, loggingMessage);
        };
    };

    const controlStyle: React.CSSProperties = {
        backgroundColor: "var(--mui-palette-erd-panelOverlay)", borderRadius: "10px"
    };

    const alignPanel = (showAlignPanel === false) ? null : (
        <div style={{
            position: "absolute", top: "100%", left: "50%",
            transform: "translateX(-50%)", marginTop: "5px"
        }}>
            <div style={controlStyle}>
                <Stack direction="row">
                    <ButtonGroup variant="outlined">
                        <IconButton color={colorForVerticalAlign("start")} disabled={isLocked}
                            onClick={initHandleVerticalAlign("start")}>
                            <VerticalAlignTopIcon />
                        </IconButton>
                        <IconButton color={colorForVerticalAlign("center")} disabled={isLocked}
                            onClick={initHandleVerticalAlign("center")}>
                            <VerticalAlignCenterIcon />
                        </IconButton>
                        <IconButton color={colorForVerticalAlign("end")} disabled={isLocked}
                            onClick={initHandleVerticalAlign("end")}>
                            <VerticalAlignBottomIcon />
                        </IconButton>
                    </ButtonGroup>
                </Stack>
                <Divider />
                <Stack direction="row">
                    <ButtonGroup variant="outlined">
                        <IconButton color={colorForHorizontalAlign("start")} disabled={isLocked}
                            onClick={initHandleHorizontalAlign("start")}>
                            <FormatAlignLeftIcon />
                        </IconButton>
                        <IconButton color={colorForHorizontalAlign("center")} disabled={isLocked}
                            onClick={initHandleHorizontalAlign("center")}>
                            <FormatAlignCenterIcon />
                        </IconButton>
                        <IconButton color={colorForHorizontalAlign("end")} disabled={isLocked}
                            onClick={initHandleHorizontalAlign("end")}>
                            <FormatAlignRightIcon />
                        </IconButton>
                    </ButtonGroup>
                </Stack>
            </div>
        </div>
    );

    const handleCloseConfirmationDialog = (event: React.MouseEvent) => {
        event.stopPropagation();

        setOpenDeleteDialog(false)
    };
    const handleDeleteMemo = (event: React.MouseEvent) => {
        event.stopPropagation();

        const loggingMessage = `Delete memo: ${JSON.stringify(memoViewModel)}`;
        documentsHolder.deleteMemo(memoViewModel.memoId, loggingMessage);
    };

    const deleteDialog = (
        <div onMouseDown={handlePreventMouseEvent} onMouseUp={handlePreventMouseEvent}>
            <Dialog open={isOpenDeleteDialog} onClose={handleCloseConfirmationDialog}>
                <DialogTitle><Trans>Delete memo?</Trans></DialogTitle>
                <DialogContent>
                    <DialogContentText><Trans>Are you sure to delete the memo ?</Trans></DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCloseConfirmationDialog}><Trans>Cancel</Trans></Button>
                    <Button variant="contained" color="error" ref={focusRef} disabled={isLocked}
                        onClick={handleDeleteMemo}><Trans>Delete</Trans></Button>
                </DialogActions>
            </Dialog>
        </div>
    );

    const portalContainer = toolbarCanvasElement;
    if (portalContainer == null) {
        return deleteDialog;
    };

    const portalRect = portalContainer.getBoundingClientRect();
    const memoRect = stickyDom.getBoundingClientRect();
    const menuStyle: React.CSSProperties = {
        position: "absolute",
        left: (memoRect.right - portalRect.left) / scaleState.scale,
        top: (memoRect.bottom - portalRect.top + 10) / scaleState.scale,
        transformOrigin: "top right",
        transform: `translateX(-100%) scale(${1 / scaleState.scale})`,
        pointerEvents: "auto",
    };

    const controlMenu = (
        <Stack direction="row" sx={menuStyle} onClick={handlePreventMouseEvent} onMouseDown={handlePreventMouseEvent}>
            <div style={controlStyle}>
                <ColorSelector key={`memo-color-selector_${memoViewModel.memoId}`}
                    color={memoViewModel.backgroundColor} disabled={isLocked} callback={handleSetColor} />
                <FormControl size="small">
                    <Select value={memoViewModel.fontSize} defaultValue={9} disabled={isLocked}
                        onChange={handleChangeFontSize}>
                        {FONT_SIZES.map(fontSize => <MenuItem
                            key={`select-fontsize_${memoViewModel.memoId}_${fontSize}`}
                            value={fontSize}>
                            {fontSize}
                        </MenuItem>)}
                    </Select>
                </FormControl>
                <div style={{ position: "relative", display: "inline-block" }}>
                    <Tooltip title={t`Set align`} placement="top-end">
                        <ToggleButton size="small" selected={showAlignPanel} value="check"
                            onChange={() => setShowAlignPanel(!showAlignPanel)}>
                            <FormatAlignJustifyIcon />
                        </ToggleButton>
                    </Tooltip>
                    {alignPanel}
                </div>
                {(perspectives.length > 0) && (
                    <Tooltip title={t`Perspective`} placement="top-end">
                        <IconButton onClick={handleSettingPerspectiveDialog}>
                            <VisibilityIcon />
                        </IconButton>
                    </Tooltip>
                )}
                <Tooltip title={t`To back`} placement="top-end">
                    <span>
                        <IconButton aria-label={t`To back`} disabled={isLocked} onClick={handleBackPosition}>
                            <FlipToBackIcon />
                        </IconButton>
                    </span>
                </Tooltip>
                <Tooltip title={t`To front`} placement="top-end">
                    <span>
                        <IconButton aria-label={t`To front`} disabled={isLocked} onClick={handleFrontPosition}>
                            <FlipToFrontIcon />
                        </IconButton>
                    </span>
                </Tooltip>
                <Tooltip title={t`Delete`} placement="top-end">
                    <span>
                        <IconButton aria-label={t`Delete`} disabled={isLocked} onClick={() => setOpenDeleteDialog(true)}>
                            <DeleteIcon />
                        </IconButton>
                    </span>
                </Tooltip>
            </div>
        </Stack>
    );

    return (<>
        {ReactDOM.createPortal(controlMenu, portalContainer)}
        {deleteDialog}
    </>);
};

const FONT_SIZES = [7, 9, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48, 54] as const;

export default StickyMemoView;
