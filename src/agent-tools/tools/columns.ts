import { v4 as uuidV4 } from 'uuid';
import {
    ReadResourceTemplateCallback, ResourceTemplate, ToolCallback
} from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import z from "zod";

import { DocumentResource } from "~/agent-tools/DocumentResource";
import {
    calculateIndexFromPosition, DESCRIPTION_DOCUMENT_ID, findDocument, findDocumentAndTable, indent,
    initInvalidParams, initPositionSchema, initResourceNotFound, initResourceResponse, initToolJsonResponse,
    McpRegisterConfig, McpServerRegisterResourceTemplateArgs, McpServerRegisterToolArgs,
    searchParameters, validatePhysicalName, validatePositiveNumber
} from "~/agent-tools/tools/support";
import { Database } from "~/models/database";
import ColumnModel from "~/models/database/ColumnModel";
import ColumnShareModel from "~/models/database/ColumnShareModel";
import ErdDocument from "~/models/ErdDocument";
import { overrideColumnName, resolveLogicalName } from '~/models/database/support';
import DocumentBudget, { uriTemplates } from '~/agent-tools/DocumentBudget';
import SimpleColumnModel from "~/models/database/SimpleColumnModel";
import StructColumnModel from "~/models/database/StructColumnModel";
import TableViewModel from '~/models/TableViewModel';
import TableModel from '~/models/database/TableModel';

export const mcpRegisterColumn = (documentResource: DocumentResource): McpRegisterConfig => {
    return {
        resources: [],
        resourceTemplates: [
            resourceFindColumn(documentResource),
            resourceListColumnShares(documentResource),
            resourceFindColumnShare(documentResource)
        ],
        tools: [
            mcpFindColumnTool(documentResource),
            mcpListColumnSharesTool(documentResource),
            mcpFindColumnShareTool(documentResource),
            mcpAddColumnsToTable(documentResource),
            mcpUpdateColumn(documentResource),
            mcpUpdateColumnShare(documentResource),
            mcpReorderColumnsInTable(documentResource),
            mcpRemoveColumnsFromTable(documentResource)
        ] as McpServerRegisterToolArgs[]
    };
};

// ==================== shared schemas ====================

const responseColumnDetail = `\
- uri: The unique URI of the column (format: erd-designer://documents/{documentId}/columns/{columnId}).
- columnId: The unique identifier of the column (auto-generated UUID).
- columnShare: Information about the associated column-share model:
  - uri: The URI to access the column-share resource.
  - columnShareId: The unique identifier of the column-share model.
- overrideName: Object containing overridden names (null if no overrides):
  - physical: The overridden physical name (only present if not empty string).
  - logical: The overridden logical name (only present if not empty string).
- primaryKey: Boolean indicating if this is a primary key.
- notNull: Boolean indicating if this column is NOT NULL.
- unique: Boolean indicating if this column has a unique constraint.
- autoIncrement: Boolean indicating if auto-increment is enabled.
- defaultValue: The default value for the column.\
`;

const responseColumnShareSummary = `\
- uri: The unique URI of the column-share (format: erd-designer://documents/{documentId}/column_shares/{columnShareId}).
- columnShareId: The unique identifier of the column-share (auto-generated UUID).
- columnName: Object containing physical and logical names of the column-share.
- columnType: Information about the column type, including:
  - uri: The URI to access the column type resource.
  - columnTypeId: The unique identifier of the column type.
  - columnTypeName: The name of the column type.
  - baseExpression: The type expression for normal columns.
  - inChildExpression: The type expression when used in child relations.
- precision: The precision setting (only present if column type supports precision).
- scale: The scale setting (only present if column type supports scale).
- unsigned: Boolean indicating unsigned property (only present if column type supports unsigned).
- isArray: Boolean indicating if array type is enabled (only present if database supports array types).
- description: A brief description of the column-share.
- checkExpression: The CHECK constraint expression for the column (only present if specified). Use ${"`${this}`"} as a placeholder for column physical names.
- characterSet: The character set for the column-share (only present if specified and applicable to text types).
- collate: The collation for the column-share (only present if specified and applicable to text types).
- optionExpression: Custom column option expression (only present if specified).\
`;

const addingColumnModelSchema = {
    overrideName: z.object({
        physical: z.string()
            .refine(val => ((val === "") || validatePhysicalName(val)), {
                message: "Override physical name must be empty or start with a letter or underscore, "
                    + "followed by letters, digits, or underscores."
            }).optional().describe("The physical name to override the column-share's name."),
        logical: z.string().optional().describe("The logical name to override the column-share's name.")
    }).optional().describe("The override names for the new column. Empty string not to override."),
    primaryKey: z.boolean().optional().describe("Whether this column is a primary key."),
    notNull: z.boolean().optional().describe("Whether this column has NOT NULL constraint."),
    unique: z.boolean().optional().describe("Whether this column has unique constraint."),
    autoIncrement: z.boolean().optional().describe("Whether auto-increment is enabled for this column. "
        + "Only applicable if the column type supports auto-increment or identity."),
    defaultValue: z.string().optional().describe("The default value for this column.")
};

const addingColumnShareModelSchema = {
    columnName: z.object({
        physical: z.string()
            .refine(validatePhysicalName, {
                message: "Physical name must start with a letter or underscore, followed by letters, digits, or underscores."
            }).describe("The physical name for the new column-share."),
        logical: z.string().optional().describe("The logical name for the new column-share."),
    }).describe("The names for the new column-share."),
    columnTypeId: z.number().describe("The column type ID for the new column-share. Available column types can be " +
        "obtained by calling the 'fetch-database' tool's columnTypes array."),
    precision: z.string()
        .refine(validatePositiveNumber, {
            message: "Precision must be empty string or a non-negative integer"
        }).optional().describe("The precision for the new column-share (empty-string to clear, non-negative integer only)."),
    scale: z.string()
        .refine(validatePositiveNumber, {
            message: "Scale must be empty string or a non-negative integer"
        }).optional().describe("The scale for the new column-share (empty-string to clear, non-negative integer only)."),
    unsigned: z.boolean().optional().describe("The unsigned property for the new column-share."),
    isArray: z.boolean().optional().describe("The array type property for the new column-share."),
    description: z.string().optional().describe("The description for the new column-share."),
    checkExpression: z.string().optional().describe(
        "The CHECK constraint expression for the column. Use `${this}` as a placeholder for the column's physical name."
    ),
    characterSet: z.string().optional().describe("The character set for the column-share " +
        "(only applicable to text types and databases that support character set specification)."),
    collate: z.string().optional().describe("The collation for the column-share (only applicable to text types)."),
    optionExpression: z.string().optional().describe("Custom column option expression appended to the column definition."),
} as const;

export const addColumnSchema = z.union([
    z.object({
        columnShareId: z.string().nonempty().describe("The column share ID to base the new column on."),
        ...addingColumnModelSchema
    }).describe("The columns to add to the new table based on an existing column share."),
    z.object({
        columnShare: z.object(addingColumnShareModelSchema).strict()
            .describe("The definition of the new column share to create the new column from scratch."),
        ...addingColumnModelSchema
    }).describe("The columns to add to the table based on a new column share.")
]);

const positionSchema = initPositionSchema("column", z.union([
    z.object({ columnId: z.string().describe("The column ID to add the new column.") }),
    z.object({ columnGroupId: z.string().describe("The column group ID to add the new column.") })
]));

// ==================== find-column ====================

