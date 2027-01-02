import React from "react";
import {
    Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
    FormControl, InputLabel, MenuItem, Select, SelectChangeEvent, Stack, TextField, Typography
} from "@mui/material";
import { Trans, useLingui } from "@lingui/react/macro";

import { Database, DatabaseType } from "~/models/database";
import DatabaseSettingModel from "~/models/DatabaseSettingModel";
import ErdDocument from "~/models/ErdDocument";
import useAutoFocus from "~/components/keyboard/useAutoFocus";

type InitializeDatabaseDialogProps = {
    isOpen: boolean,
    onCreate: (erdDocument: ErdDocument) => void,
    onClose: () => void
};

const InitializeDatabaseDialog = ({ isOpen, onCreate, onClose }: InitializeDatabaseDialogProps) => {
    const { t } = useLingui();
    const [documentName, setDocumentName] = React.useState<string>("");
    const [databaseType, setDatabaseType] = React.useState<DatabaseType | "">("");
    const autoFocusRef = useAutoFocus<HTMLInputElement>(isOpen);

    const handleChangeDocumentName = (event: React.ChangeEvent<HTMLInputElement>) => {
        const updating = event.target.value;
        setDocumentName(updating);
    }

    const handleChangeDatabaseType = (event: SelectChangeEvent<DatabaseType>) => {
        const updating = event.target.value as DatabaseType;
        setDatabaseType(updating);
    }

    const handleSubmit = () => {
        if ((documentName === "") || (databaseType === "")) {
            return;
        }

        const databaseSettingModel = DatabaseSettingModel.create(databaseType);
        const erdDocument = ErdDocument.create({
            documentName: documentName,
            databaseSettingModel: databaseSettingModel
        });

        onCreate(erdDocument);
    };

    return (
        <Dialog fullWidth maxWidth="lg" open={isOpen} onClose={onClose}>
            <DialogTitle><Trans>Input ER Diagram settings.</Trans></DialogTitle>
            <DialogContent>
                <Stack spacing={4}>
                    <Divider />
                    <Stack spacing={1}>
                        <Typography variant="body1"><Trans>Input ER Diagram name.</Trans></Typography>
                        <TextField inputRef={autoFocusRef} variant="standard" required sx={{ marginBottom: "30px" }}
                            label={t`Diagram name`} value={documentName} onChange={handleChangeDocumentName} />
                    </Stack>
                    <Stack spacing={1}>
                        <Typography variant="body1"><Trans>Select database type.</Trans></Typography>
                        <FormControl fullWidth>
                            <InputLabel id="label-select-database"><Trans>Database</Trans></InputLabel>
                            <Select labelId="label-select-database" label={t`Database`} value={databaseType}
                                onChange={handleChangeDatabaseType} >
                                {Database.allDatabaseTypes().map(key => (
                                    <MenuItem key={key} value={key}>
                                        {Database.get(key).name}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                    </Stack>
                </Stack>
            </DialogContent>
            <DialogActions sx={{ margin: "15px", marginTop: "10px" }}>
                <Button variant="contained" fullWidth size="large"
                    disabled={(documentName === "") || (databaseType === "")}
                    onClick={handleSubmit} >
                    <Trans>Start design ER Diagram.</Trans>
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default InitializeDatabaseDialog;