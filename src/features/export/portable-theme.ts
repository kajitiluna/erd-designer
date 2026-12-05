import { ErdPaletteResolver, ErdPalette } from "~/components/ErdTheme";
import type { ColorTheme } from "~/models/ColorValue";
import type { PortableRelation, ThemedColor } from "~/features/export/portable-data";

/**
 * Light / dark theming of an exported HTML / SVG file.
 *
 * The file switches theme by toggling the `dark` class on its root element; everything else is CSS.
 * Palette tokens become `--mui-palette-erd-*` variables on the root. A model color (table header, memo,
 * relation line) is written as a `--erd-<slot>-light` / `--erd-<slot>-dark` pair on its element, and the
 * `erd-themed` class picks one of them into `--erd-<slot>`.
 */
type PortableTheme = {
    /** Root variables of both themes and the rules that resolve model colors. */
    css: () => string,
    /** Inline style declaring a model color for both themes, e.g. `--erd-bg-light:#FFF;--erd-bg-dark:#111`. */
    colorVariables: (slot: ThemedColorSlot, color: ThemedColor) => string,
    /** Declares a model color for both themes on the element's inline style. */
    applyColorVariables: (element: ElementCSSInlineStyle, slot: ThemedColorSlot, color: ThemedColor) => void,
    /** Makes the stroke of a rendered relation line follow the theme. */
    themeRelationGroup: (group: SVGElement, relation: PortableRelation) => void,
    /** Makes the cardinality markers of a rendered `<defs>` follow the theme. */
    themeMarkerDefinitions: (definitions: Element) => void
};

/** Model color slots resolved by the `erd-themed` class. */
type ThemedColorSlot = "bg" | "fg" | "line";

const initCss = (): string => {
    const lightVariables = initRootVariables("light");
    const darkVariables = initRootVariables("dark");
    const lightSlots = THEMED_COLOR_SLOTS.map(slot => `--erd-${slot}: var(--erd-${slot}-light);`).join(" ");
    const darkSlots = THEMED_COLOR_SLOTS.map(slot => `--erd-${slot}: var(--erd-${slot}-dark);`).join(" ");

    return [
        `:root { color-scheme: light; ${lightVariables} }`,
        `:root.dark { color-scheme: dark; ${darkVariables} }`,
        `.erd-themed { ${lightSlots} }`,
        `:root.dark .erd-themed { ${darkSlots} }`
    ].join("\n");
};

const THEMED_COLOR_SLOTS: readonly ThemedColorSlot[] = ["bg", "fg", "line"] as const;

const initRootVariables = (colorTheme: ColorTheme): string => {
    const palette = ErdPaletteResolver.of(colorTheme);
    const paletteEntries = Object.entries(palette) as [keyof ErdPalette, string][];
    const paletteVariables = paletteEntries.map(([token, value]) => `--mui-palette-erd-${token}: ${value};`);
    const viewerEntries = Object.entries(VIEWER_COLORS[colorTheme]);
    const viewerVariables = viewerEntries.map(([token, value]) => `--erd-viewer-${token}: ${value};`);

    return [...paletteVariables, ...viewerVariables].join(" ");
};

// 書き出しファイル固有の UI (ツールバー・入力欄・背景) の色。キャンバスの palette には対応するトークンがない。
const VIEWER_COLORS: Record<ColorTheme, Record<string, string>> = {
    light: {
        toolbarBackground: "#fff",
        toolbarBorder: "#ddd",
        toolbarText: "#333",
        controlBorder: "#ccc",
        controlBackground: "#fff",
        controlHover: "#f0f0f0",
        controlActive: "#e0e0e0",
        pageBackground: "#f5f5f5",
        canvasBackground: "#fff",
        gridLine: "#e8e8e8",
        searchHighlight: "#ff6b00"
    },
    dark: {
        toolbarBackground: "#252526",
        toolbarBorder: "#3c3c3c",
        toolbarText: "#cccccc",
        controlBorder: "#5a5a5e",
        controlBackground: "#2d2d30",
        controlHover: "#37373d",
        controlActive: "#45454a",
        pageBackground: "#1e1e1e",
        canvasBackground: "#1e1e1e",
        gridLine: "#2d2d30",
        searchHighlight: "#ff9800"
    }
};

const initColorVariables = (slot: ThemedColorSlot, color: ThemedColor): string => {
    return `--erd-${slot}-light:${color.light};--erd-${slot}-dark:${color.dark}`;
};

const themeRelationGroup = (group: SVGElement, relation: PortableRelation) => {
    group.classList.add("erd-themed");
    PortableTheme.applyColorVariables(group, "line", relation.line);

    const drawnPaths = Array.from(group.querySelectorAll("path")).filter(path => isPainted(path.getAttribute("stroke")));
    drawnPaths.forEach(path => {
        (path as SVGElement).style.stroke = "var(--erd-line)";
    });
};

const applyColorVariables = (element: ElementCSSInlineStyle, slot: ThemedColorSlot, color: ThemedColor) => {
    element.style.setProperty(`--erd-${slot}-light`, color.light);
    element.style.setProperty(`--erd-${slot}-dark`, color.dark);
};

// 透明な線は当たり判定用の太線で、色を持たない
const isPainted = (paint: string | null): boolean => {
    return (paint != null) && (paint !== "none") && (paint !== "transparent");
};

const themeMarkerDefinitions = (definitions: Element) => {
    const markerShapes = Array.from(definitions.querySelectorAll("marker *")) as SVGElement[];
    markerShapes.forEach(shape => {
        if (isPainted(shape.getAttribute("fill"))) {
            shape.style.fill = "var(--mui-palette-erd-lineMarker)";
        }
        if (isPainted(shape.getAttribute("stroke"))) {
            shape.style.stroke = "var(--mui-palette-erd-lineMarker)";
        }
    });
};

const PortableTheme: PortableTheme = {
    css: initCss,
    colorVariables: initColorVariables,
    applyColorVariables,
    themeRelationGroup,
    themeMarkerDefinitions
} as const;
export default PortableTheme;
