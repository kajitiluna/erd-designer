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
     */
    reconcile: (current: EditLockStatus, editLockEnabled: boolean) => EditLockStatus
};

const reconcile = (current: EditLockStatus, editLockEnabled: boolean): EditLockStatus => {
    if (editLockEnabled === false) {
        return "off";
    }

    return (current === "off") ? "locked" : current;
};

const EditLockStatus: EditLockStatusOperations = { reconcile } as const;

export default EditLockStatus;
