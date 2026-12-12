import { ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import z from "zod";

import { DocumentResource } from "~/agent-tools/DocumentResource";
import {
    DESCRIPTION_DOCUMENT_ID, findDocument, initInvalidParams, initResourceNotFound,
    initToolJsonResponse, McpRegisterConfig, McpServerRegisterToolArgs
} from "~/agent-tools/tools/support";
import TableDdlTemplateModel from "~/models/TableDdlTemplateModel";

export const mcpRegisterTableDdlTemplate = (documentResource: DocumentResource): McpRegisterConfig => {
    return {
        resources: [],
        resourceTemplates: [],
        tools: [
            mcpListDdlTemplates(documentResource),
            mcpAddDdlTemplate(documentResource),
            mcpUpdateDdlTemplate(documentResource),
            mcpDeleteDdlTemplate(documentResource),
            mcpMoveDdlTemplate(documentResource)
        ] as McpServerRegisterToolArgs[]
    };
};

const descriptionConcept = `\
A DDL template defines extra DDL that export-ddl emits for every matching table
(for example, a trigger that maintains an updated_at column).
- tableNamePattern / columnNamePattern: optional regular expressions (the whole name must match; write \`.*foo.*\` for a partial match).
  tableNamePattern is tested against the physical table name.
  columnNamePattern requires the table to have at least one column whose physical name matches.
  Both empty = every table. Both set = both must match (AND). An empty string means "not specified".
- prologue: SQL emitted once per template, only when at least one table matches.
  Placeholders are NOT substituted in the prologue.
- tableQuery: SQL emitted once per matching table. Placeholders:
  - \${table}: the table reference as used by CREATE TABLE (schema-qualified, quoted if needed).
  - \${simpleTable}: the physical table name only (no schema, never quoted).
    Use it to build identifiers such as trg_\${simpleTable}_updated_at.
  - \${schema}: the schema name (quoted if needed); empty string when the table has no schema. migrate-ddl uses the database's default schema instead, as it does for CREATE TABLE.
  - \${column}: the first column matched by columnNamePattern (quoted if needed).
    Only substituted when columnNamePattern is set.
  Unknown placeholders are left unchanged.
- Templates are emitted by export-ddl in list order, between the foreign keys and the comments.
  The 'withTableTemplate' option of export-ddl switches the output on and off (default: on).
- A disabled template (enabled = false) is kept but not emitted.
`;

const templateFieldsDescription = {
    name: "The name of the template. It is emitted as a '-- <name>' comment line before the template's SQL.",
    enabled: "Whether export-ddl emits this template.",
    tableNamePattern: "Regular expression tested against the physical table name; the whole name must match. "
        + "Empty string = not specified.",
    columnNamePattern: "Regular expression requiring the table to have a column whose whole "
        + "physical name matches. Empty string = not specified.",
    prologue: "SQL emitted once per template when at least one table matches. "
        + "Placeholders are not substituted.",
    tableQuery: "SQL emitted for every matching table. Placeholders: ${table}, ${simpleTable}, ${schema}, "
        + "${column} (only when columnNamePattern is set). Unknown placeholders are left unchanged."
} as const;

const templateIdSchema = z.string()
    .describe("The unique identifier of the template. Can be obtained by calling the 'list-ddl-templates' tool.");

// ==================== list-ddl-templates ====================

const descriptionList = `\
Retrieves all DDL templates of a specified ERD document, in output order.
${descriptionConcept}
REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}

RESPONSE:
An array of template objects in output order, each containing:
templateId, name, enabled, tableNamePattern, columnNamePattern, prologue, tableQuery.
`;

const listInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID)
};

const mcpListDdlTemplates = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof listInputSchema> => {
    return [
        "list-ddl-templates",
        {
            title: "List DDL templates of a specified ERD document",
            description: descriptionList,
            inputSchema: listInputSchema,
            annotations: { readOnlyHint: true }
        },
        initCallbackForList(documentResource)
    ] as const;
};

const initCallbackForList = (documentResource: DocumentResource): ToolCallback<typeof listInputSchema> => {
    return async ({ documentId }) => {
        const { erdDocument } = findDocument(documentResource, documentId);
        const templates = erdDocument.erdSettingModel.tableDdlTemplates;
        const responses = templates.map(template => toDetail(template));

        return initToolJsonResponse(responses);
    };
};

// ==================== add-ddl-template ====================

const descriptionAdd = `\
Adds a new DDL template at the end of the template list of a specified ERD document.
A new templateId is generated automatically.
${descriptionConcept}
REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- name: The template name (required). Leading and trailing whitespace is removed; it must not be empty after that.
- enabled: Optional, defaults to true.
- tableNamePattern, columnNamePattern, prologue, tableQuery: Optional, default to empty string.
  An invalid regular expression is rejected with an error.

RESPONSE:
The created template object (templateId, name, enabled, tableNamePattern, columnNamePattern, prologue, tableQuery).
`;

const addInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    name: z.string().trim().min(1).describe(templateFieldsDescription.name),
    enabled: z.boolean().optional().describe(templateFieldsDescription.enabled + " Defaults to true."),
    tableNamePattern: z.string().optional().describe(templateFieldsDescription.tableNamePattern),
    columnNamePattern: z.string().optional().describe(templateFieldsDescription.columnNamePattern),
    prologue: z.string().optional().describe(templateFieldsDescription.prologue),
    tableQuery: z.string().optional().describe(templateFieldsDescription.tableQuery)
} as const;

const mcpAddDdlTemplate = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof addInputSchema> => {
    return [
        "add-ddl-template",
        {
            title: "Add a DDL template",
            description: descriptionAdd,
            inputSchema: addInputSchema
        },
        initCallbackForAdd(documentResource)
    ] as const;
};

const initCallbackForAdd = (documentResource: DocumentResource): ToolCallback<typeof addInputSchema> => {
    return async ({ documentId, ...creating }) => {
        const { erdDocument: previousDocument } = findDocument(documentResource, documentId);
        const previousSetting = previousDocument.erdSettingModel;

        validatePatterns(creating.tableNamePattern, creating.columnNamePattern);

        const newTemplate = TableDdlTemplateModel.create(creating);
        const nextTemplates = [...previousSetting.tableDdlTemplates, newTemplate];
        const nextSetting = previousSetting.update({ tableDdlTemplates: nextTemplates });
        const nextDocument = previousDocument.updateErdSetting(nextSetting);

        documentResource.notify(documentId, nextDocument);

        return initToolJsonResponse(toDetail(newTemplate));
    };
};

// ==================== update-ddl-template ====================

const descriptionUpdate = `\
Updates an existing DDL template of a specified ERD document (partial update).
Only the specified fields are changed; omitted fields keep their values.
To clear a text field, pass an empty string.
${descriptionConcept}
REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- templateId: The template to update.
- name, enabled, tableNamePattern, columnNamePattern, prologue, tableQuery: All optional.
  name is trimmed and must not be empty.
  An invalid regular expression is rejected with an error.

RESPONSE:
The updated template object.
`;

const updateInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    templateId: templateIdSchema,
    name: z.string().trim().min(1).optional().describe(templateFieldsDescription.name),
    enabled: z.boolean().optional().describe(templateFieldsDescription.enabled),
    tableNamePattern: z.string().optional().describe(templateFieldsDescription.tableNamePattern),
    columnNamePattern: z.string().optional().describe(templateFieldsDescription.columnNamePattern),
    prologue: z.string().optional().describe(templateFieldsDescription.prologue),
    tableQuery: z.string().optional().describe(templateFieldsDescription.tableQuery)
} as const;

const mcpUpdateDdlTemplate = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof updateInputSchema> => {
    return [
        "update-ddl-template",
        {
            title: "Update a DDL template",
            description: descriptionUpdate,
            inputSchema: updateInputSchema
        },
        initCallbackForUpdate(documentResource)
    ] as const;
};

const initCallbackForUpdate = (documentResource: DocumentResource): ToolCallback<typeof updateInputSchema> => {
    return async ({ documentId, templateId, ...updating }) => {
        const { erdDocument: previousDocument } = findDocument(documentResource, documentId);
        const previousSetting = previousDocument.erdSettingModel;

        const previousTemplate = requireTemplate(previousSetting.tableDdlTemplates, documentId, templateId);
        validatePatterns(updating.tableNamePattern, updating.columnNamePattern);

        const nextTemplate = previousTemplate.update(updating);
        const nextTemplates = previousSetting.tableDdlTemplates
            .map(template => (template.templateId === templateId) ? nextTemplate : template);
        const nextSetting = previousSetting.update({ tableDdlTemplates: nextTemplates });
        const nextDocument = previousDocument.updateErdSetting(nextSetting);

        documentResource.notify(documentId, nextDocument);

        return initToolJsonResponse(toDetail(nextTemplate));
    };
};

// ==================== delete-ddl-template ====================

const descriptionDelete = `\
Deletes a DDL template of a specified ERD document.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- templateId: The template to delete. Can be obtained by calling the 'list-ddl-templates' tool.

RESPONSE:
A text message confirming the deletion. An unknown templateId is reported as an error.
`;

const deleteInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    templateId: templateIdSchema
} as const;

const mcpDeleteDdlTemplate = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof deleteInputSchema> => {
    return [
        "delete-ddl-template",
        {
            title: "Delete a DDL template",
            description: descriptionDelete,
            inputSchema: deleteInputSchema
        },
        initCallbackForDelete(documentResource)
    ] as const;
};

