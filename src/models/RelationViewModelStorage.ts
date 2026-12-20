import RelationModel from "~/models/database/RelationModel";
import LabelViewModel from "~/models/LabelViewModel";
import LineViewModel from "~/models/LineViewModel";
import RelationViewModel, { OrthogonalRelation } from "~/models/RelationViewModel";
import { equalsModelMap, reuseModelMap } from "~/models/storage-support";

export default class RelationViewModelStorage {

    private relationIdMap: Map<string, RelationViewModel>;
    private parentTableModelIdMap: Map<string, RelationViewModel[]>;
    private childTableModelIdMap: Map<string, RelationViewModel[]>;
    // `子テーブルID:子カラムID` をキーに、親テーブルIDと親カラムIDのペアを値とするマップ
    private childColumnModelIdMap: Map<string, ParentRelation>;

    constructor(relationViewModels: readonly RelationViewModel[]) {
        this.relationIdMap = new Map(relationViewModels.map(model => [model.relationId, model]));

        this.parentTableModelIdMap = RelationViewModelStorage.toTableIdMapping(
            relationViewModels, relationModel => relationModel.parentTableModelId
        );
        this.childTableModelIdMap = RelationViewModelStorage.toTableIdMapping(
            relationViewModels, relationModel => relationModel.childTableModelId
        );

        this.childColumnModelIdMap = new Map(relationViewModels
            .filter(model => model.relationModel.relationPairs.length > 0)
            .flatMap(model => model.relationModel.relationPairs
                .map(pair => [
                    `${model.relationModel.childTableModelId}:${pair.childColumnModelId}`,
                    {
                        tableModelId: model.relationModel.parentTableModelId,
                        columnModelId: pair.parentColumnModelId,
                        hasForeignKeyConstraint: model.relationModel.hasForeignKeyConstraint()
                    }
                ])
            ));
    }

    private static toTableIdMapping(
        relationViewModels: readonly RelationViewModel[], toTableId: (relationModel: RelationModel) => string
    ): Map<string, RelationViewModel[]> {
        const tableIdMap = new Map<string, RelationViewModel[]>();
        relationViewModels.forEach(viewModel => {
            const tableId = toTableId(viewModel.relationModel);

            const relationIds = tableIdMap.get(tableId);
            if (relationIds != null) {
                relationIds.push(viewModel);
            } else {
                tableIdMap.set(tableId, [viewModel]);
            }
        });

        return tableIdMap;
    }

    public getModels(): RelationViewModel[] {
        return Array.from(this.relationIdMap.values())
            .sort((first, second) => first.relationId.localeCompare(second.relationId, "en"));
    }

    public findByRelationId(relationId: string): RelationViewModel | null {
        const model = this.relationIdMap.get(relationId);
        if (model == null) {
            return null;
        }

        return model;
    }

    public fetchRelationsByParent(parentTableId: string): RelationViewModel[] {
        const models = this.parentTableModelIdMap.get(parentTableId);
        return models ? models : [];
    }

    public fetchRelationsByChild(childTableId: string): RelationViewModel[] {
        const models = this.childTableModelIdMap.get(childTableId);
        return models ? models : [];
    }

    public fetchRelationsByTableIds(tableIds: string[]): RelationViewModel[] {
        const parentModelIds = tableIds
            .flatMap(tableId => this.parentTableModelIdMap.get(tableId) || [])
            .map(model => model.relationId);
        const childModelIds = tableIds
            .flatMap(tableId => this.childTableModelIdMap.get(tableId) || [])
            .map(model => model.relationId);

        const allRelationIds = new Set([...parentModelIds, ...childModelIds]);
        if (allRelationIds.size === 0) {
            return [];
        }

        return [...allRelationIds].flatMap(relationId => this.relationIdMap.get(relationId) || []);
    }

    public inChildRelation(tableModelId: string, columnModelId: string): boolean {
        return this.childColumnModelIdMap.has(`${tableModelId}:${columnModelId}`);
    }