const descriptionFind = `\
Retrieves detailed information about a specific column from the specified ERD document using its columnId.
This tool provides complete column definition including its associated column-share model and override settings.

REQUEST:
- documentId: The unique identifier of the ERD document.
  Can be obtained by calling the 'list-documents' tool.
- columnId: The unique identifier of the column to retrieve.
  Can be obtained from the table's columns array or column definitions.

RESPONSE:
An object containing detailed information about the specified column:
${responseColumnDetail}
`;

const resourceFindColumn = (documentResource: DocumentResource): McpServerRegisterResourceTemplateArgs => {
    return [
        "find-column",
        new ResourceTemplate(uriTemplates.columnDetail, { list: undefined }),
        {
            title: "Find a column of a specified ERD document",
            description: descriptionFind
        },
        initResourceCallbackForFindColumn(documentResource)
    ] as const;
};

const initResourceCallbackForFindColumn = (
    documentResource: DocumentResource
): ReadResourceTemplateCallback => {
    return async (url, variables) => {
        const documentId = variables.documentId as string;
        const columnId = variables.columnId as string;
        const response = findColumnResponse(documentResource, documentId, columnId);

        return initResourceResponse(url, response);
    };
};

const findColumnInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    columnId: z.string().describe("The unique identifier of the column to retrieve.")
};

const mcpFindColumnTool = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof findColumnInputSchema> => {
    return [
        "find-column",
        {
            title: "Find a column of a specified ERD document",
            description: descriptionFind,
            inputSchema: findColumnInputSchema,
            annotations: { readOnlyHint: true }
        },
        initCallbackForFindColumn(documentResource)
    ] as const;
};

const initCallbackForFindColumn = (
    documentResource: DocumentResource
): ToolCallback<typeof findColumnInputSchema> => {
    return async ({ documentId, columnId }) => {
        const response = findColumnResponse(documentResource, documentId, columnId);
        return initToolJsonResponse(response);
    };
};

const findColumnResponse = (
    documentResource: DocumentResource, documentId: string, columnId: string
) => {
    const { erdBudget, erdDocument } = findDocument(documentResource, documentId);

    const column = erdDocument.findColumnModel(columnId);
    if (column == null) {
        const url = new URL(erdBudget.columnUri(columnId));
        throw initResourceNotFound(url);
    }

    return toColumnDetail(erdBudget, column);
};

// ==================== list-column-shares ====================

const descriptionListShares = `\
Retrieves a list of column-shares from the specified ERD document.
Column-shares represent reusable column definitions that can be used across multiple tables.
Supports optional filtering to narrow down the results.

REQUEST:
- documentId: The unique identifier of the ERD document whose column-shares are to be listed.
  Can be obtained by calling the 'list-documents' tool.

REQUEST (filter parameters - all optional):
- filter.columnTypeIds: Filter column-shares with the specified column type IDs (AND condition).
  Example: { "filter": { "columnTypeIds": [123] } }
- filter.columnPhysicalNameContains: Filter column-shares whose physical name contains the specified strings (AND).
- filter.columnLogicalNameContains: Filter column-shares whose logical name contains the specified strings (AND).

RESPONSE:
An array of column-share objects, each containing:
${responseColumnShareSummary}
`;

const listColumnSharesResourceTemplate = uriTemplates.columnShares
    + "{?columnTypeId,columnName.physical.contains,columnName.logical.contains*}";

const resourceListColumnShares = (documentResource: DocumentResource): McpServerRegisterResourceTemplateArgs => {
    return [
        "list-column-shares",
        new ResourceTemplate(listColumnSharesResourceTemplate, { list: undefined }),
        {
            title: "List column shares of a specified ERD document",
            description: descriptionListShares
        },
        initResourceCallbackForListColumnShares(documentResource)
    ] as const;
};

const initResourceCallbackForListColumnShares = (
    documentResource: DocumentResource
): ReadResourceTemplateCallback => {
    return async (url, variables) => {
        const documentId = variables.documentId as string;
        const params: ColumnShareFilterParams = {
            columnTypeIds: searchParameters(url, "columnTypeId"),
            physicalNameContains: searchParameters(url, "columnName.physical.contains"),
            logicalNameContains: searchParameters(url, "columnName.logical.contains")
        };
        const responses = listColumnShareResponses(documentResource, documentId, params);

        return initResourceResponse(url, responses);
    };
};

const listColumnSharesInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    filter: z.object({
        columnTypeIds: z.array(z.number().int()).optional()
            .describe("Filter column-shares with the specified column type IDs (AND condition)."),
        columnPhysicalNameContains: z.array(z.string()).optional()
            .describe("Filter column-shares whose physical name contains the specified strings (AND condition)."),
        columnLogicalNameContains: z.array(z.string()).optional()
            .describe("Filter column-shares whose logical name contains the specified strings (AND condition)."),
    }).optional(),
};

const mcpListColumnSharesTool = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof listColumnSharesInputSchema> => {
    return [
        "list-column-shares",
        {
            title: "List column shares of a specified ERD document",
            description: descriptionListShares,
            inputSchema: listColumnSharesInputSchema,
            annotations: { readOnlyHint: true }
        },
        initCallbackForListColumnShares(documentResource)
    ] as const;
};

const initCallbackForListColumnShares = (
    documentResource: DocumentResource
): ToolCallback<typeof listColumnSharesInputSchema> => {
    return async ({ documentId, filter }) => {
        const params: ColumnShareFilterParams = {
            columnTypeIds: (filter?.columnTypeIds ?? []).map(typeId => typeId.toString()),
            physicalNameContains: filter?.columnPhysicalNameContains ?? [],
            logicalNameContains: filter?.columnLogicalNameContains ?? [],
        };
        const responses = listColumnShareResponses(documentResource, documentId, params);

        return initToolJsonResponse(responses);
    };
};

type ColumnShareFilterParams = {
    columnTypeIds: string[];
    physicalNameContains: string[];
    logicalNameContains: string[];
};

const listColumnShareResponses = (
    documentResource: DocumentResource, documentId: string, params: ColumnShareFilterParams
) => {
    const { erdBudget, erdDocument } = findDocument(documentResource, documentId);
    const database = erdDocument.getDatabase();
    const columnShares = doFilterColumnShares(params, erdDocument);

    return columnShares.map(columnShare => toColumnShareSummary(erdBudget, columnShare, database));
};

const doFilterColumnShares = (params: ColumnShareFilterParams, erdDocument: ErdDocument) => {
    const { columnTypeIds, physicalNameContains, logicalNameContains } = params;

    const storage = erdDocument.getColumnShareModelStorage();

    return storage.getColumnShareModels().filter(columnShare => {
        const matchesColumnType = (columnTypeIds.length === 0)
            || columnTypeIds.some(typeId => (columnShare.columnType.id.toString() === typeId));
        if (matchesColumnType === false) {
            return false;
        }

        const matchesPhysical = (physicalNameContains.length === 0)
            || physicalNameContains.every(filtering => columnShare.physicalName.includes(filtering));
        if (matchesPhysical === false) {
            return false;
        }

        const matchesLogical = (logicalNameContains.length === 0)
            || logicalNameContains.every(filtering => columnShare.logicalName.includes(filtering));
        if (matchesLogical === false) {
            return false;
        }

        return true;
    });
};

// ==================== find-column-share ====================

const descriptionFindShare = `\
Retrieves detailed information about a specific column-share from the specified ERD document using its columnShareId.
This tool provides complete column-share definition including all columns that reference this column-share model.

REQUEST:
- documentId: The unique identifier of the ERD document.
  Can be obtained by calling the 'list-documents' tool.
- columnShareId: The unique identifier of the column-share to retrieve.
  Can be obtained by calling the 'list-column-shares' tool or from a column's columnShare reference.

RESPONSE:
An object containing detailed information about the specified column-share:
${responseColumnShareSummary}
- referencedColumns: An array of column objects that reference this column-share model, each containing:
${indent(responseColumnDetail, 1)}
`;

