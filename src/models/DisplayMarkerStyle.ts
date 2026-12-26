type DisplayMarker = "mark" | "numbered" | "none";

/** How the canvas marks the columns that belong to a unique key or an index. */
export default class DisplayMarkerStyle {

    public static readonly MARK = new DisplayMarkerStyle("mark", "Mark");

    public static readonly NUMBERED = new DisplayMarkerStyle("numbered", "Numbered");

    public static readonly NONE = new DisplayMarkerStyle("none", "Hidden");

    /** Font size of the number relative to the symbol, so that the number stays secondary to it. */
    public static readonly NUMBER_SCALE = 0.6;

    public readonly key: DisplayMarker;

    public readonly name: string;

    private constructor(key: DisplayMarker, name: string) {
        this.key = key;
        this.name = name;
    }

    public static values(): readonly DisplayMarkerStyle[] {
        return [DisplayMarkerStyle.MARK, DisplayMarkerStyle.NUMBERED, DisplayMarkerStyle.NONE] as const;
    }

    /**
     * Number shown next to the marker symbol; empty when the style has no number.
     *
     * @param order 1-based position of the column in the definition of the unique key or the index
     */
    public numberText(order: number): string {
        return (this.key === "numbered") ? String(order) : "";
    }

    /** Digit count of the longest number in a unique key or an index that has `columnCount` columns. */
    public maxNumberLength(columnCount: number): number {
        // 桁数が最大になるのは末尾カラムの番号。カラムのないキーでも 1 桁分は確保する。
        return this.numberText(Math.max(columnCount, 1)).length;
    }

    public toJSON(): Record<string, string> {
        return { style: this.key };
    }

    public static toObject(obj: object): DisplayMarkerStyle {
        if (("style" in obj) === false) {
            return DisplayMarkerStyle.MARK;
        }

        const found = DisplayMarkerStyle.values().find(style => style.key === obj.style);
        return found ?? DisplayMarkerStyle.MARK;
    }

    public equals(other: DisplayMarkerStyle): boolean {
        return this.key === other.key;
    }
}
