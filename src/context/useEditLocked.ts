import React from "react";

import EditLockContext from "~/context/EditLockContext";

/** Returns `true` while the canvas refuses edits, so that the caller can disable its editing controls. */
const useEditLocked = (): boolean => {
    const { editLockStatus } = React.useContext(EditLockContext);

    return (editLockStatus === "locked");
};

export default useEditLocked;
