/** Identifies a tutorial that is shown once when its feature is first used. */
export type TutorialId = "shared-column";

/** Owns the list of tutorials the user has already seen and its serialized form. */
type TutorialProgress = {
    /** Restores the seen tutorials from an untrusted serialized value. Unknown ids are dropped. */
    toObject: (value: unknown) => readonly TutorialId[],
    serialize: (tutorialIds: readonly TutorialId[]) => string
};

const TUTORIAL_IDS: readonly TutorialId[] = ["shared-column"];
const SEPARATOR = ",";

const toObject = (value: unknown): readonly TutorialId[] => {
    if (typeof value !== "string") {
        return [];
    }

    const storedIds = value.split(SEPARATOR);
    return TUTORIAL_IDS.filter(tutorialId => storedIds.includes(tutorialId));
};

const serialize = (tutorialIds: readonly TutorialId[]): string => {
    return tutorialIds.join(SEPARATOR);
};

const TutorialProgress: TutorialProgress = { toObject, serialize } as const;

export default TutorialProgress;
