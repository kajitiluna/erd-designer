import React from "react";

import type { TutorialId } from "~/components/user-preference/TutorialProgress";
import TutorialProgressContext from "~/context/TutorialProgressContext";
import TutorialDialog from "~/features/tutorial/TutorialDialog";

type UseTutorialArgs = {
    tutorialId: TutorialId,
    /** Whether the feature is in a state worth explaining; the tutorial then opens by itself shortly after, until it has been seen. */
    autoOpen: boolean
};

/** Shows a tutorial once by itself, and again whenever `openTutorial` is called. */
const useTutorial = ({ tutorialId, autoOpen }: UseTutorialArgs) => {
    const { isSeen, markSeen } = React.useContext(TutorialProgressContext);
    const [openedBy, setOpenedBy] = React.useState<"none" | "auto" | "request">("none");

    const isAutoOpenable = autoOpen && (isSeen(tutorialId) === false);
    const isOpen = (openedBy === "request") || ((openedBy === "auto") && isAutoOpenable);

    // 開いた画面をまず見せる。同時に重ねると、何を開いたのか分からないまま覆われて驚かせてしまう。
    React.useEffect(() => {
        if (isAutoOpenable === false) {
            return;
        }

        const timeoutId = setTimeout(() => {
            setOpenedBy(previous => (previous === "none") ? "auto" : previous);
        }, AUTO_OPEN_DELAY_MS);

        // 入力中に開くとフォーカスを奪って文字を失わせるため、今回は見送る。未読のままなので、次に画面を開いたときに出る。
        const cancelAutoOpen = () => clearTimeout(timeoutId);
        document.addEventListener("keydown", cancelAutoOpen, { capture: true, once: true });

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener("keydown", cancelAutoOpen, { capture: true });
        };
    }, [isAutoOpenable]);

    const openTutorial = () => {
        setOpenedBy("request");
    };

    const handleClose = () => {
        setOpenedBy("none");
        markSeen(tutorialId);
    };

    const tutorialDialog = isOpen && (
        <TutorialDialog tutorialId={tutorialId} isRequested={openedBy === "request"} onClose={handleClose} />
    );

    return { tutorialDialog, openTutorial };
};

const AUTO_OPEN_DELAY_MS = 500;

export default useTutorial;
