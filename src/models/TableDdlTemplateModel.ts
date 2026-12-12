import { v4 as uuidV4 } from 'uuid';

import { requireProperty } from "~/models/util";

/**
 * Result of compiling a name pattern. "none" means the pattern is empty (no filtering),
 * which must stay distinguishable from "invalid" so that a broken pattern is never treated as "match all".
 */
export type PatternCompilation =
    { status: "none" }
    | { status: "valid", regex: RegExp }
    | { status: "invalid", message: string };

type TableDdlTemplateModelOptions = {
    templateId: string,
    name: string,
    enabled: boolean,
    tableNamePattern: string,
    columnNamePattern: string,
    prologue: string,
    tableQuery: string
};

type CreatingArgs = {
    name: string,
    enabled?: boolean,
    tableNamePattern?: string,
    columnNamePattern?: string,
    prologue?: string,
    tableQuery?: string
};

type UpdatingArgs = {
    name?: string | null,
    enabled?: boolean | null,
    tableNamePattern?: string | null,
    columnNamePattern?: string | null,
    prologue?: string | null,
    tableQuery?: string | null
};

/**
 * A DDL template expanded for every matching table when DDL is exported.
 * `prologue` is emitted once per template, `tableQuery` once per matching table.
 */
export default class TableDdlTemplateModel {

    public readonly templateId: string;
    public readonly name: string;
    public readonly enabled: boolean;
    public readonly tableNamePattern: string;
    public readonly columnNamePattern: string;
    public readonly prologue: string;
    public readonly tableQuery: string;

    private constructor({
        templateId, name, enabled, tableNamePattern, columnNamePattern, prologue, tableQuery
    }: TableDdlTemplateModelOptions) {
        this.templateId = templateId;
        this.name = name;
        this.enabled = enabled;
        this.tableNamePattern = tableNamePattern;
        this.columnNamePattern = columnNamePattern;
        this.prologue = prologue;
        this.tableQuery = tableQuery;
    }

    public static create({
        name, enabled = true, tableNamePattern = "", columnNamePattern = "", prologue = "", tableQuery = ""
    }: CreatingArgs): TableDdlTemplateModel {
        return new TableDdlTemplateModel({
            templateId: uuidV4(), name, enabled, tableNamePattern, columnNamePattern, prologue, tableQuery
        });
    }

    /**
     * Compiles a name pattern. The resulting regex requires the whole name to match.
     * An empty pattern yields "none"; a syntax error yields "invalid" with its message.
     */
    public static compilePattern(pattern: string): PatternCompilation {
        if (pattern === "") {
            return { status: "none" };
        }

        try {
            // 利用者に見せるエラーメッセージが自分のパターンだけを指すよう、先に素のパターンで構文検証する。
            new RegExp(pattern);

            // 非捕捉グループで包むことで、a|b のような選択も名前全体に対して作用する。
            return { status: "valid", regex: new RegExp(`^(?:${pattern})$`) };
        } catch (error) {
            const message = (error instanceof Error) ? error.message : String(error);
            return { status: "invalid", message };
        }
    }

    public update({
        name = null, enabled = null, tableNamePattern = null, columnNamePattern = null,
        prologue = null, tableQuery = null
    }: UpdatingArgs): TableDdlTemplateModel {
        if ((name == null) && (enabled == null) && (tableNamePattern == null) && (columnNamePattern == null)
            && (prologue == null) && (tableQuery == null)) {
            return this;
        }

        return new TableDdlTemplateModel({
            templateId: this.templateId,
            name: (name != null) ? name : this.name,
            enabled: (enabled != null) ? enabled : this.enabled,
            tableNamePattern: (tableNamePattern != null) ? tableNamePattern : this.tableNamePattern,
            columnNamePattern: (columnNamePattern != null) ? columnNamePattern : this.columnNamePattern,
            prologue: (prologue != null) ? prologue : this.prologue,
            tableQuery: (tableQuery != null) ? tableQuery : this.tableQuery
        });
    }

    public equals(other: TableDdlTemplateModel): boolean {
        return (this.templateId === other.templateId)
            && (this.name === other.name)
            && (this.enabled === other.enabled)
            && (this.tableNamePattern === other.tableNamePattern)
            && (this.columnNamePattern === other.columnNamePattern)
            && (this.prologue === other.prologue)
            && (this.tableQuery === other.tableQuery);
    }

    public toJSON(): Record<string, unknown> {
        return {
            templateId: this.templateId,
            name: this.name,
            enabled: this.enabled,
            tableNamePattern: this.tableNamePattern,
            columnNamePattern: this.columnNamePattern,
            prologue: this.prologue,
            tableQuery: this.tableQuery
        };
    }

    public static toObject(obj: object): TableDdlTemplateModel {
        requireProperty(obj, "templateId");

        const name = ("name" in obj) ? obj.name as string : "";
        const enabled = ("enabled" in obj) ? obj.enabled as boolean : true;
        const tableNamePattern = ("tableNamePattern" in obj) ? obj.tableNamePattern as string : "";
        const columnNamePattern = ("columnNamePattern" in obj) ? obj.columnNamePattern as string : "";
        const prologue = ("prologue" in obj) ? obj.prologue as string : "";
        const tableQuery = ("tableQuery" in obj) ? obj.tableQuery as string : "";

        return new TableDdlTemplateModel({
            templateId: obj.templateId as string,
            name, enabled, tableNamePattern, columnNamePattern, prologue, tableQuery
        });
    }
}
