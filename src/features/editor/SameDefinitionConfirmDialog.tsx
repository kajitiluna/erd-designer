import React from "react";
import {
    Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography
} from "@mui/material";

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
        inputDefinition, existingDefinition, erdDocument.getDatabase(), withLogicalName);

    return (
        <Dialog open fullWidth maxWidth="sm" onClose={initHandleCloseDialog(onCancel)}>
            <DialogTitle>Use the existing column definition?</DialogTitle>
            <DialogContent>
                <Stack spacing={2}>
                    <DialogContentText>
                        A column with the same name and type already exists.
                        If you share it, later changes to its name or type apply to every table that uses it.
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
                        {(tableNames !== "") && (<Typography variant="body2">Used in: {tableNames}</Typography>)}
                    </Stack>
                    {(replacedLabels.length > 0) && (
                        <Alert severity="warning" variant="outlined">
                            If you share it, the values you entered for {replacedLabels.join(", ")} are
                            replaced by those of the existing definition.
                        </Alert>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onCancel}>Cancel</Button>
                <Button onClick={onRegisterSeparately}>Register separately</Button>
                <Button variant="contained" ref={autoFocusRef} onClick={onUseShared}>Use shared definition</Button>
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
        { label: "Logical Name", inputValue: inputLogicalName, existingValue: existing.logicalName },
        { label: "Description", inputValue: input.description, existingValue: existing.description },
        { label: "Check Expression", inputValue: input.checkExpression, existingValue: existing.checkExpression },
        {
            label: "Character Set",
            inputValue: input.characterSet(database), existingValue: existing.characterSet(database)
        },
        { label: "Collate", inputValue: input.collate, existingValue: existing.collate },
        { label: "Other Option", inputValue: input.optionExpression, existingValue: existing.optionExpression }
    ];

    return comparisons
        .filter(comparison => (comparison.inputValue !== "") && (comparison.inputValue !== comparison.existingValue))
        .map(comparison => comparison.label);
};

export default SameDefinitionConfirmDialog;
