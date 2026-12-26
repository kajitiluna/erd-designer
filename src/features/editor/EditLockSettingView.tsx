import React from "react";
import {
    Button, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider, FormControl, FormControlLabel,
    Radio, RadioGroup, Stack, Typography
} from "@mui/material";

import DraggableDialog from "~/components/DraggableDialog";
import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import EditLockNotice from "~/features/editor/EditLockNotice";
import { initHandleCloseDialog } from "~/features/editor/support";

type EditLockSettingViewProps = {
    isOpen: boolean,
    onClose: () => void
};

/** Turns the edit lock of the diagram on or off. Releasing the lock for now is done with the switch on the canvas. */
const EditLockSettingView = ({ isOpen, onClose }: EditLockSettingViewProps) => {
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const isLocked = useEditLocked();
    const erdSetting = documentsHolder.current().erdSettingModel;

    const [enabled, setEnabled] = React.useState<boolean>(erdSetting.editLockEnabled);

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setEnabled(event.target.value === "on");
    };

    const handleCompleted = () => {
        if (isLocked) {
            return;
        }

        if (enabled !== erdSetting.editLockEnabled) {
            const nextSetting = erdSetting.update({ editLockEnabled: enabled });
            documentsHolder.updateErdSetting(nextSetting, `Update edit lock: ${enabled}`);
        }

        onClose();
    };

    return (
        <DraggableDialog layoutName="edit-lock-setting" fullWidth maxWidth="sm" sx={{ userSelect: "none" }}
            open={isOpen} onClose={initHandleCloseDialog(onClose)}
            onSubmitRequest={isLocked ? undefined : handleCompleted}>
            <DialogTitle>Edit Lock</DialogTitle>
            <DialogContent>
                <Stack spacing={3}>
                    <Divider />
                    <EditLockNotice />
                    <DialogContentText>
                        Edit Lock prevents accidental changes on the canvas. This setting is saved in the diagram.
                    </DialogContentText>
                    <FormControl disabled={isLocked}>
                        <RadioGroup aria-label="Edit Lock" value={enabled ? "on" : "off"} onChange={handleChange}>
                            <FormControlLabel value="off" control={<Radio />} label="Off" />
                            <Typography variant="body2" sx={OPTION_DESCRIPTION_STYLE}>
                                The diagram can always be edited.
                            </Typography>
                            <FormControlLabel value="on" control={<Radio />} label="On" />
                            <Typography variant="body2" sx={OPTION_DESCRIPTION_STYLE}>
                                The diagram opens locked. To edit it, unlock it with the switch next to the title.
                                Unlocking is temporary and is not saved: reopening the diagram locks it again.
                            </Typography>
                        </RadioGroup>
                    </FormControl>
                    <DialogContentText variant="body2">
                        While locked, you can still view, search and export. Changes made outside this canvas,
                        such as by the CLI, are applied regardless of the lock.
                    </DialogContentText>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" disabled={isLocked} onClick={handleCompleted}>OK</Button>
            </DialogActions>
        </DraggableDialog>
    );
};

const OPTION_DESCRIPTION_STYLE = { color: "text.secondary", paddingLeft: "31px" } as const;

export default EditLockSettingView;
