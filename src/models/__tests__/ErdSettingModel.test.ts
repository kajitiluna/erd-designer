import ErdSettingModel from '../ErdSettingModel';
import DisplayMarkerStyle from '~/models/DisplayMarkerStyle';
import DisplayNameStyle from '~/models/DisplayNameStyle';
import ExportDdlSettingModel from '~/models/ExportDdlSettingModel';
import { PropertyNotExistsError } from '~/models/exceptions';
import PerspectiveModel from '~/models/PerspectiveModel';
import TableDdlTemplateModel from '~/models/TableDdlTemplateModel';

describe('ErdSettingModel', () => {
    describe('constructor', () => {
        test('should create with provided values', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const model = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            expect(model.displayNameStyle).toEqual(DisplayNameStyle.LOGICAL);
            expect(model.exportDdlSetting.fileName).toBe(exportDdlSetting.fileName);
        });

        test('should create with default displayStyle when not provided', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const model = ErdSettingModel.toObject({
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            expect(model.displayNameStyle).toBe(DisplayNameStyle.BOTH);
            expect(model.exportDdlSetting.fileName).toBe(exportDdlSetting.fileName);
        });
    });

    describe('create static method', () => {
        test('should create with document name', () => {
            const documentName = 'MyERD';
            const model = ErdSettingModel.create(documentName);

            expect(model.displayNameStyle).toBe(DisplayNameStyle.BOTH);
            expect(model.exportDdlSetting).toBeInstanceOf(ExportDdlSettingModel);
            expect(model.exportDdlSetting.fileName).toBe(documentName);
        });
    });

    describe('update', () => {
        test('should return same instance when no changes provided', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const updated = original.update({});

            expect(updated).toBe(original);
        });

        test('should return same instance when all parameters are null', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const updated = original.update({
                displayNameStyle: null,
                exportDdlSetting: null
            });

            expect(updated).toBe(original);
        });

        test('should update displayStyle only', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const updated = original.update({
                displayNameStyle: DisplayNameStyle.PHYSICAL
            });

            expect(updated).not.toBe(original);
            expect(updated.displayNameStyle).toBe(DisplayNameStyle.PHYSICAL);
            expect(updated.exportDdlSetting.fileName).toBe(exportDdlSetting.fileName);
        });

        test('should update exportDdlSetting only', () => {
            const originalExportSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const newExportSetting = new ExportDdlSettingModel({ fileName: 'new.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: originalExportSetting.toJSON()
            });

            const updated = original.update({
                exportDdlSetting: newExportSetting
            });

            expect(updated).not.toBe(original);
            expect(updated.displayNameStyle).toEqual(DisplayNameStyle.LOGICAL);
            expect(updated.exportDdlSetting).toBe(newExportSetting);
        });

        test('should update both properties', () => {
            const originalExportSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const newExportSetting = new ExportDdlSettingModel({ fileName: 'new.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: originalExportSetting.toJSON()
            });

            const updated = original.update({
                displayNameStyle: DisplayNameStyle.PHYSICAL,
                exportDdlSetting: newExportSetting
            });

            expect(updated).not.toBe(original);
            expect(updated.displayNameStyle).toBe(DisplayNameStyle.PHYSICAL);
            expect(updated.exportDdlSetting).toBe(newExportSetting);
        });

        test('should update syncRemoteChanges only', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const updated = original.update({
                syncRemoteChanges: true
            });

            expect(updated).not.toBe(original);
            expect(updated.syncRemoteChanges).toBe(true);
            expect(updated.displayNameStyle).toEqual(DisplayNameStyle.LOGICAL);
        });

        test('should return same instance when all parameters including syncRemoteChanges are null', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const original = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const updated = original.update({
                displayNameStyle: null,
                exportDdlSetting: null,
                perspectiveModels: null,
                showRelationNames: null,
                syncRemoteChanges: null
            });

            expect(updated).toBe(original);
        });
    });

    describe('toJSON', () => {
        test('should convert to plain object', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const model = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const json = model.toJSON();

            expect(json).toEqual({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });
        });

        test('should omit syncRemoteChanges when false', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const model = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            });

            const json = model.toJSON();

            expect(json).not.toHaveProperty('syncRemoteChanges');
        });

        test('should include syncRemoteChanges when true', () => {
            const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
            const model = ErdSettingModel.toObject({
                displayStyle: DisplayNameStyle.LOGICAL.toJSON(),
                exportDdlSetting: exportDdlSetting.toJSON()
            }).update({ syncRemoteChanges: true });

            const json = model.toJSON();

            expect(json).toEqual(expect.objectContaining({ syncRemoteChanges: true }));
        });
    });

    describe('editLockEnabled', () => {
        test('should be off and omitted from JSON when the file does not have it', () => {
            const { editLockEnabled: _, ...savedJson } = ErdSettingModel.create('test').toJSON() as Record<string, unknown>;
            const model = ErdSettingModel.toObject(savedJson);

            expect(model.editLockEnabled).toBe(false);
            expect(model.toJSON()).not.toHaveProperty('editLockEnabled');
        });

        test('should round-trip when on, and be omitted again after turned off', () => {
            const enabled = ErdSettingModel.create('test').update({ editLockEnabled: true });
            const restored = ErdSettingModel.toObject(JSON.parse(JSON.stringify(enabled.toJSON())));

            expect(restored.editLockEnabled).toBe(true);
            expect(restored.equals(enabled)).toBe(true);
            expect(restored.update({ editLockEnabled: false }).toJSON()).not.toHaveProperty('editLockEnabled');
        });

        test('should be kept by other updates and compared by equals', () => {
            const enabled = ErdSettingModel.create('test').update({ editLockEnabled: true });

            expect(enabled.update({ showRelationNames: false }).editLockEnabled).toBe(true);
            expect(enabled.update({ editLockEnabled: true, syncRemoteChanges: true }).editLockEnabled).toBe(true);
            expect(enabled.equals(enabled.update({ editLockEnabled: false }))).toBe(false);
        });
    });

    describe('toObject', () => {
        test('should convert from plain object', () => {
            const exportDdlSettingJson = {
                fileName: 'test.sql',
                withTable: true,
                withIndex: true,
                withForeignKey: true,
                withComment: true
            };

            const obj = {
                displayStyle: {
                    physicalNameVisible: true,
                    logicalNameVisible: false,
                    commentVisible: false,
                    columnTypeVisible: true,
                    notNullMarkVisible: true,
                    defaultValueVisible: false,
                    primaryKeyVisible: true,
                    indexMarkVisible: false
                },
                exportDdlSetting: exportDdlSettingJson
            };

            const model = ErdSettingModel.toObject(obj);

            expect(model).toBeInstanceOf(ErdSettingModel);
            expect(model.displayNameStyle).toBeInstanceOf(DisplayNameStyle);
            expect(model.exportDdlSetting).toBeInstanceOf(ExportDdlSettingModel);
            expect(model.exportDdlSetting.fileName).toBe('test.sql');
        });

        test('should convert from plain object without displayStyle (defaults to BOTH)', () => {
            const exportDdlSettingJson = {
                fileName: 'test.sql',
                withTable: true,
                withIndex: true,
                withForeignKey: true,
                withComment: true
            };

            const obj = {
                exportDdlSetting: exportDdlSettingJson
            };

            const model = ErdSettingModel.toObject(obj);

            expect(model).toBeInstanceOf(ErdSettingModel);
            expect(model.displayNameStyle).toBe(DisplayNameStyle.BOTH);
            expect(model.exportDdlSetting).toBeInstanceOf(ExportDdlSettingModel);
        });

        test('should serialize to JSON and deserialize back correctly', () => {
            const original = ErdSettingModel.create('test-document');

            const json = original.toJSON();
            const deserialized = ErdSettingModel.toObject(json);

            expect(deserialized).toBeInstanceOf(ErdSettingModel);
            expect(deserialized.displayNameStyle).toEqual(original.displayNameStyle);
            expect(deserialized.exportDdlSetting.fileName).toBe(original.exportDdlSetting.fileName);
        });

        test('should throw error when exportDdlSetting is missing', () => {
            const obj = {
                displayStyle: DisplayNameStyle.BOTH.toJSON()
            };

            expect(() => ErdSettingModel.toObject(obj))
                .toThrow(PropertyNotExistsError);
        });

        test('should default syncRemoteChanges to false when not provided', () => {
            const exportDdlSettingJson = {
                fileName: 'test.sql',
                withTable: true,
                withIndex: true,
                withForeignKey: true,
                withComment: true
            };

            const obj = {
                exportDdlSetting: exportDdlSettingJson
            };

            const model = ErdSettingModel.toObject(obj);

            expect(model.syncRemoteChanges).toBe(false);
        });

        test('should round-trip syncRemoteChanges through toJSON/toObject', () => {
            const original = ErdSettingModel.create('test-document').update({ syncRemoteChanges: true });

            const json = original.toJSON();
            const deserialized = ErdSettingModel.toObject(json);

            expect(deserialized.syncRemoteChanges).toBe(true);
        });
    });

    describe('updatePerspective', () => {
        test('should keep syncRemoteChanges after updating a perspective', () => {
            const original = ErdSettingModel.create('test-document').update({ syncRemoteChanges: true });
            const perspective = PerspectiveModel.create('Test Perspective');

            const updated = original.updatePerspective(perspective);

            expect(updated).not.toBe(original);
            expect(updated.syncRemoteChanges).toBe(true);
            expect(updated.findPerspectiveModel(perspective.perspectiveId)).not.toBeNull();
        });
    });

    describe('equals', () => {
        test('should return true when syncRemoteChanges matches', () => {
            const first = ErdSettingModel.create('test-document').update({ syncRemoteChanges: true });
            const second = ErdSettingModel.create('test-document').update({ syncRemoteChanges: true });

            expect(first.equals(second)).toBe(true);
        });

        test('should return false when syncRemoteChanges differs', () => {
            const first = ErdSettingModel.create('test-document').update({ syncRemoteChanges: true });
            const second = ErdSettingModel.create('test-document');

            expect(first.equals(second)).toBe(false);
        });
    });
});
describe('ErdSettingModel tableDdlTemplates', () => {
    const buildBase = () => {
        return ErdSettingModel.create('doc');
    };

    test('is empty by default and omitted from JSON', () => {
        const model = buildBase();

        expect(model.tableDdlTemplates).toEqual([]);
        expect(model.toJSON()).not.toHaveProperty('tableDdlTemplates');
    });

    test('toObject treats a missing key as an empty list', () => {
        const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' });
        const model = ErdSettingModel.toObject({ exportDdlSetting: exportDdlSetting.toJSON() });

        expect(model.tableDdlTemplates).toEqual([]);
    });

    test('update keeps the list when null and replaces it otherwise', () => {
        const template = TableDdlTemplateModel.create({ name: 'a', tableQuery: 'SELECT 1;' });
        const base = buildBase();

        const updated = base.update({ tableDdlTemplates: [template] });
        expect(updated.tableDdlTemplates).toEqual([template]);
        expect(updated.update({ tableDdlTemplates: null })).toBe(updated);
    });

    test('updatePerspective keeps the templates', () => {
        const template = TableDdlTemplateModel.create({ name: 'a' });
        const base = buildBase().update({ tableDdlTemplates: [template] });
        const perspective = PerspectiveModel.create('p');

        const updated = base.updatePerspective(perspective);

        expect(updated.tableDdlTemplates).toEqual([template]);
    });

    test('toJSON and toObject round trip preserving order', () => {
        const first = TableDdlTemplateModel.create({ name: 'first', tableQuery: 'A' });
        const second = TableDdlTemplateModel.create({ name: 'second', tableQuery: 'B' });
        const original = buildBase().update({ tableDdlTemplates: [first, second] });

        const restored = ErdSettingModel.toObject(JSON.parse(JSON.stringify(original.toJSON())));

        expect(restored.tableDdlTemplates.map(template => template.name)).toEqual(['first', 'second']);
        expect(restored.equals(original)).toBe(true);
    });

    test('equals detects template differences', () => {
        const template = TableDdlTemplateModel.create({ name: 'a' });
        const base = buildBase();
        const withTemplate = base.update({ tableDdlTemplates: [template] });
        const changed = base.update({ tableDdlTemplates: [template.update({ name: 'b' })] });

        expect(withTemplate.equals(base)).toBe(false);
        expect(withTemplate.equals(changed)).toBe(false);
        expect(withTemplate.equals(withTemplate)).toBe(true);
    });
});