const resourceFindColumnShare = (documentResource: DocumentResource): McpServerRegisterResourceTemplateArgs => {
    return [
        "find-column-share",
        new ResourceTemplate(uriTemplates.columnShareDetail, { list: undefined }),
        {
            title: "Find a column share of a specified ERD document",
            description: descriptionFindShare
        },
        initResourceCallbackForFindColumnShare(documentResource)
    ] as const;
};

const initResourceCallbackForFindColumnShare = (
    documentResource: DocumentResource
): ReadResourceTemplateCallback => {
    return async (url, variables) => {
        const documentId = variables.documentId as string;
        const columnShareId = variables.columnShareId as string;
        const response = findColumnShareResponse(documentResource, documentId, columnShareId);

        return initResourceResponse(url, response);
    };
};

const findColumnShareInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    columnShareId: z.string().describe("The unique identifier of the column-share to retrieve.")
};

const mcpFindColumnShareTool = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof findColumnShareInputSchema> => {
    return [
        "find-column-share",
        {
            title: "Find a column share of a specified ERD document",
            description: descriptionFindShare,
            inputSchema: findColumnShareInputSchema,
            annotations: { readOnlyHint: true }
        },
        initCallbackForFindColumnShare(documentResource)
    ] as const;
};

const initCallbackForFindColumnShare = (
    documentResource: DocumentResource
): ToolCallback<typeof findColumnShareInputSchema> => {
    return async ({ documentId, columnShareId }) => {
        const response = findColumnShareResponse(documentResource, documentId, columnShareId);
        return initToolJsonResponse(response);
    };
};

const findColumnShareResponse = (
    documentResource: DocumentResource, documentId: string, columnShareId: string
) => {
    const { erdBudget, erdDocument } = findDocument(documentResource, documentId);

    const columnShare = erdDocument.findColumnShareModel(columnShareId);
    if (columnShare == null) {
        const url = new URL(erdBudget.columnShareUri(columnShareId));
        throw initResourceNotFound(url);
    }

    return toColumnShareDetail(erdBudget, columnShare);
};

// ==================== add-columns-to-table ====================

const descriptionAddColumnsToTable = `\
Adds new columns to an existing table in a specified ERD document.
You can add columns by either referencing existing column-shares or creating new column-shares.
Each column can be positioned at a specific location within the table's column list.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- tableId: The unique identifier of the table to add columns to.
  Can be obtained by calling the 'list-tables' tool.
- columns: An array of column specifications. Each column can be defined using one of two approaches:

  APPROACH 1: Reference an existing column-share (recommended for reusing common column definitions):
  - columnShareId: The ID of an existing column-share to base the column on (required).
    Can be obtained by calling the 'list-column-shares' tool.
  - overrideName: (optional) Override the column-share's names:
    - physical: The overridden physical name (empty string to clear override).
    - logical: The overridden logical name.
  - primaryKey: (optional) Boolean indicating if this is a primary key.
  - notNull: (optional) Boolean indicating if this column is NOT NULL.
  - unique: (optional) Boolean indicating if this column has a unique constraint.
  - autoIncrement: (optional) Boolean indicating if auto-increment is enabled.
    Only applicable if the column type supports auto-increment.
  - defaultValue: (optional) The default value for the column.
  - position: The position to add the new column at (required). One of:
    - { type: "start" }: Add at the beginning of the column list.
    - { type: "end" }: Add at the end of the column list.
    - { type: "before", columnId: string }: Add before the specified column.
    - { type: "before", columnGroupId: string }: Add before the specified column group.
    - { type: "after", columnId: string }: Add after the specified column.
    - { type: "after", columnGroupId: string }: Add after the specified column group.
    - { type: "index", index: number }: Add at the specified zero-based index.

  APPROACH 2: Create a new column-share (for unique column definitions):
  - columnShare: Object defining the new column-share properties:
    - columnName: Object containing names:
      - physical: The physical name (required).
        Must start with a letter or underscore, followed by letters, digits, or underscores.
      - logical: (optional) The logical name.
    - columnTypeId: The column type ID (required).
      Must reference an existing column type from the database type definition.
      Available column types can be obtained by calling the 'fetch-database' tool's columnTypes array.
    - precision: (optional) The precision setting (required for types with precision).
    - scale: (optional) The scale setting (required for types with scale).
    - unsigned: (optional) Boolean indicating unsigned property (only for applicable types).
    - isArray: (optional) Boolean indicating array type (only if database supports it).
    - description: (optional) A description of the column-share.
  - overrideName: (optional) Override the column-share's names.
  - primaryKey: (optional) Boolean indicating if this is a primary key.
  - notNull: (optional) Boolean indicating if this column is NOT NULL.
  - unique: (optional) Boolean indicating if this column has a unique constraint.
  - autoIncrement: (optional) Boolean indicating if auto-increment is enabled.
  - defaultValue: (optional) The default value for the column.
  - position: The position to add the new column at (required). Same options as above.

RESPONSE:
A resource link object containing:
- type: "resource_link"
- uri: The URI of the updated table (format: erd-designer://documents/{documentId}/tables/{tableId}).
- name: The physical name of the table.
- mimeType: "application/json"
`;

const mcpAddColumnsToTable = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof addColumnsToTableInputSchema> => {
    return [
        "add-columns-to-table",
        {
            title: "Add new columns to an existing table of a specified ERD document",
            description: descriptionAddColumnsToTable,
            inputSchema: addColumnsToTableInputSchema
        },
        initCallbackForAddColumnsToTable(documentResource)
    ] as const;
};

const addColumnsToTableInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    tableId: z.string().describe("The unique identifier of the table to update."),
    columns: z.array(
        z.object({
            column: addColumnSchema,
            ...positionSchema
        })
    ).describe("The columns to add to the table."),
};

const initCallbackForAddColumnsToTable = (
    documentResource: DocumentResource
): ToolCallback<typeof addColumnsToTableInputSchema> => {
    return async ({ documentId, tableId, columns }) => {
        const { erdBudget, erdDocument: previousDocument, tableView: previousTableView } =
            findDocumentAndTable(documentResource, documentId, tableId);

        const nextColumns = [...previousTableView.tableModel.columnEntries];
        const columnIdToIndexMap = new Map(nextColumns.flatMap((column, index) =>
            (column.modelType === "single") ? [[column.columnModelId, index]] : []));
        const columnGroupIdToIndexMap = new Map(nextColumns.flatMap((column, index) =>
            (column.modelType === "group") ? [[column.columnGroupId, index]] : []));

        const columnIdToIndex = (columnId: string) => columnIdToIndexMap.get(columnId) ?? null;
        const columnGroupIdToIndex = (columnGroupId: string) => columnGroupIdToIndexMap.get(columnGroupId) ?? null;

        const [addingColumns, addingColumnShares] = zipPairs(() =>
            columns.map(columnInfo => {
                const addingPair = buildColumnPair(erdBudget, columnInfo.column);
                const addIndex = ("columnId" in columnInfo.position)
                    ? calculateIndexFromPosition(
                        columnInfo.position, "columnId", columnIdToIndex, nextColumns.length
                    ) : calculateIndexFromPosition(
                        columnInfo.position, "columnGroupId", columnGroupIdToIndex, nextColumns.length
                    );

                const addingColumn = {
                    modelType: "single" as const,
                    columnModelId: addingPair[0].columnModelId
                };
                nextColumns.splice(addIndex, 0, addingColumn);

                return addingPair;
            })
        );

        const updatingColumnModels = previousTableView.tableModel.columnEntries
            .flatMap(column => {
                if (column.modelType !== "single") {
                    return [];
                }

                const columnModel = previousDocument.findColumnModel(column.columnModelId);
                if (columnModel == null) {
                    return [];
                }

                return [columnModel];
            }).concat(addingColumns);

        const updatingTable = new TableViewModel({
            ...previousTableView,
            tableModel: new TableModel({
                ...previousTableView.tableModel,
                columnEntries: nextColumns
            })
        });

        const nextColumnShareStorage = previousDocument.getColumnShareModelStorage()
            .addColumnShare(...addingColumnShares);
        const nextDocument = previousDocument.updateTableViewWithColumns(
            updatingTable, updatingColumnModels, nextColumnShareStorage
        );
        documentResource.notify(documentId, nextDocument);

        return {
            content: [
                {
                    type: "resource_link",
                    uri: erdBudget.tableUri(updatingTable.tableId),
                    name: updatingTable.tableModel.physicalName,
                    mimeType: "application/json"
                }
            ]
        };
    };
};

