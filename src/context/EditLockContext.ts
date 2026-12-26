import React from "react";

import EditLockStatus from "~/models/EditLockStatus";

type EditLockHolder = {
    editLockStatus: EditLockStatus,

    /** Locks or releases the canvas in this window only. Only for a document that uses the edit lock. */
    updateEditLock: (nextStatus: "locked" | "unlocked") => void
};

const EditLockContext = React.createContext<EditLockHolder>({
    editLockStatus: "off",
    updateEditLock: () => { /* Provider 外では変更先が無いため何もしない */ }
});

export default EditLockContext;
