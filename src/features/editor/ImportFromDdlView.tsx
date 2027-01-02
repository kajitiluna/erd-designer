import React from "react";
import {
    Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider, Grid,
    Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography
} from "@mui/material";
import { Trans } from "@lingui/react/macro";

import useAutoFocus from "~/components/keyboard/useAutoFocus";
import DialogSubmitKey from "~/components/keyboard/DialogSubmitKey";
import ResizableTextField from "~/components/ResizableTextField";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import ErdDocument from "~/models/ErdDocument";
import { DdlLoadResult, importDdl, loadDdl } from "~/models/schema/ddl-loader";
import { LocalSettingContext } from "~/context/LocalSettingContext";
import useEditLocked from "~/context/useEditLocked";
import TableViewModel from "~/models/TableViewModel";
import RelationViewModel from "~/models/RelationViewModel";
import LineViewModel from "~/models/LineViewModel";
import EditLockNotice from "~/features/editor/EditLockNotice";
import { initHandleCloseDialog } from "~/features/editor/support";

type ImportFromDdlViewProps = {
    isOpen: boolean;
    onClose: () => void;
};

const ImportFromDdlView = ({ isOpen, onClose }: ImportFromDdlViewProps) => {
    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const erdDocument: ErdDocument = documentsHolder.current();
    const { localSetting } = React.useContext(LocalSettingContext);

    const [ddl, setDdl] = React.useState<string>("");
    const [commentSeparator, setCommentSeparator] = React.useState<string>("");
    const [loadResult, setLoadResult] = React.useState<DdlLoadResult | null>(null);
    const autoFocusRef = useAutoFocus<HTMLTextAreaElement>(isOpen);
    const isLocked = useEditLocked();

    // Check DDL ボタンと同じく、DDL が空なら何もしない。
    const checkDdl = () => {
        if (ddl.trim() === "") {
            return;
        }

        const ddlLoadResult: DdlLoadResult = loadDdl(erdDocument, ddl, commentSeparator);
        setLoadResult(ddlLoadResult);
    };

    const handleCheckingDdl = (event: React.MouseEvent) => {
        event.stopPropagation();
        checkDdl();
    };

    if (loadResult == null) {
        // この段で押せる決定ボタンは Check DDL だけなので、Ctrl/Cmd + Enter もそれに限る。
        const handleCheckKeyDownCapture = DialogSubmitKey.initHandleCtrlEnterCapture(isLocked ? undefined : checkDdl);

        return (
            <Dialog fullWidth maxWidth="lg" sx={{ userSelect: "none" }}
                open={isOpen && (loadResult == null)} onClose={initHandleCloseDialog(onClose)}
                onKeyDownCapture={handleCheckKeyDownCapture}>
                <DialogTitle><Trans>Import from DDL (Experimental)</Trans></DialogTitle>
                <DialogContent>
                    <Stack spacing={3}>
                        <Divider />
                        <EditLockNotice />
                        <DialogContentText><Trans>Input DDL to import tables, columns and relations.</Trans></DialogContentText>
                        <ResizableTextField inputRef={autoFocusRef} variant="outlined" fullWidth rows="10"
                            disabled={isLocked}
                            label="DDL" value={ddl} onChange={event => setDdl(event.target.value)} />
                        <Grid container spacing={1} sx={{ alignItems: "center", paddingLeft: 1 }}>
                            <Grid size={{ xs: 9 }}>
                                <Typography variant="subtitle2">
                                    <Trans>
                                        If the string specified as the Comment Separator is found in a comment,
                                        the comment will be split at the first occurrence.
                                        The part before the separator is assigned to the logical name,
                                        and the part after is assigned to the description.
                                    </Trans>
                                </Typography>
                            </Grid>
                            <Grid size={{ xs: 2 }} sx={{ textAlign: "right" }}>
                                <Typography variant="body2"><Trans>Comment separator :</Trans></Typography>
                            </Grid>
                            <Grid size={{ xs: 1 }}>
                                <TextField variant="outlined" size="small" fullWidth disabled={isLocked}
                                    value={commentSeparator}
                                    onChange={event => setCommentSeparator(event.target.value)} />
                            </Grid>
                        </Grid>
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={onClose}><Trans>Cancel</Trans></Button>
                    <Button variant="contained" disabled={isLocked || (ddl.trim() === "")}
                        onClick={handleCheckingDdl}><Trans>Check DDL</Trans></Button>
                </DialogActions>
            </Dialog >
        );
    }

    const { summaries, tableDefinitions } = loadResult;
    const invalidState = (tableDefinitions.length === 0) || summaries.some(summary => (summary.result === "failure"));

    const tablePanel = (
        <Table stickyHeader size="small">
            <TableHead>
                <TableRow>
                    <TableCell><Trans>Result</Trans></TableCell>
                    <TableCell>SQL</TableCell>
                    <TableCell><Trans>Message</Trans></TableCell>
                </TableRow>
            </TableHead>
            <TableBody>
                {summaries.map((summary, index) => {
                    const severity = (summary.result === "failure") ? "error"
                        : ((summary.result === "warning") || (summary.result == "skipped")) ? "warning"
                            : "success";
                    return (
                        <TableRow key={`import-ddl-table_${index}`}>
                            <TableCell><Alert severity={severity}>{summary.result}</Alert></TableCell>
                            <TableCell>{summary.sql}</TableCell>
                            <TableCell>{summary.message.split("\n").map((text, indexText) => (
                                <span key={`import-ddl-table_${index}_text_${indexText}`}>{text}<br /></span>
                            ))}</TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );

    const handleBack = (event: React.MouseEvent) => {
        event.stopPropagation();

        setLoadResult(null);
    };

    const handleComplete = (event: React.MouseEvent) => {
        event.stopPropagation();
        completeImport();
    };

    // Import ボタンと同じく、失敗を含む結果では何もしない。
    const completeImport = () => {
        if (invalidState === true) {
            return;
        }

        const { tableModels, columnModels, columnShareModels, relationModels }
            = importDdl(erdDocument.getDatabase(), loadResult, commentSeparator);

        const arrangeCount = Math.ceil(Math.sqrt(tableModels.length));
        const tableViewModels = tableModels.map((tableModel, index) => {
            const xCount = index % arrangeCount;
            const yCount = Math.trunc(index / arrangeCount);

            const color = localSetting.defaultColor;

            return new TableViewModel({
                tableModel: tableModel,
                corner: { left: xCount * 700, top: yCount * 350 },
                headerColor: { background: color.background, foreground: color.foreground }
            });
        });

        const relationViewModels = relationModels.map(relationModel =>
            new RelationViewModel({
                relationModel: relationModel,
                lineViewModel: new LineViewModel({ strokeWidth: 1 }),
            })
        );

        documentsHolder.importDdl({
            tableViewModels, columnModels, columnShareModels, relationViewModels
        });

        onClose();
    };

    // この段で押せる決定ボタンは Import だけなので、Ctrl/Cmd + Enter もそれに限る (Back は割り当てない)。
    const handleImportKeyDownCapture = DialogSubmitKey.initHandleCtrlEnterCapture(
        isLocked ? undefined : completeImport);

    return (
        <Dialog fullWidth maxWidth="lg" open={isOpen && (loadResult != null)} onClose={initHandleCloseDialog(onClose)}
            onKeyDownCapture={handleImportKeyDownCapture}>
            <DialogTitle><Trans>Import from DDL (Experimental)</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    <Paper sx={{ width: "100%", overflow: "hidden" }}>
                        <TableContainer sx={{ maxHeight: 400 }}>
                            {tablePanel}
                        </TableContainer>
                    </Paper>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Stack direction="column" spacing={2}
                    sx={{ alignItems: "stretch", width: "100%", paddingLeft: 2, paddingRight: 2, userSelect: "none" }}>
                    <Alert severity="warning" sx={{ margin: 2 }}>
                        <Trans>This is an experimental feature. Please note the following limitations:</Trans>
                        <ul>
                            <li>
                                <Trans>
                                    Import processing is limited to the DDL statements in itself.
                                    References to existing tables that are not defined in the imported DDL are not supported.
                                </Trans>
                            </li>
                            <li><Trans>Not all DDL statements are currently supported.</Trans></li>
                        </ul>
                        <Trans>
                            If the import results differ from what you expected, please submit an issue on{" "}
                            <a href="https://github.com/kajitiluna/erd-designer/issues" target="_blank" rel="noreferrer">GitHub</a>
                            {" "}with the following information:
                        </Trans>
                        <ul>
                            <li><Trans>The DDL you attempted to import</Trans></li>
                            <li><Trans>Your expected results and the actual outcome or error messages that occurred</Trans></li>
                        </ul>
                    </Alert>
                    <Stack direction="row" spacing={2} sx={{ justifyContent: "flex-end" }}>
                        <Button onClick={onClose}><Trans>Cancel</Trans></Button>
                        <Button variant="outlined" onClick={handleBack}><Trans>Back</Trans></Button>
                        <Button variant="contained" disabled={isLocked || invalidState}
                            onClick={handleComplete}><Trans>Import</Trans></Button>
                    </Stack>
                </Stack>
            </DialogActions>
        </Dialog >
    );
};

export default ImportFromDdlView;