// ==================== update-column ====================

const descriptionUpdateColumn = `\
Updates an existing column of a specified ERD document.
You can update the column by either referencing an existing column-share or creating a new column-share model.
Additionally, you can override column properties such as names, constraints, and default values.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- columnId: The unique identifier of the column to be updated.
  Can be obtained from the table's columns array or column definitions.
- column: The column update specification with one of the following approaches:

  APPROACH 1: Reference an existing column-share (recommended for reusing common column definitions):
  - columnShareId: The ID of an existing column-share to reference.
    Can be obtained by calling the 'list-column-shares' tool.
  - overrideName: (optional) Override the column-share's names:
    - physical: The overridden physical name (empty string to clear override).
    - logical: The overridden logical name.
  - primaryKey: (optional) Boolean indicating if this is a primary key.
  - notNull: (optional) Boolean indicating if this column is NOT NULL.
  - unique: (optional) Boolean indicating if this column has a unique constraint.
  - autoIncrement: (optional) Boolean indicating if auto-increment is enabled.
  - defaultValue: (optional) The default value for the column.

  APPROACH 2: Create a new column-share (for unique column definitions):
  - columnShare: Object defining the new column-share properties:
    - columnName: Object containing names:
      - physical: The physical name (required).
        Must start with a letter or underscore, followed by letters, digits, or underscores.
      - logical: (optional) The logical name.
    - columnTypeId: The column type ID (required). Must reference an existing column type.
      Available column types can be obtained by calling the 'fetch-database' tool's columnTypes array.
    - precision: (optional) The precision setting (required for types with precision).
    - scale: (optional) The scale setting (required for types with scale).
    - unsigned: (optional) Boolean indicating unsigned property (only for applicable types).
    - isArray: (optional) Boolean indicating array type (only if database supports it).
    - description: (optional) A description of the column-share.
  - overrideName: (optional) Override the column-share's names.
  - primaryKey: (optional) Boolean indicating if this is a primary key.
  - notNull: (optional) Boolean indicating if this column is NOT NULL.
  - unique: (optional) Boolean indicating if this column has a unique constraint.
  - autoIncrement: (optional) Boolean indicating if auto-increment is enabled.
  - defaultValue: (optional) The default value for the column.

  Note: At least one field should be provided to make meaningful changes.

RESPONSE:
A resource link object containing:
- type: "resource_link"
- uri: The URI of the updated column (format: erd-designer://documents/{documentId}/columns/{columnId}).
- name: The effective physical name of the column (considering overrides).
- mimeType: "application/json"
`;

const mcpUpdateColumn = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof updateColumnInputSchema> => {
    return [
        "update-column",
        {
            title: "Update a column of a specified ERD document",
            description: descriptionUpdateColumn,
            inputSchema: updateColumnInputSchema
        },
        initCallbackForUpdatingColumn(documentResource)
    ] as const;
};

const updatingColumnModelSchema = {
    overrideName: z.object({
        physical: z.string()
            .refine(val => ((val === "") || validatePhysicalName(val)), {
                message: "Override physical name must be empty or start with a letter or underscore, followed by letters, digits, or underscores."
            }).optional().describe("The updated physical name for the column."),
        logical: z.string().optional().describe("The updated logical name for the column.")
    }).optional().describe("The updated override names for the column. Empty string not to override."),
    primaryKey: z.boolean().optional().describe("The updated primary key property."),
    notNull: z.boolean().optional().describe("The updated NOT NULL property."),
    unique: z.boolean().optional().describe("The updated unique constraint property."),
    autoIncrement: z.boolean().optional().describe("The updated auto-increment property. "
        + "Only applicable if the column type supports auto-increment or identity."),
    defaultValue: z.string().optional().describe("The updated default value for the column.")
} as const;

const updateColumnInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    columnId: z.string().describe("The unique identifier of the column model to update."),
    column: z.union([
        z.object({
            columnShareId: z.string().optional().describe("The updated column-share ID for the column."),
            ...updatingColumnModelSchema
        }).describe("Update the column by referencing an existing column-share model. "
            + "Specify the column-share ID to reuse and optionally override column properties."),
        z.object({
            columnShare: z.object(addingColumnShareModelSchema)
                .describe("Create a new column-share model with the specified properties. "
                    + "The newly created column-share will be assigned to this column."),
            ...updatingColumnModelSchema
        }).describe("Update the column by creating a new column-share model. "
            + "Define all required column-share properties and optionally override column properties.")
    ]).describe("The column update specification. "
        + "Choose either to reference an existing column-share (with columnShareId) or create a new one (with columnShare).")
} as const;

const initCallbackForUpdatingColumn = (
    documentResource: DocumentResource
): ToolCallback<typeof updateColumnInputSchema> => {
    return async ({ documentId, columnId, column: updatingColumn }) => {
        const { erdBudget, erdDocument: previousDocument } = findDocument(documentResource, documentId);
        const previousColumn = previousDocument.findColumnModel(columnId);
        if (previousColumn == null) {
            const url = new URL(erdBudget.columnUri(columnId));
            throw initResourceNotFound(url);
        }

        if (ColumnModel.isStructColumn(previousColumn)) {
            return updateStructColumn(documentResource, documentId, erdBudget, previousColumn, updatingColumn);
        }

        const previousColumnShare = previousDocument.findColumnShareModel(previousColumn.columnShareModelId) as ColumnShareModel;

        const addingColumnShares = [];
        let nextColumnShareId = previousColumn.columnShareModelId;
        let nextColumnType = previousColumnShare.columnType;
        if (("columnShareId" in updatingColumn) && (updatingColumn.columnShareId != null)) {
            const columnShareId = updatingColumn.columnShareId;
            const columnShare = previousDocument.findColumnShareModel(columnShareId);
            if (columnShare == null) {
                const url = new URL(erdBudget.columnShareUri(columnShareId));
                throw initResourceNotFound(url);
            }

            nextColumnShareId = columnShare.columnShareModelId;
            nextColumnType = columnShare.columnType;
        } else if ("columnShare" in updatingColumn) {
            const nextColumnShare = buildColumnShare(erdBudget, updatingColumn.columnShare);

            nextColumnShareId = nextColumnShare.columnShareModelId;
            nextColumnType = nextColumnShare.columnType;
            addingColumnShares.push(nextColumnShare);
        }

        if ((nextColumnType.withAutoIncrement === false) && (updatingColumn.autoIncrement === true)) {
            throw initInvalidParams(
                `Auto-increment must not be specified for the selected column type : ${nextColumnType.name}`
            );
        }

        const nextColumn = new SimpleColumnModel({
            columnModelId: previousColumn.columnModelId,
            columnShareModelId: nextColumnShareId,
            physicalName: (updatingColumn.overrideName?.physical !== undefined)
                ? updatingColumn.overrideName.physical : previousColumn.physicalName,
            logicalName: (updatingColumn.overrideName?.logical !== undefined)
                ? updatingColumn.overrideName.logical : previousColumn.logicalName,
            primaryKey: (updatingColumn.primaryKey !== undefined)
                ? updatingColumn.primaryKey : previousColumn.primaryKey,
            notNull: (updatingColumn.notNull !== undefined) ? updatingColumn.notNull : previousColumn.notNull,
            unique: (updatingColumn.unique !== undefined) ? updatingColumn.unique : previousColumn.unique,
            autoIncrement: (nextColumnType.withAutoIncrement && (updatingColumn.autoIncrement !== undefined))
                ? updatingColumn.autoIncrement : previousColumn.autoIncrement,
            defaultValue: (updatingColumn.defaultValue !== undefined)
                ? updatingColumn.defaultValue : previousColumn.defaultValue
        });

        const nextDocument = previousDocument.updateColumnModels([nextColumn], addingColumnShares);
        documentResource.notify(documentId, nextDocument);

        const columnShare = nextDocument.findColumnShareModel(nextColumn.columnShareModelId) as ColumnShareModel;
        const overrideNames = overrideColumnName(nextColumn, columnShare);

        return {
            content: [
                {
                    type: "resource_link",
                    uri: erdBudget.columnUri(nextColumn.columnModelId),
                    name: overrideNames.physicalName,
                    mimeType: "application/json"
                }
            ]
        };
    };
};

