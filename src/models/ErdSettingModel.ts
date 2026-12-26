import DisplayNameStyle from "~/models/DisplayNameStyle";
import DisplayColumnStyle from "~/models/DisplayColumnStyle";
import DisplayMarkerStyle from "~/models/DisplayMarkerStyle";
import ExportDdlSettingModel from "~/models/ExportDdlSettingModel";
import PerspectiveModel from "~/models/PerspectiveModel";
import PerspectiveModelStorage from "~/models/PerspectiveModelStorage";
import TableDdlTemplateModel from "~/models/TableDdlTemplateModel";
import { requireProperty, toObjects } from "~/models/util";

type ErdSettingModelOptions = {
    displayNameStyle?: DisplayNameStyle,
    displayColumnStyle?: DisplayColumnStyle,
    displayMarkerStyle?: DisplayMarkerStyle,
    exportDdlSetting: ExportDdlSettingModel,
    perspectiveModelStorage: PerspectiveModelStorage,
    tableDdlTemplates?: TableDdlTemplateModel[],
    showRelationNames?: boolean,
    syncRemoteChanges?: boolean,
    editLockEnabled?: boolean
};

type UpdatingArgs = {
    displayNameStyle?: DisplayNameStyle | null,
    displayColumnStyle?: DisplayColumnStyle | null,
    displayMarkerStyle?: DisplayMarkerStyle | null,
    exportDdlSetting?: ExportDdlSettingModel | null,
    perspectiveModels?: PerspectiveModel[] | null,
    tableDdlTemplates?: TableDdlTemplateModel[] | null,
    showRelationNames?: boolean | null,
    syncRemoteChanges?: boolean | null,
    editLockEnabled?: boolean | null
};

export default class ErdSettingModel {

    public readonly displayNameStyle: DisplayNameStyle;
    public readonly displayColumnStyle: DisplayColumnStyle;
    public readonly displayMarkerStyle: DisplayMarkerStyle;
    public readonly exportDdlSetting: ExportDdlSettingModel;
    private readonly perspectiveModelStorage: PerspectiveModelStorage;
    public readonly tableDdlTemplates: TableDdlTemplateModel[];
    public readonly showRelationNames: boolean;
    public readonly syncRemoteChanges: boolean;
    /** Whether the canvas opens locked against edits. Whether it is unlocked right now is not saved. */
    public readonly editLockEnabled: boolean;

    private constructor({
        displayNameStyle = DisplayNameStyle.BOTH, displayColumnStyle = DisplayColumnStyle.ALL,
        displayMarkerStyle = DisplayMarkerStyle.MARK,
        exportDdlSetting, perspectiveModelStorage, tableDdlTemplates = [],
        showRelationNames = false, syncRemoteChanges = false, editLockEnabled = false
    }: ErdSettingModelOptions) {
        this.displayNameStyle = displayNameStyle;
        this.displayColumnStyle = displayColumnStyle;
        this.displayMarkerStyle = displayMarkerStyle;
        this.exportDdlSetting = exportDdlSetting;
        this.perspectiveModelStorage = perspectiveModelStorage;
        this.tableDdlTemplates = tableDdlTemplates;
        this.showRelationNames = showRelationNames;
        this.syncRemoteChanges = syncRemoteChanges;
        this.editLockEnabled = editLockEnabled;
    }

    public static create(documentName: string): ErdSettingModel {
        const exportDdlSetting = new ExportDdlSettingModel({ fileName: documentName });
        const perspectiveModelStorage = new PerspectiveModelStorage([]);

        // 項目を持たないファイルは MARK として読むため、新規作成時だけ NUMBERED を明示する。
        return new ErdSettingModel({
            displayMarkerStyle: DisplayMarkerStyle.NUMBERED, exportDdlSetting, perspectiveModelStorage
        });
    }

    public findPerspectiveModel(perspectiveModelId: string): PerspectiveModel | null {
        return this.perspectiveModelStorage.findModel(perspectiveModelId);
    }

    public getPerspectiveModels(): PerspectiveModel[] {
        return this.perspectiveModelStorage.getModels();
    }

    public update({
        displayNameStyle = null, displayColumnStyle = null, displayMarkerStyle = null,
        exportDdlSetting = null, perspectiveModels = null,
        tableDdlTemplates = null, showRelationNames = null, syncRemoteChanges = null,
        editLockEnabled = null
    }: UpdatingArgs): ErdSettingModel {

        if ((displayNameStyle == null) && (displayColumnStyle == null) && (displayMarkerStyle == null)
            && (exportDdlSetting == null) && (perspectiveModels == null) && (tableDdlTemplates == null)
            && (showRelationNames == null) && (syncRemoteChanges == null)
            && (editLockEnabled == null)) {
            return this;
        }

        return new ErdSettingModel({
            displayNameStyle: ((displayNameStyle != null) ? displayNameStyle : this.displayNameStyle),
            displayColumnStyle: ((displayColumnStyle != null) ? displayColumnStyle : this.displayColumnStyle),
            displayMarkerStyle: ((displayMarkerStyle != null)
                ? displayMarkerStyle : this.displayMarkerStyle),
            exportDdlSetting: ((exportDdlSetting != null) ? exportDdlSetting : this.exportDdlSetting),
            perspectiveModelStorage: ((perspectiveModels != null)
                ? new PerspectiveModelStorage(perspectiveModels) : this.perspectiveModelStorage),
            tableDdlTemplates: ((tableDdlTemplates != null) ? tableDdlTemplates : this.tableDdlTemplates),
            showRelationNames: ((showRelationNames != null) ? showRelationNames : this.showRelationNames),
            syncRemoteChanges: ((syncRemoteChanges != null) ? syncRemoteChanges : this.syncRemoteChanges),
            editLockEnabled: ((editLockEnabled != null) ? editLockEnabled : this.editLockEnabled)
        });
    }

