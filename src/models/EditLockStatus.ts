/**
 * Edit lock of the canvas as seen by this window.
 * - `off`: the document does not use the edit lock.
 * - `locked`: the document uses it, and edits are refused.
 * - `unlocked`: the document uses it, and the user has released the lock in this window.
 */
type EditLockStatus = "off" | "locked" | "unlocked";

type EditLockStatusOperations = {
    /**
     * Follows the setting stored in the document. A document that starts using the edit lock is always locked first,
     * whoever turned it on; while it keeps using it, the user's own lock / unlock choice is kept.
     * The only exception is an outside change that lands during an edit (see `reconcileExternalChange`).
     */
    reconcile: (current: EditLockStatus, editLockEnabled: boolean) => EditLockStatus,

    /**
     * Follows a change made outside this window. When it turns the edit lock on during an edit in this window,
     * the lock starts released, so that the edit in progress can still be completed and saved.
     */
    reconcileExternalChange: (
        current: EditLockStatus, editLockEnabled: boolean, isEditing: boolean
    ) => EditLockStatus
};

const reconcileExternalChange = (
    current: EditLockStatus, editLockEnabled: boolean, isEditing: boolean
): EditLockStatus => {
    if ((current === "off") && editLockEnabled && isEditing) {
        return "unlocked";
    }

    return reconcile(current, editLockEnabled);
};

const reconcile = (current: EditLockStatus, editLockEnabled: boolean): EditLockStatus => {
    if (editLockEnabled === false) {
        return "off";
    }

    return (current === "off") ? "locked" : current;
};

const EditLockStatus: EditLockStatusOperations = { reconcile, reconcileExternalChange } as const;

export default EditLockStatus;
