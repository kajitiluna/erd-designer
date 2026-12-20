import RelationModel from '../RelationModel';
import RelationPair from '../RelationPair';

describe('RelationModel', () => {
    describe('constructor', () => {
        test('should create with minimum required values', () => {
            const model = new RelationModel({
                parentTableModelId: 'parent-table',
                childTableModelId: 'child-table'
            });

            expect(model.relationModelId).toBeTruthy(); // UUID generated
            expect(model.relationName).toBe('');
            expect(model.parentTableModelId).toBe('parent-table');
            expect(model.childTableModelId).toBe('child-table');
            expect(model.parentCardinality).toBe('1');
            expect(model.childCardinality).toBe('1');
            expect(model.relationPairs).toEqual([]);
            expect(model.onUpdateAction).toBe('RESTRICT');
            expect(model.onDeleteAction).toBe('RESTRICT');
        });

        test('should create with all values', () => {
            const relationPair = new RelationPair({
                parentColumnModelId: 'parent-col',
                childColumnModelId: 'child-col'
            });

            const model = new RelationModel({
                relationModelId: 'test-id',
                relationName: 'Test Relation',
                parentTableModelId: 'parent-table',
                parentCardinality: '0..1',
                childTableModelId: 'child-table',
                childCardinality: '1..N',
                relationPairs: [relationPair],
                onUpdateAction: 'CASCADE',
                onDeleteAction: 'SET NULL'
            });

            expect(model.relationModelId).toBe('test-id');
            expect(model.relationName).toBe('Test Relation');
            expect(model.parentCardinality).toBe('0..1');
            expect(model.childCardinality).toBe('1..N');
            expect(model.relationPairs).toEqual([relationPair]);
            expect(model.onUpdateAction).toBe('CASCADE');
            expect(model.onDeleteAction).toBe('SET NULL');
        });
    });

    describe('toJSON/fromObject', () => {
        test('should serialize and deserialize correctly', () => {
            const original = new RelationModel({
                relationModelId: 'test-id',
                relationName: 'Test Relation',
                parentTableModelId: 'parent-table',
                childTableModelId: 'child-table',
                relationPairs: [
                    new RelationPair({
                        parentColumnModelId: 'parent-col',
                        childColumnModelId: 'child-col'
                    })
                ]
            });

            const json = original.toJSON();
            const deserialized = RelationModel.toObject(json);

            expect(deserialized).toBeInstanceOf(RelationModel);
            expect(deserialized.relationModelId).toBe(original.relationModelId);
            expect(deserialized.relationName).toBe(original.relationName);
            expect(deserialized.relationPairs).toHaveLength(1);
            expect(deserialized.relationPairs[0]).toBeInstanceOf(RelationPair);
        });

        test('should throw error when required properties are missing', () => {
            expect(() => RelationModel.toObject({})).toThrow();
            expect(() => RelationModel.toObject({ relationModelId: 'test' })).toThrow();
        });
    });

    describe('relationType', () => {
        const baseOptions = { relationModelId: 'test-id', parentTableModelId: 'parent-table', childTableModelId: 'child-table' };

        test('defaults to real and omits the key from JSON', () => {
            const model = new RelationModel(baseOptions);

            expect(model.relationType).toBe('real');
            expect('relationType' in model.toJSON()).toBe(false);
        });

        test('writes virtual to JSON and reads it back', () => {
            const model = new RelationModel({ ...baseOptions, relationType: 'virtual' });
            const json = model.toJSON();

            expect(json.relationType).toBe('virtual');
            expect(RelationModel.toObject(json).relationType).toBe('virtual');
        });

        test('a file saved without relationType loads as real', () => {
            const saved = { ...baseOptions, relationPairs: [] };

            expect(RelationModel.toObject(saved).relationType).toBe('real');
        });

        test('invalid relationType values are normalized to real', () => {
            const invalidValues = ['Virtual', null, undefined];
            invalidValues.forEach(invalidValue => {
                const saved = { ...baseOptions, relationPairs: [], relationType: invalidValue };

                expect(RelationModel.toObject(saved).relationType).toBe('real');
            });
        });

        test('hasForeignKeyConstraint is true only for real', () => {
            const real = new RelationModel(baseOptions);
            const virtual = new RelationModel({ ...baseOptions, relationType: 'virtual' });

            expect(real.hasForeignKeyConstraint()).toBe(true);
            expect(virtual.hasForeignKeyConstraint()).toBe(false);
        });

        test('equals detects a relationType difference', () => {
            const real = new RelationModel(baseOptions);
            const virtual = new RelationModel({ ...baseOptions, relationType: 'virtual' });

            expect(real.equals(virtual)).toBe(false);
            expect(real.equals(new RelationModel(baseOptions))).toBe(true);
        });
    });
});