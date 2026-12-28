import { jaJP } from "@mui/material/locale";

import DisplayLanguage from "~/components/i18n/DisplayLanguage";

type MuiLocalization = typeof jaJP | Record<string, never>;

/**
 * Texts that MUI components display by themselves, such as "No options" of `Autocomplete`.
 * Resolved at module load because themes are created there; the language does not change afterwards.
 */
const muiLocalization: MuiLocalization = (DisplayLanguage.current() === "ja") ? jaJP : {};

export default muiLocalization;