    public findParentRelation(childTableModelId: string, childColumnModelId: string): ParentRelation | null {
        return this.childColumnModelIdMap.get(`${childTableModelId}:${childColumnModelId}`) ?? null;
    }

    public updateRelationView(updating: RelationViewModel): RelationViewModelStorage {
        return this.update([updating]);
    }

    public updateRelationModel(updatingModels: RelationModel[]): RelationViewModelStorage {
        if (updatingModels.length === 0) {
            return this;
        }

        const nextViewModels = updatingModels.map(updatingModel => {
            const currentViewModel = this.relationIdMap.get(updatingModel.relationModelId);

            return (currentViewModel != null)
                ? currentViewModel.updateRelationModel(updatingModel)
                : new RelationViewModel({
                    relationModel: updatingModel,
                    lineViewModel: new LineViewModel({})
                });
        });

        return this.update(nextViewModels);
    }

    public deleteRelation(relationIds: string[]): RelationViewModelStorage {
        if (relationIds.length === 0) {
            return this;
        }

        const nextRelationIdMap = new Map(this.relationIdMap);
        relationIds.forEach(relationId => nextRelationIdMap.delete(relationId));
        if (nextRelationIdMap.size === this.relationIdMap.size) {
            return this;
        }

        return new RelationViewModelStorage(Array.from(nextRelationIdMap.values()));
    }

    public retain(columnIdsByTable: ReadonlyMap<string, ReadonlySet<string>>): RelationViewModelStorage {
        const relationViews = Array.from(this.relationIdMap.values());
        const nextRelationViews = relationViews
            .map(relationView => RelationViewModelStorage.retainPairs(relationView, columnIdsByTable))
            .filter((relationView): relationView is RelationViewModel => (relationView != null));

        const unchanged = (nextRelationViews.length === relationViews.length)
            && nextRelationViews.every((relationView, index) => (relationView === relationViews[index]));
        if (unchanged) {
            return this;
        }

        return new RelationViewModelStorage(nextRelationViews);
    }

    private static retainPairs(
        relationView: RelationViewModel, columnIdsByTable: ReadonlyMap<string, ReadonlySet<string>>
    ): RelationViewModel | null {
        const relationModel = relationView.relationModel;
        const parentColumnIds = columnIdsByTable.get(relationModel.parentTableModelId);
        const childColumnIds = columnIdsByTable.get(relationModel.childTableModelId);
        if ((parentColumnIds == null) || (childColumnIds == null)) {
            return null;
        }

        // 親カラムが消えたペアは、親キーが縮んだだけなのでペア単位で除去する。
        const nextPairs = relationModel.relationPairs.filter(pair => parentColumnIds.has(pair.parentColumnModelId));
        // 親カラムが残るのに子カラムが消えると、FK が親キーの一部しか参照しない不正な定義になるためリレーションごと削除する。
        const lostChildColumn = nextPairs.some(pair => (childColumnIds.has(pair.childColumnModelId) === false));
        if (lostChildColumn) {
            return null;
        }
        if (nextPairs.length === relationModel.relationPairs.length) {
            return relationView;
        }
        // ペアを失ったリレーションは参照先がなくなるため削除する。元からペアを持たないリレーションは上の分岐で残る。
        if (nextPairs.length === 0) {
            return null;
        }

        return relationView.updateRelationModel(new RelationModel({ ...relationModel, relationPairs: nextPairs }));
    }

    public updateLineView(relationId: string, updating: LineViewModel): RelationViewModelStorage {
        const current = this.relationIdMap.get(relationId);
        if (current == null) {
            return this;
        }

        if (current.lineViewModel.equals(updating)) {
            return this;
        }

        const nextViewModel = new RelationViewModel({ ...current, lineViewModel: updating });
        return this.update([nextViewModel]);
    }

