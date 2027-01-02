import React from "react";
import {
    Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider,
    Grid, Paper, Stack, Table, TableBody, TableContainer, Typography
} from "@mui/material";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";

import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import ErdDocument from "~/models/ErdDocument";
import ColumnGroupModel from "~/models/database/ColumnGroupModel";
import ColumnModel from "~/models/database/ColumnModel";
import ColumnGroupEditDialog from "~/features/editor/ColumnGroupEditDialog";
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import { ColumnWrapModel, initHandleCloseDialog } from "~/features/editor/support";
import EditLockNotice from "~/features/editor/EditLockNotice";
import useItemListPanel, { initColumnTableHelper as initColumnTableHelper } from "~/features/editor/useItemListPanel";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import DialogSubmitKey from "~/components/keyboard/DialogSubmitKey";
import ResizableTextField from "~/components/ResizableTextField";

type ColumnGroupViewProps = {
    isOpen: boolean,
    viewMode: "select" | "edit",
    initialColumnGroupId?: string,
    onSelect?: (columnWrapModel: ColumnWrapModel) => void,
    onClose: () => void
};

const ColumnGroupView = ({
    isOpen, viewMode, initialColumnGroupId, onSelect = () => { }, onClose
}: ColumnGroupViewProps) => {
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const isLocked = useEditLocked();
    const erdDocument = documentsHolder.current();

    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();

    const confirmColumnGroup = (target: ColumnGroupModel) => {
        if (isLocked) {
            return;
        }

        if (target.columnGroupId === initialColumnGroupId) {
            onClose();
            return;
        }

        const columnModels = target.columnModelIds
            .map(columnModelId => erdDocument.findColumnModel(columnModelId))
            .filter((columnModel): columnModel is SimpleColumnModel =>
                (columnModel != null) && ColumnModel.isSimpleColumn(columnModel));

        const columnWrapModel: ColumnWrapModel = {
            modelType: "group",
            columnGroupModel: target,
            columnModels: columnModels
        };

        onSelect(columnWrapModel);
        onClose();
    };

    const { listPanel, selectedItem, editMode, reset } = useItemListPanel({
        viewMode, isOpen, initialSelectedKey: initialColumnGroupId, items: erdDocument.getColumnGroupModels(),
        onConfirm: confirmColumnGroup,
        create: () => new ColumnGroupModel({}),
        toKey: (target: ColumnGroupModel) => target.columnGroupId,
        toTitle: (target: ColumnGroupModel) => target.groupName
    });
    const focusRef = useAutoFocus<HTMLButtonElement>((selectedItem != null) && (editMode === "delete"));

    const mainPanel = (
        <Grid container spacing={3}>
            <Grid size={3}>
                <Paper elevation={4} sx={{ p: 1, display: 'flex', flexDirection: 'column', height: "300px" }}>
                    {listPanel}
                </Paper>
            </Grid>
            <Grid size={9} sx={{ height: "100%" }}>
                <Paper elevation={4} sx={{ p: 1, overflowY: "auto", height: "300px" }}>
                    {initColumnDetailPanel(erdDocument, selectedItem)}
                </Paper>
            </Grid>
        </Grid>
    );

    // OK ボタンが無効 (未選択、または初期と同じグループ) のときは、キー操作でも確定しない。
    const unchanged = (selectedItem == null) || (selectedItem.columnGroupId === initialColumnGroupId);
    const confirmSelectedGroup = () => {
        if ((selectedItem == null) || unchanged) {
            return;
        }

        confirmColumnGroup(selectedItem);
    };

    const initActionPanel = (mode: "select" | "edit") => {
        if (mode === "edit") {
            return (
                <Button onClick={onClose} ><Trans>Close</Trans></Button>
            );
        }

        return (<>
            <Button onClick={onClose}><Trans>Cancel</Trans></Button>
            <Button variant="contained" disabled={isLocked || unchanged} onClick={confirmSelectedGroup}>OK</Button>
        </>);
    };

    // 決定ボタンがあるのは select モードだけ。edit モードは Close のみなので Ctrl/Cmd + Enter を割り当てない。
    const handleKeyDownCapture = DialogSubmitKey.initHandleCtrlEnterCapture(
        (viewMode === "select") ? confirmSelectedGroup : undefined);

    // 削除確認ダイアログを閉じる (削除を実行せず選択は維持する)
    const handleCloseDialog = () => reset();
    const handleDeleteGroup = () => {
        if (selectedItem == null) {
            return;
        }

        const loggingMessage = `Delete Column Group: ${JSON.stringify(selectedItem)}`;
        documentsHolder.deleteColumnGroup(selectedItem.columnGroupId, loggingMessage);

        reset(true);
    };

    const quotedGroupName = `'${selectedItem?.groupName ?? ""}'`;
    const deleteDialog = ((selectedItem == null) || (editMode !== "delete")) ? null : (
        <Dialog open={(selectedItem != null) && (editMode === "delete")} onClose={handleCloseDialog}>
            <DialogTitle><Trans>Delete column group?</Trans></DialogTitle>
            <DialogContent>
                <DialogContentText>
                    <Trans>Are you sure to delete the column group {quotedGroupName} ?</Trans>
                </DialogContentText>
                <Alert severity="warning" sx={{ marginTop: 2 }}>
                    <Trans>This action will also remove its definitions from related tables.</Trans>
                </Alert>
            </DialogContent>
            <DialogActions>
                <Button onClick={handleCloseDialog}><Trans>Cancel</Trans></Button>
                <Button variant="contained" color="error" ref={focusRef} disabled={isLocked}
                    onClick={handleDeleteGroup}><Trans>Delete</Trans></Button>
            </DialogActions>
        </Dialog>
    );

    return (<>
        <Dialog fullWidth maxWidth={withLogicalName ? "xl" : "lg"} sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)} onKeyDownCapture={handleKeyDownCapture}>
            <DialogTitle>
                {(viewMode === "select") ? <Trans>Select Column Group</Trans> : <Trans>Column Groups</Trans>}
            </DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    {mainPanel}
                </Stack>
            </DialogContent>
            <DialogActions>{initActionPanel(viewMode)}</DialogActions>
        </Dialog>
        {(selectedItem != null) && (editMode === "edit") && (
            <ColumnGroupEditDialog
                isOpen={editMode != null}
                columnGroup={selectedItem}
                onClose={() => reset(true)} />
        )}
        {deleteDialog}
    </>);
};

const initColumnDetailPanel = (erdDocument: ErdDocument, columnGroup: ColumnGroupModel | null) => {
    if (columnGroup == null) {
        return (
            <Box sx={{
                textAlign: "center", display: "flex",
                flexDirection: "column", justifyContent: "center", height: "100%"
            }}>
                <Typography variant="body2" gutterBottom><Trans>Select column group.</Trans></Typography>
            </Box>
        );
    }

    const { tableHeader, initColumnRow } = initColumnTableHelper(erdDocument, true)

    return (
        <Stack direction="column" spacing={1}
            sx={{ alignItems: "stretch", justifyContent: "space-between", height: "100%" }}>
            <TableContainer>
                <Table stickyHeader size="small" aria-label={t`column view table`} style={{ tableLayout: "fixed" }}>
                    {tableHeader}
                    <TableBody>
                        {columnGroup.columnModelIds.map(columnModelId => initColumnRow(columnModelId))}
                    </TableBody>
                </Table>
            </TableContainer>
            <ResizableTextField variant="outlined" label={t`Description`} rows={3}
                slotProps={{ input: { readOnly: true } }}
                value={columnGroup.description} />
        </Stack>
    );
};

export default ColumnGroupView;