type UpdatingColumnInput = z.infer<typeof updateColumnInputSchema.column>;

/**
 * struct バリアントの ColumnModel を更新する。
 * struct カラムは columnShare を持たないため、physicalName / logicalName / notNull のみ更新を許可する。
 * columnShare 系パラメータ (columnShareId, columnShare, primaryKey, unique, autoIncrement, defaultValue) が
 * 指定された場合は invalid params エラーを返す。
 */
const updateStructColumn = async (
    documentResource: DocumentResource, documentId: string, erdBudget: DocumentBudget,
    previousColumn: StructColumnModel, updatingColumn: UpdatingColumnInput
): Promise<CallToolResult> => {
    const forbiddenKeys = [
        "columnShareId", "columnShare", "primaryKey", "unique", "autoIncrement", "defaultValue"
    ];
    const specifiedForbiddenKey = forbiddenKeys.find(forbiddenKey =>
        ((updatingColumn as Record<string, unknown>)[forbiddenKey] !== undefined));
    if (specifiedForbiddenKey != null) {
        throw initInvalidParams(
            `Struct column does not support updating column-share properties : ${specifiedForbiddenKey}`
        );
    }

    const nextColumn = new StructColumnModel({
        ...previousColumn,
        physicalName: (updatingColumn.overrideName?.physical !== undefined)
            ? updatingColumn.overrideName.physical : previousColumn.physicalName,
        logicalName: (updatingColumn.overrideName?.logical !== undefined)
            ? updatingColumn.overrideName.logical : previousColumn.logicalName,
        notNull: (updatingColumn.notNull !== undefined) ? updatingColumn.notNull : previousColumn.notNull
    });

    const previousDocument = findDocument(documentResource, documentId).erdDocument;
    const nextDocument = previousDocument.updateColumnModels([nextColumn], []);
    documentResource.notify(documentId, nextDocument);

    return {
        content: [
            {
                type: "resource_link",
                uri: erdBudget.columnUri(nextColumn.columnModelId),
                name: (nextColumn.physicalName !== "") ? nextColumn.physicalName : nextColumn.columnModelId,
                mimeType: "application/json"
            }
        ]
    };
};

// ==================== update-column-share ====================

const descriptionUpdateColumnShare = `\
Updates an existing column-share of a specified ERD document.
You can update the column-share's names, type, precision, scale, unsigned property, array type, and/or description.
All columns that reference this column-share will automatically reflect the changes.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- columnShareId: The unique identifier of the column-share to be updated.
  Can be obtained from the column-shares list resource or from a column's columnShare reference.
- columnShare: An object containing the fields to be updated (all fields are optional):
  - columnName: Object containing names to be updated:
    - physical: The new physical name for the column-share.
      Must start with a letter or underscore, followed by letters, digits, or underscores.
    - logical: The new logical name for the column-share.
  - columnTypeId: The new column type ID. Must reference an existing column type in the database.
    Available column types can be obtained from 'erd-designer://documents/{documentId}/database' resource's columnTypes array.
  - precision: The new precision setting (empty string to clear, non-negative integer only).
    Only applicable if the column type supports precision.
  - scale: The new scale setting (empty string to clear, non-negative integer only).
    Only applicable if the column type supports scale.
  - unsigned: Boolean indicating the new unsigned property.
    Only applicable if the column type supports unsigned.
  - isArray: Boolean indicating if the new array type property.
    Only applicable if the database supports array types.
  - description: The new description for the column-share.

  Note: If no fields are provided, the column-share remains unchanged.
  At least one field should be provided to make meaningful changes.

RESPONSE:
A resource link object containing:
- type: "resource_link"
- uri: The URI of the updated column-share (format: erd-designer://documents/{documentId}/column_shares/{columnShareId}).
- name: The updated physical name of the column-share.
- mimeType: "application/json"
`;

const mcpUpdateColumnShare = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof updateColumnShareInputSchema> => {
    return [
        "update-column-share",
        {
            title: "Update a column share of a specified ERD document",
            description: descriptionUpdateColumnShare,
            inputSchema: updateColumnShareInputSchema
        },
        initCallbackForUpdatingColumnShare(documentResource)
    ] as const;
};

const updateColumnShareInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    columnShareId: z.string().describe("The unique identifier of the column-share model to update."),
    columnShare: z.object({
        columnName: z.object({
            physical: z.string()
                .refine(validatePhysicalName, {
                    message: "Physical name must start with a letter or underscore, followed by letters, digits, or underscores."
                })
                .optional().describe("The updated physical name of the column-share."),
            logical: z.string().optional().describe("The updated logical name of the column-share."),
        }).optional().describe("The updated column-share names."),
        columnTypeId: z.number().optional().describe("The updated column type ID."),
        precision: z.string()
            .refine(validatePositiveNumber, {
                message: "Precision must be empty string or a non-negative integer"
            }).optional().describe("The updated precision (empty-string to clear, non-negative integer only)."),
        scale: z.string()
            .refine(validatePositiveNumber, {
                message: "Scale must be empty string or a non-negative integer"
            }).optional().describe("The updated scale (empty-string to clear, non-negative integer only)."),
        unsigned: z.boolean().optional().describe("The updated unsigned property."),
        isArray: z.boolean().optional().describe("The updated array type property."),
        description: z.string().optional().describe("The updated description of the column-share."),
        checkExpression: z.string().optional().describe(
            "The CHECK constraint expression for the column. Use `${this}` as a placeholder for the column's physical name."
        ),
        characterSet: z.string().optional().describe("The character set for the column-share " +
            "(only applicable to text types and databases that support character set specification)."),
        collate: z.string().optional().describe("The collation for the column-share (only applicable to text types)."),
        optionExpression: z.string().optional().describe("Custom column option expression appended to the column definition."),
    }).describe("The updated column-share model data.")
} as const;