    public updatePerspective(updating: PerspectiveModel): ErdSettingModel {
        const nextPerspectiveStorage = this.perspectiveModelStorage.updateModel(updating);
        if (nextPerspectiveStorage === this.perspectiveModelStorage) {
            return this;
        }

        return new ErdSettingModel({
            displayNameStyle: this.displayNameStyle,
            displayColumnStyle: this.displayColumnStyle,
            displayMarkerStyle: this.displayMarkerStyle,
            exportDdlSetting: this.exportDdlSetting,
            perspectiveModelStorage: nextPerspectiveStorage,
            tableDdlTemplates: this.tableDdlTemplates,
            showRelationNames: this.showRelationNames,
            syncRemoteChanges: this.syncRemoteChanges,
            editLockEnabled: this.editLockEnabled
        });
    }

    public toJSON(): Record<string, unknown> {
        const perspectiveModels = this.perspectiveModelStorage.getModels().map(model => model.toJSON());
        const tableDdlTemplates = this.tableDdlTemplates.map(template => template.toJSON());

        return {
            displayStyle: this.displayNameStyle.toJSON(),
            ...((this.displayColumnStyle.key !== DisplayColumnStyle.ALL.key) && {
                displayColumn: this.displayColumnStyle.toJSON()
            }),
            ...((this.displayMarkerStyle.key !== DisplayMarkerStyle.MARK.key) && {
                displayMarker: this.displayMarkerStyle.toJSON()
            }),
            exportDdlSetting: this.exportDdlSetting.toJSON(),
            ...((perspectiveModels.length > 0) && { perspectiveModels: perspectiveModels }),
            ...((tableDdlTemplates.length > 0) && { tableDdlTemplates: tableDdlTemplates }),
            ...(this.showRelationNames && { showRelationNames: true }),
            ...(this.syncRemoteChanges && { syncRemoteChanges: true }),
            ...(this.editLockEnabled && { editLockEnabled: true })
        };
    }

    public static toObject(obj: object): ErdSettingModel {
        requireProperty(obj, "exportDdlSetting");

        const displayNameStyle = ("displayStyle" in obj)
            ? DisplayNameStyle.toObject(obj.displayStyle as object) : DisplayNameStyle.BOTH;
        const displayColumnStyle = ("displayColumn" in obj)
            ? DisplayColumnStyle.toObject(obj.displayColumn as object) : DisplayColumnStyle.ALL;
        const displayMarkerStyle = ("displayMarker" in obj)
            ? DisplayMarkerStyle.toObject(obj.displayMarker as object) : DisplayMarkerStyle.MARK;
        const exportDdlSetting = ExportDdlSettingModel.toObject(obj.exportDdlSetting as object)
        const perspectiveModels = ("perspectiveModels" in obj)
            ? toObjects(obj.perspectiveModels, "perspectiveModels", value => PerspectiveModel.toObject(value)) : [];
        const tableDdlTemplates = ("tableDdlTemplates" in obj)
            ? toObjects(obj.tableDdlTemplates, "tableDdlTemplates", value => TableDdlTemplateModel.toObject(value)) : [];

        const showRelationNames = ("showRelationNames" in obj) ? obj.showRelationNames as boolean : false;
        const syncRemoteChanges = ("syncRemoteChanges" in obj) ? obj.syncRemoteChanges as boolean : false;
        const editLockEnabled = ("editLockEnabled" in obj) ? obj.editLockEnabled as boolean : false;

        return new ErdSettingModel({
            displayNameStyle,
            displayColumnStyle,
            displayMarkerStyle,
            exportDdlSetting,
            perspectiveModelStorage: new PerspectiveModelStorage(perspectiveModels),
            tableDdlTemplates,
            showRelationNames,
            syncRemoteChanges,
            editLockEnabled
        });
    }

    public equals(other: ErdSettingModel): boolean {
        if (this.displayNameStyle.equals(other.displayNameStyle) === false) {
            return false;
        }
        if (this.displayColumnStyle.equals(other.displayColumnStyle) === false) {
            return false;
        }
        if (this.displayMarkerStyle.equals(other.displayMarkerStyle) === false) {
            return false;
        }
        if (this.exportDdlSetting.equals(other.exportDdlSetting) === false) {
            return false;
        }
        if (this.perspectiveModelStorage.equals(other.perspectiveModelStorage) === false) {
            return false;
        }
        if (this.equalsTableDdlTemplates(other) === false) {
            return false;
        }
        if (this.showRelationNames !== other.showRelationNames) {
            return false;
        }
        if (this.syncRemoteChanges !== other.syncRemoteChanges) {
            return false;
        }
        if (this.editLockEnabled !== other.editLockEnabled) {
            return false;
        }

        return true;
    }

    private equalsTableDdlTemplates(other: ErdSettingModel): boolean {
        if (this.tableDdlTemplates.length !== other.tableDdlTemplates.length) {
            return false;
        }

        return this.tableDdlTemplates.every((template, index) => template.equals(other.tableDdlTemplates[index]));
    }
}