import { Alert } from "@mui/material";
import { Trans } from "@lingui/react/macro";

import useEditLocked from "~/context/useEditLocked";

/** Tells why the controls of a dialog are disabled. Renders nothing unless the canvas is locked. */
const EditLockNotice = () => {
    const isLocked = useEditLocked();
    if (isLocked === false) {
        return null;
    }

    return (
        <Alert severity="info">
            <Trans>Editing is locked, so this dialog is view-only. Unlock it with the switch next to the diagram title.</Trans>
        </Alert>
    );
};

export default EditLockNotice;
