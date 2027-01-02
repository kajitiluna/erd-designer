import React from "react";
import {
    Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
    IconButton, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Typography
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import TableChartIcon from '@mui/icons-material/TableChart';
import { Trans, useLingui } from "@lingui/react/macro";

import MySQLIcon from "~/components/icons/MySQLIcon";
import PostgreSQLIcon from "~/components/icons/PostgreSQLIcon";
import MsSQLServerIcon from "~/components/icons/MsSQLServerIcon";
import MariaDBIcon from "~/components/icons/MariaDBIcon";
import SqliteIcon from "~/components/icons/SqliteIcon";
import SnowflakeIcon from "~/components/icons/SnowflakeIcon";
import BigQueryIcon from "~/components/icons/BigQueryIcon";
import { DatabaseType } from "~/models/database";
import ErdDocumentStorage from "~/features/storage/ErdDocumentStorage";
import ErdDocumentSummary from "~/features/storage/ErdDocumentSummary";
import { OnOpenLocalDocument } from "~/features/start_up/support";

type ErdDocumentListPanelProp = {
    documentStorage: ErdDocumentStorage;
    erdSummaries: ErdDocumentSummary[];
    onOpenDocument: OnOpenLocalDocument;
    onSummariesUpdated: (summaries: ErdDocumentSummary[]) => void;
};

const ErdDocumentListPanel = ({
    documentStorage, erdSummaries, onOpenDocument, onSummariesUpdated
}: ErdDocumentListPanelProp) => {
    const { t } = useLingui();
    const [deletingDocument, setDeletingDocument] = React.useState<ErdDocumentSummary | null>(null);

    const handleOpenDocument = (key: string) => {
        documentStorage.find(key).then(found => {
            if (found === null) {
                console.warn(`Not found document. key : ${key}`);
                return;
            }

            onOpenDocument(key, found.erdDocument, found.revision);
        });
    };

    const handleCloseDeleteDialog = () => setDeletingDocument(null);

    const handleDeleteDocument = (summary: ErdDocumentSummary) => {
        handleCloseDeleteDialog();

        documentStorage.delete(summary.key)
            .then(() => documentStorage.findAll())
            .then(onSummariesUpdated)
            .catch(error => console.warn(`Failed to delete document. key: ${summary.key}, detail: ${error}`));
    };

    const handleConfirmDelete = () => {
        if (deletingDocument === null) {
            return;
        }

        handleDeleteDocument(deletingDocument);
    };

    const buildDocumentItem = (summary: ErdDocumentSummary) => {
        const lastUpdatedAt = summary.lastUpdatedAt.toLocaleString();
        const handleClickItem = () => handleOpenDocument(summary.key);
        const handleClickDelete = (event: React.MouseEvent) => {
            event.stopPropagation();
            setDeletingDocument(summary);
        };

        const deleteButton = (
            <IconButton size="small" edge="end" sx={deleteIconStyle} onClick={handleClickDelete} >
                <DeleteIcon sx={{ fontSize: 21 }} />
            </IconButton>
        );

        return (
            <ListItem key={summary.key} disablePadding secondaryAction={deleteButton}>
                <ListItemButton onClick={handleClickItem}>
                    <ListItemIcon sx={{ minWidth: "54px" }}>
                        <Box sx={iconBadgeStyle}>
                            {buildDatabaseIcon(summary.databaseType)}
                        </Box>
                    </ListItemIcon>
                    <ListItemText slotProps={listItemStyle}
                        primary={summary.documentName}
                        secondary={t`Updated at : ${lastUpdatedAt}`} />
                </ListItemButton>
            </ListItem>
        );
    };

    const documentCount = erdSummaries.length;
    const quotedDocumentName = `'${deletingDocument?.documentName ?? ""}'`;

    return (
        <Box sx={{ padding: "36px 36px 44px" }}>
            <Box sx={mainStyle}>
                <Typography sx={{ fontSize: 20, fontWeight: 600, color: "text.primary" }}>
                    <Trans>Your documents</Trans>
                </Typography>
                <Typography sx={{ fontSize: 13, color: "brand.textMuted" }}>
                    <Trans>{documentCount} total</Trans>
                </Typography>
            </Box>
            <List>
                {erdSummaries.map(buildDocumentItem)}
            </List>

            {(deletingDocument !== null) && (
                <Dialog open={deletingDocument !== null} onClose={handleCloseDeleteDialog}>
                    <DialogTitle><Trans>Delete ER diagram?</Trans></DialogTitle>
                    <DialogContent>
                        <DialogContentText>
                            <Trans>Are you sure to delete the diagram {quotedDocumentName}?</Trans>
                        </DialogContentText>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={handleCloseDeleteDialog}><Trans>Cancel</Trans></Button>
                        <Button variant="contained" color="error" onClick={handleConfirmDelete}>
                            <Trans>Delete</Trans>
                        </Button>
                    </DialogActions>
                </Dialog>
            )}
        </Box>
    );
};

const databaseTypeIcons: { [key in DatabaseType]: React.JSX.Element } = {
    "postgres": <PostgreSQLIcon />,
    "mysql": <MySQLIcon />,
    "mariadb": <MariaDBIcon />,
    "ms_sqlserver": <MsSQLServerIcon />,
    "sqlite": <SqliteIcon />,
    "bigquery": <BigQueryIcon />,
    "snowflake": <SnowflakeIcon />,
};

const buildDatabaseIcon = (databaseType: DatabaseType | undefined): React.JSX.Element => {
    if (databaseType == null) {
        return <TableChartIcon sx={{ fontSize: 19, color: "primary.main" }} />;
    }

    return databaseTypeIcons[databaseType];
};

const mainStyle = {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: "20px",
};

const iconBadgeStyle = {
    width: 38,
    height: 38,
    borderRadius: "9px",
    backgroundColor: "brand.surfaceIconBg",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
};

const listItemStyle = {
    primary: { sx: { fontSize: 15, fontWeight: 500, color: "text.primary" } },
    secondary: { sx: { fontSize: "12.5px", color: "brand.textMuted", marginTop: "2px" } },
};

const deleteIconStyle = {
    color: "brand.textFaint",
    padding: "7px",
    borderRadius: "6px",
    "&:hover": { backgroundColor: "brand.heroGradientStart", color: "primary.main" },
};

export default ErdDocumentListPanel;
