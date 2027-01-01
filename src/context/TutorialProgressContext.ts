import React from "react";

import type { TutorialId } from "~/components/user-preference/TutorialProgress";

export type TutorialProgressHolder = {

    isSeen: (tutorialId: TutorialId) => boolean,

    markSeen: (tutorialId: TutorialId) => void
};

const TutorialProgressContext = React.createContext<TutorialProgressHolder>({
    // 既読を保存できない Provider 外では、開くたびに自動表示されてしまうため既読として扱う
    isSeen: () => true,
    markSeen: () => { /* Provider 外では保存先が無いため何もしない */ }
});

export default TutorialProgressContext;