const initCallbackForUpdatingColumnShare = (
    documentResource: DocumentResource
): ToolCallback<typeof updateColumnShareInputSchema> => {
    return async ({ documentId, columnShareId, columnShare: updating }) => {
        const { erdBudget, erdDocument: previousDocument } = findDocument(documentResource, documentId);
        const database = previousDocument.getDatabase();
        const previous = previousDocument.findColumnShareModel(columnShareId);
        if (previous == null) {
            const url = new URL(erdBudget.columnShareUri(columnShareId));
            throw initResourceNotFound(url);
        }

        const nextColumnType = (updating.columnTypeId != null)
            ? previousDocument.databaseSettingModel.findColumnType(updating.columnTypeId)
            : previous.columnType;
        if (nextColumnType == null) {
            // この場合、updating.columnTypeId は null ではないが、防御的に型ガードをかけておく
            const url = new URL(erdBudget.columnTypeUri(updating.columnTypeId || 0));
            throw initResourceNotFound(url);
        }

        if (nextColumnType.withPrecision && (updating.precision == null) && (previous.precision === "")) {
            throw initInvalidParams(`Precision must be specified for the selected column type : ${nextColumnType.name}`);
        }
        if ((nextColumnType.withPrecision === false) && (updating.precision != null)) {
            throw initInvalidParams(`Precision must not be specified for the selected column type : ${nextColumnType.name}`);
        }

        if (nextColumnType.withScale && (updating.scale == null) && (previous.scale === "")) {
            throw initInvalidParams(`Scale must be specified for the selected column type : ${nextColumnType.name}`);
        }
        if ((nextColumnType.withScale === false) && (updating.scale != null)) {
            throw initInvalidParams(`Scale must not be specified for the selected column type : ${nextColumnType.name}`);
        }

        if ((nextColumnType.withUnsigned === false) && (updating.unsigned === true)) {
            throw initInvalidParams(`Unsigned must not be specified for the selected column type : ${nextColumnType.name}`);
        }

        if ((database.supportsArrayType === false) && (updating.isArray === true)) {
            throw initInvalidParams(`Array type is not supported by the database : ${database.name}`);
        }

        if ((nextColumnType.category !== "text") && (updating.collate != null)) {
            throw initInvalidParams(`Collate must not be specified for the selected column type : ${nextColumnType.name}`);
        }

        if (updating.characterSet != null) {
            if (nextColumnType.category !== "text") {
                throw initInvalidParams(
                    `Character set must not be specified for the selected column type : ${nextColumnType.name}`
                );
            }
            if (database.editableCharacterSet === false) {
                throw initInvalidParams(`Character set is not supported by the database : ${database.name}`);
            }
        }

        const nextPhysicalName = updating.columnName?.physical ?? previous.physicalName;
        const updatingLogicalName = updating.columnName?.logical ?? previous.logicalName;
        const nextLogicalName = resolveLogicalName(nextPhysicalName, updatingLogicalName);

        const nextColumnShare = new ColumnShareModel({
            ...previous,
            physicalName: nextPhysicalName,
            logicalName: nextLogicalName,
            columnType: nextColumnType,
            ...(nextColumnType.withPrecision && { precision: updating.precision ?? previous.precision }),
            ...(nextColumnType.withScale && { scale: updating.scale ?? previous.scale }),
            ...(nextColumnType.withUnsigned && { unsigned: updating.unsigned ?? previous.unsigned }),
            ...(database.supportsArrayType && { isArray: updating.isArray ?? previous.isArray }),
            description: updating.description ?? previous.description,
            checkExpression: updating.checkExpression ?? previous.checkExpression,
            ...((nextColumnType.category === "text") && { collate: updating.collate ?? previous.collate }),
            ...((nextColumnType.category === "text") && database.editableCharacterSet && {
                characterSet: updating.characterSet ?? previous.characterSet(database)
            }),
            optionExpression: updating.optionExpression ?? previous.optionExpression,
        });

        const nextDocument = previousDocument.updateColumnModels([], [nextColumnShare]);

        documentResource.notify(documentId, nextDocument);

        return {
            content: [
                {
                    type: "resource_link",
                    uri: erdBudget.columnShareUri(columnShareId),
                    name: nextColumnShare.physicalName,
                    mimeType: "application/json"
                }
            ]
        };
    };
};

// ==================== reorder-columns-in-table ====================

const descriptionReorderColumnsInTable = `\
Reorders columns and column groups within an existing table in a specified ERD document.
You can move one or more columns or column groups to new positions within the table's column list.
Each reorder operation is processed sequentially, so later operations can reference positions
that were affected by earlier operations in the same request.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- tableId: The unique identifier of the table to reorder columns in.
  Can be obtained by calling the 'list-tables' tool.
- reorders: An array of reorder operations. Each operation moves a single column or column group.
  Each reorder entry can be one of the following:

  OPTION 1: Move a column
  - columnId: The unique identifier of the column to move (required).
    Can be obtained from the table's columns array.
  - position: The target position to move the column to (required). One of:
    - { type: "start" }: Move to the beginning of the column list.
    - { type: "end" }: Move to the end of the column list.
    - { type: "before", columnId: string }: Move before the specified column.
    - { type: "before", columnGroupId: string }: Move before the specified column group.
    - { type: "after", columnId: string }: Move after the specified column.
    - { type: "after", columnGroupId: string }: Move after the specified column group.
    - { type: "index", index: number }: Move to the specified zero-based index.

  OPTION 2: Move a column group
  - columnGroupId: The unique identifier of the column group to move (required).
    Can be obtained from the table's columns array.
  - position: The target position to move the column group to (required). Same options as above.

  OPTION 3: Move a struct column share entry
  - structColumnShareModelId: The unique identifier of the struct column share entry to move (required).
    Can be obtained from the table's columns array or columnDefinitions array.
  - position: The target position to move the struct column share entry to (required). Same options as above.

IMPORTANT NOTES:
- Reorder operations are processed in the order they appear in the array.
- Each operation uses the column list state after all previous operations have been applied.
- Moving a column or column group to its current position has no effect.
- Invalid column IDs or column group IDs will result in an error.

RESPONSE:
A resource link object containing:
- type: "resource_link"
- uri: The URI of the updated table (format: erd-designer://documents/{documentId}/tables/{tableId}).
- name: The physical name of the table.
- mimeType: "application/json"
`;

const mcpReorderColumnsInTable = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof reorderColumnsInTableInputSchema> => {
    return [
        "reorder-columns-in-table",
        {
            title: "Reorder columns in a specified table in an ERD document",
            description: descriptionReorderColumnsInTable,
            inputSchema: reorderColumnsInTableInputSchema
        },
        initReorderColumnsInTable(documentResource)
    ] as const;
};

const reorderColumnsInTableInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    tableId: z.string().describe("The unique identifier of the table to update."),
    reorders: z.array(z.union([
        z.object({
            columnId: z.string().describe("The unique identifier of the column to place at this position."),
            ...positionSchema
        }).describe("Place an existing column at this position."),
        z.object({
            columnGroupId: z.string().describe("The unique identifier of the column group to place at this position."),
            ...positionSchema
        }).describe("Place an existing column group at this position."),
        z.object({
            structColumnShareModelId: z.string().describe("The unique identifier of the struct column share entry to place at this position."),
            ...positionSchema
        }).describe("Place an existing struct column share entry at this position.")
    ])).describe("An array defining the new order of columns, column groups, and struct column share entries in the table.")
};

