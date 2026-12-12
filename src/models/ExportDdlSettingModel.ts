import { requireProperty } from "~/models/util";

export type DdlCommentStyle = "logical_name" | "with_description";

type ExportDdlSettingModelOptions = {
    fileName: string,
    withTable?: boolean,
    withIndex?: boolean,
    withForeignKey?: boolean,
    withSchema?: boolean,
    withTableTemplate?: boolean,
    withComment?: boolean,
    commentStyle?: DdlCommentStyle,
    commentSeparator?: string,
};

export default class ExportDdlSettingModel {

    public readonly fileName: string;
    public readonly withTable: boolean;
    public readonly withIndex: boolean;
    public readonly withForeignKey: boolean;
    public readonly withSchema: boolean;
    public readonly withTableTemplate: boolean;
    public readonly withComment: boolean;
    public readonly commentStyle: DdlCommentStyle;
    public readonly commentSeparator: string;

    constructor({
        fileName, withTable = true, withIndex = true, withForeignKey = true, withSchema = true,
        withTableTemplate = true, withComment = true, commentStyle = "logical_name", commentSeparator = " : "
    }: ExportDdlSettingModelOptions) {
        this.fileName = fileName;
        this.withTable = withTable;
        this.withIndex = withIndex;
        this.withForeignKey = withForeignKey;
        this.withSchema = withSchema;
        this.withTableTemplate = withTableTemplate;
        this.withComment = withComment;
        this.commentStyle = commentStyle;
        this.commentSeparator = commentSeparator;
    }

    public equals(other: ExportDdlSettingModel): boolean {
        if (this.fileName !== other.fileName) {
            return false;
        }

        if (this.withTable !== other.withTable) {
            return false;
        }
        if (this.withIndex !== other.withIndex) {
            return false;
        }
        if (this.withForeignKey !== other.withForeignKey) {
            return false;
        }
        if (this.withSchema !== other.withSchema) {
            return false;
        }
        if (this.withTableTemplate !== other.withTableTemplate) {
            return false;
        }
        if (this.withComment !== other.withComment) {
            return false;
        }
        if (this.commentStyle !== other.commentStyle) {
            return false;
        }
        if (this.commentSeparator !== other.commentSeparator) {
            return false;
        }

        return true;
    }

    public toJSON(): Record<string, unknown> {
        return {
            fileName: this.fileName,
            withTable: this.withTable,
            withIndex: this.withIndex,
            withForeignKey: this.withForeignKey,
            withSchema: this.withSchema,
            withTableTemplate: this.withTableTemplate,
            withComment: this.withComment,
            commentStyle: this.commentStyle,
            commentSeparator: this.commentSeparator
        };
    }

    public static toObject(obj: object): ExportDdlSettingModel {
        requireProperty(obj, "fileName");

        const withTable = ("withTable" in obj) ? obj.withTable as boolean : true;
        const withIndex = ("withIndex" in obj) ? obj.withIndex as boolean : true;
        const withForeignKey = ("withForeignKey" in obj) ? obj.withForeignKey as boolean : true;
        const withSchema = ("withSchema" in obj) ? obj.withSchema as boolean : true;
        const withComment = ("withComment" in obj) ? obj.withComment as boolean : true;
        const withTableTemplate = ("withTableTemplate" in obj) ? obj.withTableTemplate as boolean : true;
        const commentStyle = ("commentStyle" in obj) ? obj.commentStyle as DdlCommentStyle : "logical_name";
        const commentSeparator = ("commentSeparator" in obj) ? obj.commentSeparator as string : " : ";

        return new ExportDdlSettingModel({
            fileName: obj.fileName as string,
            withTable, withIndex, withForeignKey, withSchema, withTableTemplate,
            withComment, commentStyle, commentSeparator
        });
    }
}