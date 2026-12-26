export const EditModeType = {
    SELECT: "SELECT",
    GRAB: "GRAB",
    CREATE_TABLE: "CREATE_TABLE",
    CREATE_RELATION: "CREATE_RELATION",
    CREATE_MEMO: "CREATE_MEMO",
} as const;

type EditMode = typeof EditModeType[keyof typeof EditModeType];

type EditModeOperations = {
    /** Returns `true` for the modes whose canvas operation adds something to the document. */
    isCreation: (editMode: EditMode) => boolean
};

const isCreation = (editMode: EditMode): boolean => {
    return (editMode !== EditModeType.SELECT) && (editMode !== EditModeType.GRAB);
};

const EditMode: EditModeOperations = { isCreation } as const;

export default EditMode;
