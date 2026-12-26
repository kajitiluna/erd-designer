import { Alert } from "@mui/material";

import useEditLocked from "~/context/useEditLocked";

/** Tells why the controls of a dialog are disabled. Renders nothing unless the canvas is locked. */
const EditLockNotice = () => {
    const isLocked = useEditLocked();
    if (isLocked === false) {
        return null;
    }

    return (
        <Alert severity="info">
            Editing is locked, so this dialog is view-only. Unlock it with the switch next to the diagram title.
        </Alert>
    );
};

export default EditLockNotice;
