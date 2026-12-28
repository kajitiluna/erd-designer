import React from "react";
import {
    Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
    FormControl, FormControlLabel, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography
} from "@mui/material";
import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

import download from "~/components/file-downloader";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import DialogSubmitKey from "~/components/keyboard/DialogSubmitKey";
import ErdDocument from "~/models/ErdDocument";
import { createDdl } from "~/models/schema/create-ddl";
import ErdSettingModel from "~/models/ErdSettingModel";
import ExportDdlSettingModel, { DdlCommentStyle } from "~/models/ExportDdlSettingModel";
import { ErdDocumentsHolder } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import { initHandleEnterKeyDown } from "~/features/editor/support";

type ExportDdlViewProps = {
    documentsHolder: ErdDocumentsHolder,
    isViewOpen: boolean,
    onClose: () => void
};

const ExportDdlView = ({ documentsHolder, isViewOpen, onClose }: ExportDdlViewProps) => {
    const { t } = useLingui();
    const isLocked = useEditLocked();
    const erdDocument: ErdDocument = documentsHolder.current();
    const erdSetting: ErdSettingModel = erdDocument.erdSettingModel;
    const exportSetting: ExportDdlSettingModel = erdSetting.exportDdlSetting;

    const [fileName, setFileName] = React.useState<string>(exportSetting.fileName);
    const [withTable, setWithTable] = React.useState<boolean>(exportSetting.withTable);
    const [withIndex, setWithIndex] = React.useState<boolean>(exportSetting.withIndex);
    const [withForeignKey, setWithForeignKey] = React.useState<boolean>(exportSetting.withForeignKey);
    const [withSchema, setWithSchema] = React.useState<boolean>(exportSetting.withSchema);
    const [withComment, setWithComment] = React.useState<boolean>(exportSetting.withComment);
    const [withTableTemplate, setWithTableTemplate] = React.useState<boolean>(exportSetting.withTableTemplate);
    const [commentStyle, setCommentStyle] = React.useState<DdlCommentStyle>(exportSetting.commentStyle);
    const [commentSeparator, setCommentSeparator] = React.useState<string>(exportSetting.commentSeparator);
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isViewOpen);

    const database = erdDocument.getDatabase();
    const invalidMessages = initInvalidMessages(erdDocument);

    const handleExport = () => {
        if (invalidMessages.length > 0) {
            return;
        }

        const ddlOption = {
            withTable, withIndex, withForeignKey, withSchema: withSchema && database.supportsSchema,
            withComment, withTableTemplate, commentStyle, commentSeparator
        };
        const ddlQuery = createDdl(erdDocument, ddlOption);
        const ddlFileName = (fileName.toLowerCase().endsWith(".sql") || fileName.toLowerCase().endsWith(".ddl"))
            ? fileName : `${fileName}.sql`;
        const downloadContent = new Blob([ddlQuery], { type: 'text/plain' });

        // DDL をローカルにダウンロード
        download(ddlFileName, downloadContent);

        const nextExportSetting = new ExportDdlSettingModel({
            fileName, withTable, withIndex, withForeignKey, withSchema, withComment,
            withTableTemplate, commentStyle, commentSeparator
        });
        // 設定が変更された場合のみ保存する。ロック中も出力はできるが、erd は更新しない
        if ((isLocked === false) && (nextExportSetting.equals(exportSetting) === false)) {
            const nextErSetting = erdSetting.update({ exportDdlSetting: nextExportSetting });

            const loggingMessage = "Update Export DDL Setting. " +
                JSON.stringify({ before: exportSetting, after: nextExportSetting });
            documentsHolder.updateErdSetting(nextErSetting, loggingMessage);
        }

        onClose();
    };

    const handleEnterDown = initHandleEnterKeyDown(handleExport);
    const handleKeyDownCapture = DialogSubmitKey.initHandleCtrlEnterCapture(handleExport);
    const disabledSeparator = (withComment === false) || (commentStyle === "logical_name");

    const mdSize = database.supportsSchema ? 4 : 3;

    const optionPanel = (
        <Paper elevation={4} sx={{ p: 2 }}>
            <Stack direction="column" spacing={2}>
                <Typography variant="subtitle1" gutterBottom>CREATE :</Typography>
                <Grid container sx={{ justifyContent: "flex-start", alignItems: "center" }}>
                    <Grid size={{ md: mdSize, sm: 6 }}>
                        <FormControlLabel label={t`Tables`} control={
                            <Checkbox checked={withTable === true}
                                onChange={(event) => setWithTable(event.target.checked)} />} />
                    </Grid>
                    <Grid size={{ md: mdSize, sm: 6 }}>
                        <FormControlLabel label={t`Indexes`} control={
                            <Checkbox checked={withIndex === true}
                                onChange={(event) => setWithIndex(event.target.checked)} />} />
                    </Grid>
                    <Grid size={{ md: mdSize, sm: 6 }}>
                        <FormControlLabel label={t`Foreign Keys`} control={
                            <Checkbox checked={withForeignKey === true}
                                onChange={(event) => setWithForeignKey(event.target.checked)} />} />
                    </Grid>
                    {(database.supportsSchema) && (
                        <Grid size={{ md: mdSize, sm: 6 }}>
                            <FormControlLabel label={t`Schemas`} control={
                                <Checkbox checked={withSchema === true}
                                    onChange={(event) => setWithSchema(event.target.checked)} />} />
                        </Grid>
                    )}
                    <Grid size={{ md: mdSize, sm: 6 }}>
                        <FormControlLabel label={t`Table templates`} control={
                            <Checkbox checked={withTableTemplate === true}
                                onChange={(event) => setWithTableTemplate(event.target.checked)} />} />
                    </Grid>
                </Grid>
                <Grid container spacing={1} sx={{ justifyContent: "flex-start", alignItems: "center" }}>
                    <Grid size={{ xs: 3 }}>
                        <FormControlLabel label={t`Comments`} control={
                            <Checkbox checked={withComment === true}
                                onChange={(event) => setWithComment(event.target.checked)} />} />
                    </Grid>
                    <Grid size={{ xs: 4 }}>
                        <FormControl fullWidth size="small">
                            <InputLabel id="ddl-comment-style-label"><Trans>Comment Style</Trans></InputLabel>
                            <Select labelId="ddl-comment-style-label" label={t`Comment Style`}
                                value={commentStyle} disabled={withComment === false}
                                onChange={(event) => setCommentStyle(event.target.value as DdlCommentStyle)}>
                                <MenuItem value="logical_name"><Trans>Logical Name</Trans></MenuItem>
                                <MenuItem value="with_description"><Trans>Logical Name + Description</Trans></MenuItem>
                            </Select>
                        </FormControl>
                    </Grid>
                    <Grid size={{ xs: 3 }} sx={{ textAlign: "right", paddingRight: 2 }}>
                        <Typography variant="body2" color={disabledSeparator ? "textSecondary" : "textPrimary"}>
                            <Trans>Comment separator :</Trans>
                        </Typography>
                    </Grid>
                    <Grid size={{ xs: 1 }}>
                        <TextField variant="outlined" size="small" fullWidth multiline rows={1}
                            disabled={disabledSeparator} value={commentSeparator}
                            onChange={event => setCommentSeparator(event.target.value)} />
                    </Grid>
                </Grid>
            </Stack>
        </Paper>
    );

    return (
        <Dialog fullWidth maxWidth="md" open={isViewOpen} onClose={onClose} onKeyDownCapture={handleKeyDownCapture}>
            <DialogTitle><Trans>Export DDL</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <TextField inputRef={autoFocusRef} fullWidth required variant="outlined"
                        label={t`DDL File Name`} value={fileName}
                        onChange={event => setFileName(event.target.value)} onKeyDown={handleEnterDown} />
                    {optionPanel}
                    {(invalidMessages.length > 0) && (
                        <Alert severity="error">
                            {invalidMessages.map((message, index) => (
                                <Typography key={`export-ddl_message-${index}`} variant="body1">
                                    {message}
                                </Typography>
                            ))}
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}><Trans>Cancel</Trans></Button>
                <Button variant="contained" disabled={invalidMessages.length > 0}
                    onClick={handleExport}><Trans>Export DDL</Trans></Button>
            </DialogActions>
        </Dialog>
    );
};

const initInvalidMessages = (erdDocument: ErdDocument) => {
    return erdDocument.getTableViewModels()
        .filter(tableView => tableView.tableModel.columnEntries.length === 0)
        .map(tableView => {
            const tableName = tableView.tableModel.physicalName;
            return t`Table "${tableName}" has no columns.`;
        });
}

export default ExportDdlView;