const initCallbackForDelete = (documentResource: DocumentResource): ToolCallback<typeof deleteInputSchema> => {
    return async ({ documentId, templateId }) => {
        const { erdDocument: previousDocument } = findDocument(documentResource, documentId);
        const previousSetting = previousDocument.erdSettingModel;

        const previousTemplate = requireTemplate(previousSetting.tableDdlTemplates, documentId, templateId);

        const nextTemplates = previousSetting.tableDdlTemplates
            .filter(template => (template.templateId !== templateId));
        const nextSetting = previousSetting.update({ tableDdlTemplates: nextTemplates });
        const nextDocument = previousDocument.updateErdSetting(nextSetting);

        documentResource.notify(documentId, nextDocument);

        return {
            content: [
                { type: "text" as const, text: `The DDL template '${previousTemplate.name}' has been deleted.` }
            ]
        };
    };
};

// ==================== move-ddl-template ====================

const descriptionMove = `\
Moves a DDL template to another position in the template list of a specified ERD document.
The list order is the output order of export-ddl.

REQUEST:
- documentId: ${DESCRIPTION_DOCUMENT_ID}
- templateId: The template to move.
- toIndex: The zero-based position the template occupies in the list after the move.
  Must be between 0 and (number of templates - 1); otherwise an error is returned.

RESPONSE:
The templates in the new order (same shape as 'list-ddl-templates').
`;

const moveInputSchema = {
    documentId: z.string().describe(DESCRIPTION_DOCUMENT_ID),
    templateId: templateIdSchema,
    toIndex: z.number().int()
        .describe("The zero-based position of the template in the final list (0 to count - 1).")
} as const;

const mcpMoveDdlTemplate = (
    documentResource: DocumentResource
): McpServerRegisterToolArgs<typeof moveInputSchema> => {
    return [
        "move-ddl-template",
        {
            title: "Move a DDL template",
            description: descriptionMove,
            inputSchema: moveInputSchema
        },
        initCallbackForMove(documentResource)
    ] as const;
};

const initCallbackForMove = (documentResource: DocumentResource): ToolCallback<typeof moveInputSchema> => {
    return async ({ documentId, templateId, toIndex }) => {
        const { erdDocument: previousDocument } = findDocument(documentResource, documentId);
        const previousSetting = previousDocument.erdSettingModel;
        const previousTemplates = previousSetting.tableDdlTemplates;

        const movingTemplate = requireTemplate(previousTemplates, documentId, templateId);
        if ((toIndex < 0) || (toIndex >= previousTemplates.length)) {
            throw initInvalidParams(
                `toIndex is out of range: ${toIndex} (valid range: 0 to ${previousTemplates.length - 1})`);
        }

        const remainingTemplates = previousTemplates.filter(template => (template.templateId !== templateId));
        const nextTemplates = [
            ...remainingTemplates.slice(0, toIndex),
            movingTemplate,
            ...remainingTemplates.slice(toIndex)
        ];
        const nextSetting = previousSetting.update({ tableDdlTemplates: nextTemplates });
        const nextDocument = previousDocument.updateErdSetting(nextSetting);

        documentResource.notify(documentId, nextDocument);

        const responses = nextTemplates.map(template => toDetail(template));
        return initToolJsonResponse(responses);
    };
};

// ==================== shared helpers ====================

const requireTemplate = (
    templates: readonly TableDdlTemplateModel[], documentId: string, templateId: string
): TableDdlTemplateModel => {
    const found = templates.find(template => (template.templateId === templateId));
    if (found == null) {
        const url = new URL(`erd-designer://documents/${documentId}/ddl_templates/${templateId}`);
        throw initResourceNotFound(url, `DDL template not found: ${templateId}`);
    }

    return found;
};

const validatePatterns = (tableNamePattern: string | undefined, columnNamePattern: string | undefined): void => {
    validatePattern("tableNamePattern", tableNamePattern);
    validatePattern("columnNamePattern", columnNamePattern);
};

const validatePattern = (fieldName: string, pattern: string | undefined): void => {
    if (pattern == null) {
        return;
    }

    const compilation = TableDdlTemplateModel.compilePattern(pattern);
    if (compilation.status === "invalid") {
        throw initInvalidParams(`Invalid regular expression in ${fieldName}: ${compilation.message}`);
    }
};

const toDetail = (template: TableDdlTemplateModel) => {
    return {
        templateId: template.templateId,
        name: template.name,
        enabled: template.enabled,
        tableNamePattern: template.tableNamePattern,
        columnNamePattern: template.columnNamePattern,
        prologue: template.prologue,
        tableQuery: template.tableQuery
    };
};
