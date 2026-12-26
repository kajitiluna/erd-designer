import React from "react";

import EditLockContext from "~/context/EditLockContext";

/** Reports to the edit lock that an edit is in progress in this window while `isEditing` is `true`. */
const useTrackEditing = (isEditing: boolean) => {
    const { trackEditing } = React.useContext(EditLockContext);

    React.useEffect(() => {
        if (isEditing === false) {
            return;
        }

        return trackEditing();
    }, [isEditing, trackEditing]);
};

export default useTrackEditing;
