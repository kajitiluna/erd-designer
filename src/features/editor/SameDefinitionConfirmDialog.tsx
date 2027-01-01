import React from "react";
import {
    Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography
} from "@mui/material";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";

import useAutoFocus from "~/components/keyboard/useAutoFocus";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import { initHandleCloseDialog } from "~/features/editor/support";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import { Database } from "~/models/database";

type SameDefinitionConfirmDialogProps = {
    inputDefinition: ColumnShareModel,
    existingDefinition: ColumnShareModel,
    onUseShared: () => void,
    onRegisterSeparately: () => void,
    onCancel: () => void
};

/** Asks whether a new column should reuse the shared definition that has the same name and type. */
const SameDefinitionConfirmDialog = ({
    inputDefinition, existingDefinition, onUseShared, onRegisterSeparately, onCancel
}: SameDefinitionConfirmDialogProps) => {
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const autoFocusRef = useAutoFocus<HTMLButtonElement>(true);

    const erdDocument = documentsHolder.current();
    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();

    const tableNames = erdDocument.findTablesUsingColumnShare(existingDefinition.columnShareModelId)
        .map(tableModel => tableModel.physicalName)
        .join(", ");
    const replacedLabels = findReplacedLabels(
        inputDefinition, existingDefinition, erdDocument.getDatabase(), withLogicalName
    ).join(", ");

    return (
        <Dialog open fullWidth maxWidth="sm" onClose={initHandleCloseDialog(onCancel)}>
            <DialogTitle><Trans>Use the existing column definition?</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={2}>
                    <DialogContentText>
                        <Trans>
                            A column with the same name and type already exists.
                            If you share it, later changes to its name or type apply to every table that uses it.
                        </Trans>
                    </DialogContentText>
                    <Stack spacing={0.5}>
                        <Typography variant="subtitle2">
                            {existingDefinition.physicalName}
                            {withLogicalName && ` / ${existingDefinition.logicalName}`}
                            {` : ${existingDefinition.specifiedColumnType()}`}
                        </Typography>
                        {(existingDefinition.description !== "") && (
                            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                                {existingDefinition.description}
                            </Typography>
                        )}
                        {(tableNames !== "") && (<Typography variant="body2"><Trans>Used in: {tableNames}</Trans></Typography>)}
                    </Stack>
                    {(replacedLabels !== "") && (
                        <Alert severity="warning" variant="outlined">
                            <Trans>
                                If you share it, the values you entered for {replacedLabels} are
                                replaced by those of the existing definition.
                            </Trans>
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onCancel}><Trans>Cancel</Trans></Button>
                <Button onClick={onRegisterSeparately}><Trans>Register separately</Trans></Button>
                <Button variant="contained" ref={autoFocusRef} onClick={onUseShared}><Trans>Use shared definition</Trans></Button>
            </DialogActions>
        </Dialog>
    );
};

// 空欄は失われる入力が無いので知らせない。論理名は物理名から自動入力されるため、同じ値なら未入力とみなす。
const findReplacedLabels = (
    input: ColumnShareModel, existing: ColumnShareModel, database: Database, withLogicalName: boolean
): string[] => {
    const inputLogicalName = (withLogicalName && (input.logicalName !== input.physicalName)) ? input.logicalName : "";
    const comparisons = [
        { label: t`Logical Name`, inputValue: inputLogicalName, existingValue: existing.logicalName },
        { label: t`Description`, inputValue: input.description, existingValue: existing.description },
        { label: t`Check Expression`, inputValue: input.checkExpression, existingValue: existing.checkExpression },
        {
            label: t`Character Set`,
            inputValue: input.characterSet(database), existingValue: existing.characterSet(database)
        },
        { label: t`Collate`, inputValue: input.collate, existingValue: existing.collate },
        { label: t`Other Option`, inputValue: input.optionExpression, existingValue: existing.optionExpression }
    ];

    return comparisons
        .filter(comparison => (comparison.inputValue !== "") && (comparison.inputValue !== comparison.existingValue))
        .map(comparison => comparison.label);
};

export default SameDefinitionConfirmDialog;