    public updateLabelView(relationId: string, updating: LabelViewModel): RelationViewModelStorage {
        const current = this.relationIdMap.get(relationId);
        if (current == null) {
            return this;
        }

        if (current.labelViewModel.equals(updating)) {
            return this;
        }

        const nextViewModel = new RelationViewModel({ ...current, labelViewModel: updating });
        return this.update([nextViewModel]);
    }

    public updateRelationOrthogonal(nextOrthogonals: OrthogonalRelation[]) {
        if (nextOrthogonals.length === 0) {
            return this;
        }

        const updatingRelations = nextOrthogonals.map(({ relationId, orthogonalLines, changedIndex }) => {
            const previousRelation = this.findByRelationId(relationId);
            if (previousRelation == null) {
                return null;
            }

            const previousLineView = previousRelation.lineViewModel;
            const nextLineView = previousLineView.updateOrthogonalLines(orthogonalLines);
            if (previousLineView.equals(nextLineView)) {
                return null;
            }

            const previousLabel = previousRelation.labelViewModel;
            const previousSegment = previousLabel.position.segment;
            if (((changedIndex < 0)) || (previousSegment < changedIndex)) {
                return new RelationViewModel({ ...previousRelation, lineViewModel: nextLineView });
            }

            const diffPosition = nextLineView.orthogonalLines.length - previousLineView.orthogonalLines.length;
            const nextSegment = ((changedIndex === 0) && (previousSegment === 0))
                ? 0 : Math.min(Math.max(0, previousSegment + diffPosition), nextLineView.orthogonalLines.length - 1);
            const nextLabelView = new LabelViewModel({
                ...previousLabel,
                position: { ...previousLabel.position, segment: nextSegment }
            });

            return new RelationViewModel({
                ...previousRelation, lineViewModel: nextLineView, labelViewModel: nextLabelView
            });
        }).filter(relation => (relation != null));

        return this.update(updatingRelations);
    }

    private update(models: RelationViewModel[]): RelationViewModelStorage {
        if (models.length === 0) {
            return this;
        }

        const nextRelationMap = new Map(this.relationIdMap);
        models.forEach(model => nextRelationMap.set(model.relationId, model));

        return new RelationViewModelStorage(Array.from(nextRelationMap.values()));
    }

    public moveRelation(tableIds: Set<string>, moving: { x: number, y: number }): RelationViewModelStorage {
        if (this.relationIdMap.size === 0) {
            return this;
        }

        if (tableIds.size <= 1) {
            return this;
        }
        if ((moving.x === 0) && (moving.y === 0)) {
            return this;
        }

        let hasChanged = false;
        const nextRelations = [...this.relationIdMap.values()].map(relationView => {
            const relation = relationView.relationModel;
            if ((tableIds.has(relation.parentTableModelId) == false)
                || (tableIds.has(relation.childTableModelId) == false)) {
                return relationView;
            }

            if (relationView.lineViewModel.edges.length === 0) {
                return relationView;
            }

            hasChanged = true;

            const nextEdges = relationView.lineViewModel.edges
                .map(edge => {
                    return { x: edge.x + moving.x, y: edge.y + moving.y };
                });
            const nextLineView = new LineViewModel({
                ...relationView.lineViewModel,
                edges: nextEdges
            });

            return new RelationViewModel({
                ...relationView,
                lineViewModel: nextLineView
            });
        })

        if (hasChanged === false) {
            return this;
        }

        return new RelationViewModelStorage(nextRelations);
    }

    public equals(other: RelationViewModelStorage): boolean {
        return equalsModelMap(this.relationIdMap, other.relationIdMap);
    }

    public reuseInstancesFrom(previous: RelationViewModelStorage): RelationViewModelStorage {
        const reusedMap = reuseModelMap(previous.relationIdMap, this.relationIdMap);
        if (reusedMap === previous.relationIdMap) {
            return previous;
        }

        return new RelationViewModelStorage(Array.from(reusedMap.values()));
    }
}

type ParentRelation = {
    tableModelId: string,
    columnModelId: string,
    hasForeignKeyConstraint: boolean
};