describe('ErdSettingModel displayMarkerStyle', () => {
    const exportDdlSetting = new ExportDdlSettingModel({ fileName: 'test.sql' }).toJSON();

    test('a new setting is numbered, while a file without the key is read as mark', () => {
        expect(ErdSettingModel.create('doc').displayMarkerStyle).toBe(DisplayMarkerStyle.NUMBERED);
        expect(ErdSettingModel.toObject({ exportDdlSetting }).displayMarkerStyle).toBe(DisplayMarkerStyle.MARK);
    });

    test('an unknown or missing style is read as mark', () => {
        const unknownStyle = ErdSettingModel.toObject({ exportDdlSetting, displayMarker: { style: 'unknown' } });
        const missingStyle = ErdSettingModel.toObject({ exportDdlSetting, displayMarker: {} });

        expect(unknownStyle.displayMarkerStyle).toBe(DisplayMarkerStyle.MARK);
        expect(missingStyle.displayMarkerStyle).toBe(DisplayMarkerStyle.MARK);
    });

    test('mark is omitted from JSON', () => {
        const model = ErdSettingModel.create('doc').update({ displayMarkerStyle: DisplayMarkerStyle.MARK });

        expect(model.toJSON()).not.toHaveProperty('displayMarker');
    });

    test.each(DisplayMarkerStyle.values())('$key survives a JSON round trip', (displayMarkerStyle) => {
        const original = ErdSettingModel.create('doc').update({ displayMarkerStyle });

        const restored = ErdSettingModel.toObject(JSON.parse(JSON.stringify(original.toJSON())));

        expect(restored.displayMarkerStyle).toBe(displayMarkerStyle);
        expect(restored.equals(original)).toBe(true);
    });

    test('updatePerspective keeps the style', () => {
        const perspective = PerspectiveModel.create('before');
        const base = ErdSettingModel.create('doc').update({
            displayMarkerStyle: DisplayMarkerStyle.NONE, perspectiveModels: [perspective]
        });

        const updated = base.updatePerspective(perspective.update('after', ''));

        expect(updated).not.toBe(base);
        expect(updated.displayMarkerStyle).toBe(DisplayMarkerStyle.NONE);
    });

    test('equals detects a style difference', () => {
        const numbered = ErdSettingModel.create('doc');
        const mark = numbered.update({ displayMarkerStyle: DisplayMarkerStyle.MARK });

        expect(numbered.equals(mark)).toBe(false);
    });
});
