/** Display form of the control panel. */
export type PanelLayoutType = "normal" | "compact";

/** Owns the values of `PanelLayoutType` and restores them from their serialized form. */
type PanelLayout = {
    /** Layout used while the user has not chosen one (and for unreadable stored values). */
    initial: () => PanelLayoutType,
    /** Restores a layout from an untrusted serialized value. Unknown values become `initial()`. */
    toObject: (value: unknown) => PanelLayoutType
};

const initial = (): PanelLayoutType => {
    return "normal";
};

const toObject = (value: unknown): PanelLayoutType => {
    if ((value === "normal") || (value === "compact")) {
        return value;
    }

    return initial();
};

const PanelLayout: PanelLayout = { initial, toObject } as const;

export default PanelLayout;
