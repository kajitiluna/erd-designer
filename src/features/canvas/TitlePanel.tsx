import React from "react";
import {
    Box, Divider, FormControl, FormControlLabel, IconButton, InputBase, Menu, MenuItem, Select, Stack, Switch, Tooltip
} from "@mui/material";
import SettingsIcon from '@mui/icons-material/Settings';
import ArrowRightIcon from '@mui/icons-material/ArrowRight';
import SyncIcon from '@mui/icons-material/Sync';
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

import { ErdDocumentsHolderContext } from "~/context/ErdDocumentsHolderContext";
import useEditLocked from "~/context/useEditLocked";
import useTrackEditing from "~/context/useTrackEditing";
import { DatabaseType } from "~/models/database";
import { REMOTE_SYNC_INTERVAL_MILLISECOND, REMOTE_SYNC_REQUESTED_EVENT } from "~/components/constant";
import PostgreSQLIcon from "~/components/icons/PostgreSQLIcon";
import MySQLIcon from "~/components/icons/MySQLIcon";
import ColumnGroupView from "~/features/editor/ColumnGroupView";
import ImportFromDdlView from "~/features/editor/ImportFromDdlView";
import MsSQLServerIcon from "~/components/icons/MsSQLServerIcon";
import MariaDBIcon from "~/components/icons/MariaDBIcon";
import SqliteIcon from "~/components/icons/SqliteIcon";
import SnowflakeIcon from "~/components/icons/SnowflakeIcon";
import BigQueryIcon from "~/components/icons/BigQueryIcon";
import DisplayNameStyle from "~/models/DisplayNameStyle";
import PerspectiveView from "~/features/editor/PerspectiveView";
import DbSchemaView from "~/features/editor/DbSchemaView";
import EditLockSettingView from "~/features/editor/EditLockSettingView";
import TableDdlTemplateView from "~/features/editor/TableDdlTemplateView";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";

type TitlePanelProps = {
    remoteSync?: boolean
};

const TitlePanel = ({ remoteSync = false }: TitlePanelProps) => {
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const isLocked = useEditLocked();
    const erdDocument = documentsHolder.current();

    // 入力中だけ編集値を持ち、それ以外はドキュメントの値をそのまま映す。
    // 初期値として控えた文字列を持ち続けると、他ウィンドウや外部プロセスでの改名を取り込んでも表示が古いままになるうえ、
    // その状態で入力欄を離れるだけで古い名前を書き戻してしまう。
    const [editingTitle, setEditingTitle] = React.useState<string | null>(null);
    const displayTitle = (editingTitle != null) ? editingTitle : erdDocument.documentName;
    useTrackEditing(editingTitle != null);

    const erdSetting = erdDocument.erdSettingModel;
    const database = erdDocument.getDatabase();
    const databaseIcon = databaseTypeIcons[database.databaseType];

    const handleOnSave = () => {
        if (editingTitle == null) {
            return;
        }

        setEditingTitle(null);

        const loggingMessage = "Update document name. " +
            JSON.stringify({ before: erdDocument.documentName, after: editingTitle });
        documentsHolder.updateDocumentName(editingTitle, loggingMessage);
    }

    return (
        <Stack direction="row" spacing={1} sx={TITLE_PANEL_STYLE}>
            {databaseIcon}
            <Box sx={TITLE_INPUT_AREA_STYLE}>
                <InputBase value={displayTitle} disabled={isLocked} sx={TITLE_INPUT_STYLE}
                    onChange={event => setEditingTitle(event.target.value)} onBlur={handleOnSave} />
                {(remoteSync && erdSetting.syncRemoteChanges) && (<RemoteSyncIndicator />)}
            </Box>
            <PreferenceMenu remoteSync={remoteSync} />
        </Stack>
    );
};

const TITLE_PANEL_STYLE = {
    display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center",
    padding: "5px", paddingLeft: "15px", paddingRight: "15px", borderRadius: "5px",
    border: "2px solid var(--mui-palette-erd-panelBorderSubtle)",
    boxShadow: "5px 5px 15px 0px var(--mui-palette-erd-panelShadow)",
    backgroundColor: "var(--mui-palette-erd-panelBackground)"
} as const;

const TITLE_INPUT_AREA_STYLE = {
    display: "flex", alignItems: "center", width: "300px"
} as const;

const TITLE_INPUT_STYLE = {
    fontSize: "1.2rem", fontWeight: "bold", flex: 1, minWidth: 0, color: "var(--mui-palette-erd-titleText)"
} as const;

