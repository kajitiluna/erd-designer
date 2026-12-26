import React from "react";

import type { TutorialId } from "~/components/user-preference/TutorialProgress";
import TutorialProgressContext from "~/context/TutorialProgressContext";
import TutorialDialog from "~/features/tutorial/TutorialDialog";

type UseTutorialArgs = {
    tutorialId: TutorialId,
    /** Whether the feature is in a state worth explaining; the tutorial then opens by itself until it has been seen. */
    autoOpen: boolean
};

/** Shows a tutorial once by itself, and again whenever `openTutorial` is called. */
const useTutorial = ({ tutorialId, autoOpen }: UseTutorialArgs) => {
    const { isSeen, markSeen } = React.useContext(TutorialProgressContext);
    const [isRequested, setRequested] = React.useState<boolean>(false);

    const isOpen = isRequested || (autoOpen && (isSeen(tutorialId) === false));

    const openTutorial = () => {
        setRequested(true);
    };

    const handleClose = () => {
        setRequested(false);
        markSeen(tutorialId);
    };

    const tutorialDialog = isOpen && (<TutorialDialog tutorialId={tutorialId} onClose={handleClose} />);

    return { tutorialDialog, openTutorial };
};

export default useTutorial;