const initReorderColumnsInTable = (
    documentResource: DocumentResource
): ToolCallback<typeof reorderColumnsInTableInputSchema> => {
    return async ({ documentId, tableId, reorders }) => {
        const { erdBudget, erdDocument: previousDocument, tableView: previousTableView } =
            findDocumentAndTable(documentResource, documentId, tableId);

        const nextColumns = [...previousTableView.tableModel.columnEntries];

        reorders.forEach(reorder => {
            // 移動するカラム/カラムグループの現在位置を特定して削除
            let currentIndex: number;
            if ("columnId" in reorder) {
                currentIndex = nextColumns.findIndex(column =>
                    (column.modelType === "single") && (column.columnModelId === reorder.columnId));
                if (currentIndex === -1) {
                    throw initInvalidParams(`Column to reorder not found: ${reorder.columnId}`);
                }
            } else if ("columnGroupId" in reorder) {
                currentIndex = nextColumns.findIndex(column =>
                    (column.modelType === "group") && (column.columnGroupId === reorder.columnGroupId));
                if (currentIndex === -1) {
                    throw initInvalidParams(`Column group to reorder not found: ${reorder.columnGroupId}`);
                }
            } else if ("structColumnShareModelId" in reorder) {
                currentIndex = nextColumns.findIndex(column => {
                    if (column.modelType !== "single") {
                        return false;
                    }
                    const columnModel = previousDocument.findColumnModel(column.columnModelId);
                    return (columnModel != null) && (columnModel.entityType === "struct")
                        && (columnModel.structShareModelId === reorder.structColumnShareModelId);
                });
                if (currentIndex === -1) {
                    throw initInvalidParams(`Struct column share entry to reorder not found: ${reorder.structColumnShareModelId}`);
                }
            } else {
                throw initInvalidParams("Invalid reorder entry: missing columnId, columnGroupId, or structColumnShareModelId");
            }

            // 移動先のインデックスを計算
            let moveToIndex: number;
            if ("columnId" in reorder.position) {
                const columnIdToIndex = (columnId: string) => nextColumns
                    .findIndex(column => (column.modelType === "single") && (column.columnModelId === columnId));
                moveToIndex = calculateIndexFromPosition(
                    reorder.position, "columnId", columnIdToIndex, nextColumns.length);
            } else {
                const columnGroupIdToIndex = (columnGroupId: string) => nextColumns
                    .findIndex(column => (column.modelType === "group") && (column.columnGroupId === columnGroupId));
                moveToIndex = calculateIndexFromPosition(
                    reorder.position, "columnGroupId", columnGroupIdToIndex, nextColumns.length);
            }

            const movingColumn = nextColumns[currentIndex];
            nextColumns.splice(currentIndex, 1);
            const adjustedIndex = (moveToIndex > currentIndex) ? moveToIndex - 1 : moveToIndex;
            nextColumns.splice(adjustedIndex, 0, movingColumn);
        });

        const updatingTable = new TableViewModel({
            ...previousTableView,
            tableModel: new TableModel({
                ...previousTableView.tableModel,
                columnEntries: nextColumns
            })
        });

        const nextDocument = previousDocument.updateTableMeta(updatingTable);
        documentResource.notify(documentId, nextDocument);

        return {
            content: [
                {
                    type: "resource_link",
                    uri: erdBudget.tableUri(updatingTable.tableId),
                    name: updatingTable.tableModel.physicalName,
                    mimeType: "application/json"
                }
            ]
        };
    };
};

// ==================== remove-columns-from-table ====================

const descriptionRemoveColumnsFromTable = `\
Removes specified columns from an existing table in a specified ERD document.
You can remove one or more columns by providing their column IDs.
The column-share models associated with the removed columns will remain in the document for potential reuse.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- tableId: The unique identifier of the table to remove columns from.
  Can be obtained by calling the 'list-tables' tool.
- columnIds: An array of column IDs to be removed from the table.
  Each column ID can be obtained from the table's columns array or column definitions.
  Note: If a column ID does not exist in the table, it will be silently ignored.

IMPORTANT NOTES:
- Removing a column does not delete the associated column-share model.
  The column-share can still be used by other columns or for creating new columns.
- Removed columns are also taken out of the table's unique constraints and table indices.
- Relations are updated automatically:
  - A relation is deleted when one of its foreign key columns (child side) is removed,
    because the remaining pairs would reference only part of the parent key.
  - Removing a primary key column removes the matching pairs from the relations in the child tables,
    and a relation left with no column pairs is deleted.

RESPONSE:
A resource link object containing:
- type: "resource_link"
- uri: The URI of the updated table (format: erd-designer://documents/{documentId}/tables/{tableId}).
- name: The physical name of the table.
- mimeType: "application/json"
`;

const mcpRemoveColumnsFromTable = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof removeColumnsFromTableInputSchema> => {
    return [
        "remove-columns-from-table",
        {
            title: "Remove columns from a specified table in an ERD document",
            description: descriptionRemoveColumnsFromTable,
            inputSchema: removeColumnsFromTableInputSchema
        },
        initCallbackForRemoveColumnsFromTable(documentResource)
    ] as const;
};

const removeColumnsFromTableInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    tableId: z.string().describe("The unique identifier of the table to update."),
    columnIds: z.array(z.string())
        .describe("An array of unique identifiers of the columns to be removed from the table.")
};

const initCallbackForRemoveColumnsFromTable = (
    documentResource: DocumentResource
): ToolCallback<typeof removeColumnsFromTableInputSchema> => {
    return async ({ documentId, tableId, columnIds }) => {
        const { erdBudget, erdDocument: previousDocument, tableView: previousTableView } =
            findDocumentAndTable(documentResource, documentId, tableId);

        const deletingColumnIds = new Set(columnIds);
        const nextColumns = previousTableView.tableModel.columnEntries
            .filter(column => {
                if (column.modelType !== "single") {
                    return true;
                }

                return deletingColumnIds.has(column.columnModelId) === false;
            });

        const updatingColumnModels = nextColumns.flatMap(column => {
            if (column.modelType !== "single") {
                return [];
            }

            const previousColumn = previousDocument.findColumnModel(column.columnModelId);
            if (previousColumn == null) {
                return [];
            }

            return [previousColumn];
        });

        const updatingTable = new TableViewModel({
            ...previousTableView,
            tableModel: new TableModel({
                ...previousTableView.tableModel,
                columnEntries: nextColumns
            })
        });

        const nextDocument = previousDocument.updateTableViewWithColumns(updatingTable, updatingColumnModels);
        documentResource.notify(documentId, nextDocument);

        return {
            content: [
                {
                    type: "resource_link",
                    uri: erdBudget.tableUri(updatingTable.tableId),
                    name: updatingTable.tableModel.physicalName,
                    mimeType: "application/json"
                }
            ]
        }
    };
};

// ==================== shared helpers ====================

export const buildAddingColumnPairs = (erdBudget: DocumentBudget, columns: z.infer<typeof addColumnSchema>[]) => {
    return zipPairs(() =>
        columns.map(column => buildColumnPair(erdBudget, column))
    );
};

const zipPairs = (initPairs: () => (readonly [ColumnModel, ColumnShareModel | null])[]) => {
    const addingPairs = initPairs();

    return addingPairs.reduce<[ColumnModel[], ColumnShareModel[]]>(
        (previous, [column, columnShare]) => {
            previous[0].push(column);
            if (columnShare != null) {
                previous[1].push(columnShare);
            }

            return previous;
        }, [[], []]
    );
};

