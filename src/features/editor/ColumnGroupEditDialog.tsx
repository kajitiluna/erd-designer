import React from "react";
import { Button, DialogActions, DialogContent, DialogTitle, Divider, Stack, TextField } from "@mui/material";
import { Trans, useLingui } from "@lingui/react/macro";

import DraggableDialog from "~/components/DraggableDialog";
import useAutoFocus from "~/components/keyboard/useAutoFocus";
import ResizableTextField from "~/components/ResizableTextField";
import { ErdDocumentsHolder, ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import ColumnGroupModel from "~/models/database/ColumnGroupModel";
import ColumnModel from "~/models/database/ColumnModel";
import ErdDocument from "~/models/ErdDocument";
import { ColumnWrapModel, initHandleCloseDialog } from "~/features/editor/support";
import { ColumnShareModelStorageContext } from "~/context/ColumnShareModelStorageContext";
import EditLockNotice from "~/features/editor/EditLockNotice";
import useEditLocked from "~/context/useEditLocked";
import ColumnViewTable from "~/features/editor/ColumnViewTable";
import ColumnModelStorage from "~/models/ColumnModelStorage";

type ColumnGroupEditDialogProps = {
    isOpen: boolean,
    columnGroup: ColumnGroupModel,
    onClose: () => void
};

const ColumnGroupEditDialog = ({ isOpen, columnGroup, onClose }: ColumnGroupEditDialogProps) => {
    const { t } = useLingui();
    const documentsHolder: ErdDocumentsHolder = React.useContext(ErdDocumentsHolderContext);
    const erdDocument: ErdDocument = documentsHolder.current();

    const [columnShareStorage, setColumnShareStorage] = React.useState(erdDocument.getColumnShareModelStorage());
    const [columnStorage, setColumnStorage] = React.useState<ColumnModelStorage>(ColumnModelStorage.create());

    const [groupName, setGroupName] = React.useState<string>(columnGroup.groupName);
    const [columnWrapModels, setColumnWrapModels] = React.useState<ColumnWrapModel[]>(
        initColumnWrapModels(erdDocument, columnGroup)
    );
    const [description, setDescription] = React.useState<string>(columnGroup.description);
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);
    const isLocked = useEditLocked();

    const withLogicalName = erdDocument.getDisplayNameStyle().withLogicalName();

    const editValueValidated = (groupName.trim().length > 0) && (columnWrapModels.length > 0);

    const handleCompleted = () => {
        if (editValueValidated === false) {
            return;
        }

        const updatingColumnModels = columnWrapModels.flatMap(wrapModel => {
            if (wrapModel.modelType === "group") {
                return [];
            }

            return [wrapModel.columnModel];
        });
        const updatingColumnGroup = new ColumnGroupModel({
            columnGroupId: columnGroup.columnGroupId,
            groupName: groupName,
            columnModelIds: updatingColumnModels.map(columnModel => columnModel.columnModelId),
            description: description
        });

        // struct 編集セッション中に蓄積されたメンバー ColumnModel を合流させる。
        // 同一 id が両方にある場合はグループ直下の最新編集 (updatingColumnModels) を優先する。
        const mergedUpdatingColumns = [...columnStorage.getColumnModels(), ...updatingColumnModels];

        const loggingMessage = "Update Column Group. " +
            JSON.stringify({ before: columnGroup, after: updatingColumnGroup });
        documentsHolder.updateColumnGroup(
            updatingColumnGroup, mergedUpdatingColumns, columnShareStorage, loggingMessage
        );

        onClose();
    };

    return (
        <ColumnShareModelStorageContext.Provider value={{
            columnShareStorage: columnShareStorage, updateShareStorage: setColumnShareStorage,
            columnStorage: columnStorage, updateColumnStorage: setColumnStorage
        }}>
            <DraggableDialog layoutName="column-group-edit"
                fullWidth maxWidth={withLogicalName ? "lg" : "md"} sx={{ userSelect: "none" }}
                open={isOpen} onClose={initHandleCloseDialog(onClose)}
                    onSubmitRequest={isLocked ? undefined : handleCompleted}>
                <DialogTitle><Trans>Edit Column Group</Trans></DialogTitle>
                <DialogContent>
                    <Stack spacing={3}>
                        <Divider />
                        <EditLockNotice />
                        <TextField inputRef={autoFocusRef} fullWidth required variant="outlined"
                            label={t`GroupName`} value={groupName} disabled={isLocked}
                            onChange={event => setGroupName(event.target.value)} />
                        <ColumnViewTable
                            columnWrapModels={columnWrapModels}
                            availableColumnGroup={false}
                            isChildRelation={() => false}
                            isEditableColumnType={() => true}
                            onUpdateColumnWrapModels={setColumnWrapModels}
                            onUpdateCheckExpression={() => { }} />
                        <ResizableTextField variant="outlined" id="description" label={t`Description`} rows={3}
                            disabled={isLocked}
                            value={description} onChange={(event) => setDescription(event.target.value)} />
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={onClose}><Trans>Cancel</Trans></Button>
                    <Button variant="contained" disabled={isLocked || (editValueValidated === false)}
                        onClick={handleCompleted}>OK</Button>
                </DialogActions>
            </DraggableDialog>
        </ColumnShareModelStorageContext.Provider>
    );
};

const initColumnWrapModels = (erdDocument: ErdDocument, columnGroup: ColumnGroupModel): ColumnWrapModel[] => {
    return columnGroup.columnModelIds
        .map(columnModelId => erdDocument.findColumnModel(columnModelId))
        .filter(columnModel => (columnModel != null))
        .map(columnModel => {
            return ColumnModel.isStructColumn(columnModel)
                ? { modelType: "struct", columnModel: columnModel }
                : { modelType: "single", columnModel: columnModel };
        });
};

export default ColumnGroupEditDialog;