import { FileDocumentResource } from "~/agent-tools/FileDocumentResource";
import { toOsFilePath } from "~/agent-tools/tools/support";
import ErdDocument from "~/models/ErdDocument";

/** CLI が受け取るファイル指定(OS パス / file:// URI)から .erd を読む唯一の入口。 */
type ErdDocumentFile = {
    /**
     * Loads the .erd file as a union instead of throwing, because for each CLI command a load failure
     * is a branch that decides the exit code.
     */
    load: (fileOption: string) => LoadErdDocumentResult
};

/** 読み込み結果。成功と失敗を1つの union で表し、null と message の両持ちを作らない。 */
type LoadErdDocumentResult =
    { resultType: "loaded", erdDocument: ErdDocument }
    | { resultType: "failed", message: string };

const load = (fileOption: string): LoadErdDocumentResult => {
    const filePath = toOsFilePath(fileOption);

    try {
        const erdDocument = new FileDocumentResource().load(filePath);
        return { resultType: "loaded", erdDocument };
    } catch (error: unknown) {
        const detail = (error instanceof Error) ? error.message : String(error);
        return { resultType: "failed", message: `Failed to load document: ${filePath}\n  cause: ${detail}` };
    }
};

const ErdDocumentFile: ErdDocumentFile = { load } as const;

export default ErdDocumentFile;