const buildColumnPair = (
    erdBudget: DocumentBudget, addingColumn: z.infer<typeof addColumnSchema>
) => {
    let columnShare: ColumnShareModel;
    if ("columnShareId" in addingColumn) {
        const erdDocument = erdBudget.erdDocument;
        const existedColumnShare = erdDocument.findColumnShareModel(addingColumn.columnShareId);
        if (existedColumnShare == null) {
            const url = new URL(erdBudget.columnShareUri(addingColumn.columnShareId));
            throw initResourceNotFound(url);
        }

        columnShare = existedColumnShare;
    } else if ("columnShare" in addingColumn) {
        columnShare = buildColumnShare(erdBudget, addingColumn.columnShare);
    } else {
        throw initInvalidParams("Either columnShareId or columnShare must be provided.");
    }

    if ((columnShare.columnType.withAutoIncrement === false) && (addingColumn.autoIncrement === true)) {
        throw initInvalidParams(
            `Auto-increment must not be specified for the selected column type : ${columnShare.columnType.name}`
        );
    }

    const column = new SimpleColumnModel({
        columnShareModelId: columnShare.columnShareModelId,
        physicalName: addingColumn.overrideName?.physical || "",
        logicalName: addingColumn.overrideName?.logical || "",
        primaryKey: addingColumn.primaryKey || false,
        notNull: addingColumn.notNull || false,
        unique: addingColumn.unique || false,
        autoIncrement: addingColumn.autoIncrement || false,
        defaultValue: addingColumn.defaultValue || ""
    });

    return [column, ("columnShare" in addingColumn) ? columnShare : null] as const;
};

const buildColumnShare = (
    erdBudget: DocumentBudget, input: z.infer<z.ZodObject<typeof addingColumnShareModelSchema>>
) => {
    const erdDocument = erdBudget.erdDocument;
    const database = erdDocument.getDatabase();

    const columnType = erdDocument.databaseSettingModel.findColumnType(input.columnTypeId);
    if (columnType == null) {
        const url = new URL(erdBudget.columnTypeUri(input.columnTypeId));
        throw initResourceNotFound(url);
    }

    const physicalName = input.columnName.physical;
    const logicalName = resolveLogicalName(physicalName, input.columnName.logical ?? "");

    if (columnType.withPrecision && (input.precision == null)) {
        throw initInvalidParams(`Precision must be specified for the selected column type : ${columnType.name}`);
    }
    if ((columnType.withPrecision === false) && (input.precision != null)) {
        throw initInvalidParams(`Precision must not be specified for the selected column type : ${columnType.name}`);
    }

    if (columnType.withScale && (input.scale == null)) {
        throw initInvalidParams(`Scale must be specified for the selected column type : ${columnType.name}`);
    }
    if ((columnType.withScale === false) && (input.scale != null)) {
        throw initInvalidParams(`Scale must not be specified for the selected column type : ${columnType.name}`);
    }

    if ((columnType.withUnsigned === false) && (input.unsigned === true)) {
        throw initInvalidParams(`Unsigned must not be specified for the selected column type : ${columnType.name}`);
    }

    if ((database.supportsArrayType === false) && (input.isArray === true)) {
        throw initInvalidParams(`Array type is not supported by the database : ${database.name}`);
    }

    if ((columnType.category !== "text") && (input.collate != null)) {
        throw initInvalidParams(`Collate must not be specified for the selected column type : ${columnType.name}`);
    }

    if (input.characterSet != null) {
        if (columnType.category !== "text") {
            throw initInvalidParams(`Character set must not be specified for the selected column type : ${columnType.name}`);
        }
        if (database.editableCharacterSet === false) {
            throw initInvalidParams(`Character set is not supported by the database : ${database.name}`);
        }
    }

    return new ColumnShareModel({
        columnShareModelId: uuidV4(),
        physicalName,
        logicalName,
        columnType,
        precision: input.precision,
        scale: input.scale,
        unsigned: input.unsigned,
        isArray: input.isArray,
        description: input.description,
        checkExpression: input.checkExpression,
        ...((columnType.category === "text") && { collate: input.collate }),
        ...((columnType.category === "text") && database.editableCharacterSet && { characterSet: input.characterSet }),
        optionExpression: input.optionExpression,
    });
};

const toStructColumnDetail = (erdBudget: DocumentBudget, column: StructColumnModel) => {
    const erdDocument = erdBudget.erdDocument;
    const structModel = erdDocument.findStructColumnShareModel(column.structShareModelId);
    const overrideNames = (structModel != null)
        ? overrideColumnName(column, structModel)
        : { physicalName: column.physicalName, logicalName: column.logicalName };

    return {
        uri: erdBudget.columnUri(column.columnModelId),
        columnId: column.columnModelId,
        entityType: "struct" as const,
        structColumnShare: {
            uri: erdBudget.structColumnShareUri(column.structShareModelId),
            structColumnShareModelId: column.structShareModelId
        },
        physicalName: overrideNames.physicalName,
        logicalName: overrideNames.logicalName,
        notNull: column.notNull
    };
};

const toColumnDetail = (erdBudget: DocumentBudget, column: ColumnModel) => {
    if (column.entityType === "struct") {
        return toStructColumnDetail(erdBudget, column);
    }

    const overrideName = ((column.physicalName !== "") || (column.logicalName !== ""))
        ? {
            ...((column.physicalName !== "") && { physical: column.physicalName }),
            ...((column.logicalName !== "") && { logical: column.logicalName })
        } : null;

    return {
        uri: erdBudget.columnUri(column.columnModelId),
        columnId: column.columnModelId,
        columnShare: {
            uri: erdBudget.columnShareUri(column.columnShareModelId),
            columnShareId: column.columnShareModelId,
        },
        overrideName: overrideName,
        primaryKey: column.primaryKey,
        notNull: column.notNull,
        unique: column.unique,
        autoIncrement: column.autoIncrement,
        defaultValue: column.defaultValue
    };
};

const toColumnShareSummary = (erdBudget: DocumentBudget, columnShare: ColumnShareModel, database: Database) => {
    const columnType = columnShare.columnType;

    return {
        uri: erdBudget.columnShareUri(columnShare.columnShareModelId),
        columnShareId: columnShare.columnShareModelId,
        columnName: {
            physical: columnShare.physicalName,
            logical: columnShare.logicalName
        },
        columnType: {
            uri: erdBudget.columnTypeUri(columnType.id),
            columnTypeId: columnType.id,
            columnTypeName: columnType.name,
            baseExpression: columnType.specifiedType({
                precision: columnShare.precision,
                scale: columnShare.scale,
                isArray: columnShare.isArray,
                inChildRelation: false
            }),
            inChildExpression: columnType.specifiedType({
                precision: columnShare.precision,
                scale: columnShare.scale,
                isArray: columnShare.isArray,
                inChildRelation: true
            }),
        },
        ...(columnType.withPrecision && { precision: columnShare.precision }),
        ...(columnType.withScale && { scale: columnShare.scale }),
        ...(columnType.withUnsigned && { unsigned: columnShare.unsigned }),
        ...(database.supportsArrayType && { isArray: columnShare.isArray }),
        description: columnShare.description,
        ...(columnShare.checkExpression && { checkExpression: columnShare.checkExpression }),
        ...(columnShare.characterSet(database) && { characterSet: columnShare.characterSet(database) }),
        ...(columnShare.collate && { collate: columnShare.collate }),
        ...(columnShare.optionExpression && { optionExpression: columnShare.optionExpression }),
    };
};

const toColumnShareDetail = (erdBudget: DocumentBudget, columnShare: ColumnShareModel) => {
    const erdDocument = erdBudget.erdDocument;
    const database = erdDocument.getDatabase();
    const columns = erdDocument.fetchReferencedColumnModelsForShareModel(columnShare.columnShareModelId);

    const summary = toColumnShareSummary(erdBudget, columnShare, database);
    const referencedColumns = columns.map(column => toColumnDetail(erdBudget, column));

    return {
        ...summary,
        referencedColumns
    };
};
