import React from "react";
import { Box, Switch } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import EditOffIcon from "@mui/icons-material/EditOff";
import { useLingui } from "@lingui/react/macro";

import EditLockContext from "~/context/EditLockContext";
import DescriptionTooltip from "~/features/canvas/DescriptionTooltip";

/** Shows whether the canvas is locked and switches it. Renders nothing unless the document uses the edit lock. */
const EditLockSwitch = () => {
    const { t } = useLingui();
    const { editLockStatus, updateEditLock } = React.useContext(EditLockContext);

    if (editLockStatus === "off") {
        return null;
    }

    const isLocked = (editLockStatus === "locked");
    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        updateEditLock(event.target.checked ? "unlocked" : "locked");
    };

    const lockedDescription = isLocked ? t`Not editable (current)` : t`Not editable\nClick to lock editing.`;
    const unlockedDescription = isLocked ? t`Editable\nClick to unlock editing.` : t`Editable (current)`;

    // アイコンはマウス操作の補助。キーボードと読み上げはスイッチだけで完結するため、フォーカスの対象にしない。
    return (
        <Box sx={PANEL_STYLE}>
            <DescriptionTooltip placement="bottom" title={lockedDescription}>
                <EditOffIcon fontSize="small" color={isLocked ? "warning" : "inherit"}
                    sx={isLocked ? CURRENT_ICON_STYLE : OTHER_ICON_STYLE} onClick={() => updateEditLock("locked")} />
            </DescriptionTooltip>
            <Switch size="small" color="default" checked={isLocked === false} onChange={handleChange}
                sx={SWITCH_STYLE} slotProps={{ input: { "aria-label": t`Allow editing` } }} />
            <DescriptionTooltip placement="bottom" title={unlockedDescription}>
                <EditIcon fontSize="small" color={isLocked ? "inherit" : "success"}
                    sx={isLocked ? OTHER_ICON_STYLE : CURRENT_ICON_STYLE} onClick={() => updateEditLock("unlocked")} />
            </DescriptionTooltip>
        </Box>
    );
};

const PANEL_STYLE = {
    display: "flex", alignItems: "center", gap: "4px", padding: "6px 12px", borderRadius: "999px",
    border: "2px solid var(--mui-palette-erd-panelBorderSubtle)",
    boxShadow: "5px 5px 15px 0px var(--mui-palette-erd-panelShadow)",
    backgroundColor: "var(--mui-palette-erd-panelBackground)", color: "var(--mui-palette-erd-titleText)"
} as const;

const CURRENT_ICON_STYLE = { cursor: "pointer" } as const;

const OTHER_ICON_STYLE = { cursor: "pointer", opacity: 0.35 } as const;

// 左右は on / off ではなく対等な 2 状態なので、つまみと軌道の色を左右で変えない。
const SWITCH_STYLE = {
    "& .MuiSwitch-switchBase, & .MuiSwitch-switchBase.Mui-checked": { color: "var(--mui-palette-erd-titleText)" },
    "& .MuiSwitch-track, & .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
        backgroundColor: "var(--mui-palette-erd-titleText)", opacity: 0.3
    }
} as const;

export default EditLockSwitch;