type DisplayMenuState = { status: "closed" } | { status: "open" | "interacted", anchor: HTMLElement };

type SettingMenuType = "perspective" | "column_group" | "db_schema" | "ddl_template" | "import_ddl"
    | "edit_lock" | "";

const PreferenceMenu = ({ remoteSync = false }: TitlePanelProps) => {
    const { t } = useLingui();
    const documentsHolder = React.useContext(ErdDocumentsHolderContext);
    const isLocked = useEditLocked();

    const [preferenceElement, setPreferenceElement] = React.useState<HTMLElement | null>(null);
    const [displayMenuState, setDisplayMenuState] = React.useState<DisplayMenuState>({ status: "closed" });
    const [selectedMenu, setSelectedMenu] = React.useState<SettingMenuType>("");
    // Edit Lock の設定ダイアログは開いた時点の選択値を保持するため、編集中に含めない。
    // 含めると、外部で on にされた設定を OK で off に戻せてしまう。
    useTrackEditing((selectedMenu !== "") && (selectedMenu !== "edit_lock"));

    const erdDocument = documentsHolder.current();
    const erdSetting = erdDocument.erdSettingModel;

    const handleOpenPreference = (event: React.MouseEvent<HTMLButtonElement>) => {
        setPreferenceElement(event.currentTarget);
    };
    const handleClosePreference = () => {
        setPreferenceElement(null);
    };

    const handleChangeSyncRemote = (event: React.ChangeEvent<HTMLInputElement>) => {
        const checked = event.target.checked;
        const nextSetting = erdSetting.update({ syncRemoteChanges: checked });

        documentsHolder.updateErdSetting(nextSetting, `Update sync remote changes: ${checked}`);
    };

    const initHandleMenu = (menuType: SettingMenuType) => {
        return (event: React.MouseEvent) => {
            event.stopPropagation();

            setSelectedMenu(menuType);
            handleClosePreference();
        };
    };

    const isSettingOpen = Boolean(preferenceElement);
    const database = erdDocument.getDatabase();
    const preferenceMenu = (
        <Menu anchorEl={preferenceElement} open={isSettingOpen} onClose={handleClosePreference}>
            <MenuItem sx={{ display: "flex", justifyContent: "space-between", paddingRight: "4px" }}
                onClick={event => setDisplayMenuState({ status: "open", anchor: event.currentTarget })}>
                <span><Trans>Display Style</Trans></span>
                <ArrowRightIcon />
            </MenuItem>
            {remoteSync && (
                <MenuItem>
                    <FormControl>
                        <FormControlLabel label={t`Sync Google Drive`} control={
                            <Switch size="small" checked={erdSetting.syncRemoteChanges} disabled={isLocked}
                                onChange={handleChangeSyncRemote} />
                        } />
                    </FormControl>
                </MenuItem>
            )}
            <Divider />

            <MenuItem onClick={initHandleMenu("perspective")}><Trans>Perspective</Trans></MenuItem>
            <MenuItem onClick={initHandleMenu("column_group")}><Trans>Column Group</Trans></MenuItem>
            {(database.supportsSchema) && (
                <MenuItem onClick={initHandleMenu("db_schema")}><Trans>DB Schema</Trans></MenuItem>
            )}
            <MenuItem onClick={initHandleMenu("ddl_template")}><Trans>DDL Templates</Trans></MenuItem>
            <MenuItem onClick={initHandleMenu("import_ddl")}><Trans>Import from DDL</Trans></MenuItem>
            <Divider />

            <MenuItem onClick={initHandleMenu("edit_lock")}><Trans>Edit Lock</Trans></MenuItem>
        </Menu>
    );

    const handleCloseDisplayStyle = () => {
        if (displayMenuState.status === "interacted") {
            handleClosePreference();
        }

        setDisplayMenuState({ status: "closed" });
    };

    const initHandleChangeDisplayNameStyle = (displayNameStyle: DisplayNameStyle) => {
        return () => {
            markDisplayMenuInteracted();

            if (displayNameStyle.name === erdSetting.displayNameStyle.name) {
                return;
            }

            const nextErdSetting = erdSetting.update({ displayNameStyle });

            const loggingMessage = "Update display name style. " +
                JSON.stringify({ before: erdSetting.displayNameStyle.name, after: displayNameStyle.name });
            documentsHolder.updateErdSetting(nextErdSetting, loggingMessage);
        };
    };

    const markDisplayMenuInteracted = () => {
        setDisplayMenuState(previous => {
            if (previous.status !== "open") {
                return previous;
            }

            return { status: "interacted", anchor: previous.anchor };
        });
    };

    const displayNameStyleMenu = (
        <Box sx={MENU_ITEM_ROW_STYLE}>
            <div><Trans>Name Style :</Trans></div>
            <FormControl size="small" sx={MENU_ITEM_SELECT_STYLE}>
                <Select size="small" fullWidth disabled={isLocked} value={erdSetting.displayNameStyle.name}>
                    {DisplayNameStyle.values().map(displayNameStyle => (
                        <MenuItem key={displayNameStyle.name} value={displayNameStyle.name}
                            selected={displayNameStyle.name === erdSetting.displayNameStyle.name}
                            onClick={initHandleChangeDisplayNameStyle(displayNameStyle)}>
                            {t(NAME_STYLE_LABELS[displayNameStyle.name])}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        </Box>
    );

    const initHandleChangeDisplayColumnStyle = (displayColumnStyle: DisplayColumnStyle) => {
        return () => {
            markDisplayMenuInteracted();

            if (displayColumnStyle.key === erdSetting.displayColumnStyle.key) {
                return;
            }

            const nextErdSetting = erdSetting.update({ displayColumnStyle });

            const loggingMessage = "Update display column style. " +
                JSON.stringify({ before: erdSetting.displayColumnStyle.key, after: displayColumnStyle.key });
            documentsHolder.updateErdSetting(nextErdSetting, loggingMessage);
        };
    };

    const showColumnStyleMenu = (
        <Box sx={MENU_ITEM_ROW_STYLE}>
            <div><Trans>Show Columns :</Trans></div>
            <FormControl size="small" sx={MENU_ITEM_SELECT_STYLE}>
                <Select size="small" fullWidth disabled={isLocked} value={erdSetting.displayColumnStyle.name}>
                    {DisplayColumnStyle.values().map(displayColumnStyle => (
                        <MenuItem key={displayColumnStyle.key} value={displayColumnStyle.name}
                            selected={displayColumnStyle.key === erdSetting.displayColumnStyle.key}
                            onClick={initHandleChangeDisplayColumnStyle(displayColumnStyle)}>
                            {t(COLUMN_STYLE_LABELS[displayColumnStyle.key])}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        </Box>
    );

    const initHandleChangeDisplayMarkerStyle = (displayMarkerStyle: DisplayMarkerStyle) => {
        return () => {
            markDisplayMenuInteracted();

            if (displayMarkerStyle.key === erdSetting.displayMarkerStyle.key) {
                return;
            }

            const nextErdSetting = erdSetting.update({ displayMarkerStyle });

            const loggingMessage = "Update display marker style. " +
                JSON.stringify({ before: erdSetting.displayMarkerStyle.key, after: displayMarkerStyle.key });
            documentsHolder.updateErdSetting(nextErdSetting, loggingMessage);
        };
    };

    // Select 側に disabled を渡すと false でも FormControl の指定を上書きするため、条件はここにまとめる。
    const isMarkerStyleDisabled = isLocked || erdSetting.displayColumnStyle.equals(DisplayColumnStyle.NONE);
    const markerStyleMenu = (
        <Box sx={MENU_ITEM_ROW_STYLE}>
            <div><Trans>UniqueKey / Index :</Trans></div>
            <FormControl size="small" sx={MENU_ITEM_SELECT_STYLE} disabled={isMarkerStyleDisabled}>
                <Select size="small" fullWidth value={erdSetting.displayMarkerStyle.name}>
                    {DisplayMarkerStyle.values().map(displayMarkerStyle => (
                        <MenuItem key={displayMarkerStyle.key} value={displayMarkerStyle.name}
                            selected={displayMarkerStyle.key === erdSetting.displayMarkerStyle.key}
                            onClick={initHandleChangeDisplayMarkerStyle(displayMarkerStyle)}>
                            <MarkerStyleLabel markerStyle={displayMarkerStyle} />
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        </Box>
    );

    const handleChangeShowRelationNames = (event: React.ChangeEvent<HTMLInputElement>) => {
        markDisplayMenuInteracted();

        const checked = event.target.checked;
        const nextSetting = erdSetting.update({ showRelationNames: checked });

        documentsHolder.updateErdSetting(nextSetting, `Update show relation names: ${checked}`);
    };

    const displayAnchorElement = (displayMenuState.status === "closed") ? null : displayMenuState.anchor;
    const displayStyleMenu = (
        <Menu anchorEl={displayAnchorElement} open={displayMenuState.status !== "closed"}
            anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'left' }}
            onClose={handleCloseDisplayStyle}>
            {displayNameStyleMenu}
            {showColumnStyleMenu}
            {markerStyleMenu}
            <Box sx={MENU_ITEM_ROW_STYLE}>
                <FormControl>
                    <FormControlLabel label={t`Show Relation Names`} control={
                        <Switch size="small" checked={erdSetting.showRelationNames} disabled={isLocked}
                            onChange={handleChangeShowRelationNames} />
                    } />
                </FormControl>
            </Box>
        </Menu>
    );

    const handleCloseMenu = () => {
        setSelectedMenu("");
        handleClosePreference();
    };

    return (<>
        <IconButton aria-label={t`Preferences`} aria-expanded={isSettingOpen} aria-haspopup="true"
            onClick={handleOpenPreference}>
            <SettingsIcon />
        </IconButton>

        {preferenceMenu}
        {displayStyleMenu}

        {(selectedMenu === "perspective") && (
            <PerspectiveView isOpen={selectedMenu === "perspective"} onClose={handleCloseMenu} />
        )}
        {(selectedMenu === "column_group") && (
            <ColumnGroupView isOpen={selectedMenu === "column_group"} viewMode="edit" onClose={handleCloseMenu} />
        )}
        {(selectedMenu === "db_schema") && (
            <DbSchemaView isOpen={selectedMenu === "db_schema"} onClose={handleCloseMenu} />
        )}
        {(selectedMenu === "ddl_template") && (
            <TableDdlTemplateView isOpen={selectedMenu === "ddl_template"} onClose={handleCloseMenu} />
        )}
        {(selectedMenu === "import_ddl") && (
            <ImportFromDdlView isOpen={selectedMenu === "import_ddl"} onClose={handleCloseMenu} />
        )}
        {(selectedMenu === "edit_lock") && (
            <EditLockSettingView isOpen={selectedMenu === "edit_lock"} onClose={handleCloseMenu} />
        )}
    </>);
};

// 表示名はモデルの name とは別に持つ。name は選択肢の値やログにも使われ、言語によって変えられない。
const NAME_STYLE_LABELS: Record<string, MessageDescriptor> = {
    [DisplayNameStyle.PHYSICAL.name]: msg`Physical`,
    [DisplayNameStyle.LOGICAL.name]: msg`Logical`,
    [DisplayNameStyle.BOTH.name]: msg`Logical / Physical`
};

const COLUMN_STYLE_LABELS: Record<DisplayColumnStyle["key"], MessageDescriptor> = {
    all: msg`All Columns`, pk: msg`Only PK Columns`, pk_fk: msg`PK or FK Columns`, none: msg`No Columns`
};

const MARKER_STYLE_LABELS: Record<DisplayMarkerStyle["key"], MessageDescriptor> = {
    mark: msg`Mark`, numbered: msg`Numbered`, none: msg`Hidden`
};

type MarkerStyleLabelProps = {
    markerStyle: DisplayMarkerStyle
};

const MarkerStyleLabel = ({ markerStyle }: MarkerStyleLabelProps) => {
    const { t } = useLingui();
    const symbols = markerStyle.equals(DisplayMarkerStyle.NONE) ? [] : ["+", "*"];
    const samples = symbols.map(symbol => `${symbol}${markerStyle.numberText(1)}`);

    return (
        <span>
            {t(MARKER_STYLE_LABELS[markerStyle.key])}
            {samples.map(sample => (
                <React.Fragment key={sample}>
                    {" "}<Box component="code" sx={MARKER_SAMPLE_STYLE}>{sample}</Box>
                </React.Fragment>
            ))}
        </span>
    );
};

// 文字色は指定せず継承し、非活性の Select では名前と一緒に薄くなるようにする。
const MARKER_SAMPLE_STYLE = {
    display: "inline-block",
    padding: "1px 5px",
    borderRadius: "4px",
    backgroundColor: "var(--mui-palette-action-selected)",
    fontFamily: "monospace",
    fontSize: "0.85em",
    lineHeight: 1.3
} as const;

// ラベルの文字数が行ごとに違っても Select の右端が揃うよう、行をメニュー幅いっぱいに広げてラベルと入力を両端に寄せる。
const MENU_ITEM_ROW_STYLE = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "6px 16px"
} as const;

const MENU_ITEM_SELECT_STYLE = {
    width: "190px",
    flexShrink: 0,
    "& .MuiSelect-select": {
        paddingTop: "4px",
        paddingBottom: "4px"
    }
} as const;

const RemoteSyncIndicator = () => {
    const { t } = useLingui();
    const countdownRef = React.useRef<SVGCircleElement>(null);
    const schedulerRef = React.useRef<RemoteSyncScheduler | null>(null);

    React.useEffect(() => {
        const countdownElement = countdownRef.current;
        if (countdownElement == null) {
            return;
        }

        const scheduler = initRemoteSyncSchedule(countdownElement);
        schedulerRef.current = scheduler;

        // バックグラウンドタブとして開かれた場合は取り込みを開始しない。可視化時は handleVisibilityChange が拾う。
        if (window.document.visibilityState === "hidden") {
            scheduler.suspend();
        } else {
            scheduler.resume();
        }

        window.document.addEventListener("visibilitychange", scheduler.handleVisibilityChange);

        return () => {
            window.document.removeEventListener("visibilitychange", scheduler.handleVisibilityChange);

            scheduler.suspend();
            schedulerRef.current = null;
        };
    }, []);

    const handleRequestSync = () => {
        schedulerRef.current?.requestSyncManually();
    };

    return (
        <Tooltip title={t`Sync Google Drive`} placement="top">
            <Box sx={SYNC_INDICATOR_CONTAINER_STYLE}>
                <IconButton size="small" aria-label={t`Sync Google Drive`} onClick={handleRequestSync}>
                    <SyncIcon fontSize="small" />
                </IconButton>
                <Box component="svg" sx={SYNC_INDICATOR_STYLE} width={SYNC_INDICATOR_SIZE} height={SYNC_INDICATOR_SIZE}
                    viewBox={`0 0 ${SYNC_INDICATOR_SIZE} ${SYNC_INDICATOR_SIZE}`}>
                    <circle ref={countdownRef}
                        cx={SYNC_INDICATOR_SIZE / 2} cy={SYNC_INDICATOR_SIZE / 2} r={SYNC_INDICATOR_RADIUS} />
                </Box>
            </Box>
        </Tooltip>
    );
};

type RemoteSyncScheduler = {
    resume: () => void,
    suspend: () => void,
    requestSyncManually: () => void,
    handleVisibilityChange: () => void
};

/**
 * 同期要求の発火間隔と円弧の位相を 1 か所で管理する。手動更新・タブ復帰のいずれでも
 * 「発火 + 巻き戻し + 次回予約」が同時に起きる必要があるため、同じクロージャに閉じ込める。
 */
const initRemoteSyncSchedule = (element: SVGCircleElement): RemoteSyncScheduler => {

    const doRequestSync = () => {
        const customEvent = new CustomEvent(REMOTE_SYNC_REQUESTED_EVENT);
        window.dispatchEvent(customEvent);

        rewindCountDown(element);
        doScheduleNextRequest();
    };

    let timerId: ReturnType<typeof setTimeout> | null = null;
    const doScheduleNextRequest = () => {
        if (timerId != null) {
            clearTimeout(timerId);
        }

        timerId = setTimeout(doRequestSync, REMOTE_SYNC_INTERVAL_MILLISECOND);
    };

    const resume = () => {
        doScheduleNextRequest();
        rewindCountDown(element);
    };

    const suspend = () => {
        if (timerId != null) {
            clearTimeout(timerId);
            timerId = null;
        }

        element.getAnimations().forEach(animation => animation.pause());
    };

    let lastManualRequestedAt = 0;
    const requestSyncManually = () => {
        const currentTime = Date.now();
        if ((currentTime - lastManualRequestedAt) < MANUAL_SYNC_MIN_INTERVAL_MILLISECOND) {
            return;
        }

        lastManualRequestedAt = currentTime;
        doRequestSync();
    };

    // 非表示中は取り込みが止まるため、復帰時は次の発火を待たずに 1 回チェックする。
    // 手動更新と同じスロットルを共有し、タブの頻繁な切り替えで要求が連発しないようにする。
    const handleVisibilityChange = () => {
        if (window.document.visibilityState === "hidden") {
            suspend();
            return;
        }

        requestSyncManually();
    };

    return { resume, suspend, requestSyncManually, handleVisibilityChange };
};

/**
 * 巻き戻しはアニメーション先頭ではなく復帰フェーズの先頭へ送る。周期発火時はアニメーションが
 * 同位相で既にそこに居るため何も動かず、手動同期・タブ復帰のときだけ復帰が再生される。
 */
const rewindCountDown = (countdownElement: SVGCircleElement) => {
    countdownElement.getAnimations().forEach(animation => {
        animation.currentTime = SYNC_INDICATOR_COUNTDOWN_MILLISECOND;
        animation.play();
    });
};

const MANUAL_SYNC_MIN_INTERVAL_MILLISECOND = 1000;
const SYNC_INDICATOR_SIZE = 32;
const SYNC_INDICATOR_THICKNESS = 2.5;
const SYNC_INDICATOR_RADIUS = (SYNC_INDICATOR_SIZE - SYNC_INDICATOR_THICKNESS) / 2;
const SYNC_INDICATOR_CIRCUMFERENCE = 2 * Math.PI * SYNC_INDICATOR_RADIUS;
const SYNC_INDICATOR_REWIND_MILLISECOND = 200;
const SYNC_INDICATOR_COUNTDOWN_MILLISECOND = REMOTE_SYNC_INTERVAL_MILLISECOND - SYNC_INDICATOR_REWIND_MILLISECOND;
const SYNC_INDICATOR_REWIND_START_PERCENT = (SYNC_INDICATOR_COUNTDOWN_MILLISECOND / REMOTE_SYNC_INTERVAL_MILLISECOND) * 100;

const SYNC_INDICATOR_CONTAINER_STYLE = {
    position: "relative",
    display: "flex",
    alignItems: "center",
    flexShrink: 0
};

/**
 * 弧の開始位置を 12 時にするため -90deg 回転させる。中央寄せは transform-origin ではなく
 * 負のマージンで行う (transform は sx の他のスタイルと詳細度が競合しないよう root に閉じる)。
 * stroke-dashoffset は 1 周期で 0 → 円周 → 円周x2 と単調増加させる。円周x2 は 0 と同じ満タン表示のため、
 * 残り時間の減少も満タンへの復帰も弧の端が同じ向きに動き続ける。1 周期を同期要求の間隔ちょうどに
 * 合わせてあるので、発火とアニメーションの位相が一致し、React の state 更新なしに CSS だけで完結する。
 */
const SYNC_INDICATOR_STYLE = {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: `${-SYNC_INDICATOR_SIZE / 2}px`,
    marginLeft: `${-SYNC_INDICATOR_SIZE / 2}px`,
    pointerEvents: "none",
    transform: "rotate(-90deg)",
    "@keyframes erdRemoteSyncCountdown": {
        "0%": { strokeDashoffset: 0 },
        [`${SYNC_INDICATOR_REWIND_START_PERCENT}%`]: { strokeDashoffset: `${SYNC_INDICATOR_CIRCUMFERENCE}px` },
        "100%": { strokeDashoffset: `${2 * SYNC_INDICATOR_CIRCUMFERENCE}px` }
    },
    "& circle": {
        fill: "none",
        stroke: "var(--mui-palette-erd-iconDisabled)",
        strokeWidth: SYNC_INDICATOR_THICKNESS,
        strokeDasharray: `${SYNC_INDICATOR_CIRCUMFERENCE}px`,
        animation: `erdRemoteSyncCountdown ${REMOTE_SYNC_INTERVAL_MILLISECOND}ms linear infinite`
    }
};

const databaseTypeIcons: { [key in DatabaseType]: React.JSX.Element } = {
    "postgres": (
        <Tooltip title="PostgreSQL" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <PostgreSQLIcon />
            </span>
        </Tooltip>
    ),
    "mysql": (
        <Tooltip title="MySQL" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <MySQLIcon />
            </span>
        </Tooltip>
    ),
    "mariadb": (
        <Tooltip title="MariaDB" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <MariaDBIcon />
            </span>
        </Tooltip>
    ),
    "ms_sqlserver": (
        <Tooltip title="MS SQL Server" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <MsSQLServerIcon />
            </span>
        </Tooltip>
    ),
    "sqlite": (
        <Tooltip title="SQLite" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <SqliteIcon />
            </span>
        </Tooltip>
    ),
    "bigquery": (
        <Tooltip title="BigQuery" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <BigQueryIcon />
            </span>
        </Tooltip>
    ),
    "snowflake": (
        <Tooltip title="Snowflake" placement="top">
            <span style={{ display: "flex", alignItems: "center" }}>
                <SnowflakeIcon />
            </span>
        </Tooltip>
    )
};

export default TitlePanel;
