import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import postComment from "../post-comment.cjs";

const MARKER = "<!-- erd-designer-schema-diff:docs%2Fshop.erd -->";

const createGithub = (comments: { id: number, body: string }[]) => {
    const issues = { listComments: vi.fn(), updateComment: vi.fn(), createComment: vi.fn() };
    return { paginate: vi.fn(async () => comments), rest: { issues } };
};

describe("postComment", () => {
    const context = { repo: { owner: "acme", repo: "shop" }, issue: { number: 7 } };
    let directory = "";

    beforeEach(() => { directory = mkdtempSync(join(tmpdir(), "post-comment-")); });
    afterEach(() => { rmSync(directory, { recursive: true }); });

    const post = async (github: ReturnType<typeof createGithub>, report: string, hasDifferences = "true") => {
        const reportPath = join(directory, "report.md");
        writeFileSync(reportPath, report);
        const core = { info: vi.fn(), warning: vi.fn() };
        const env = {
            ERD_FILE: "docs/shop.erd", ERD_REPORT_PATH: reportPath, ERD_HAS_DIFFERENCES: hasDifferences
        };

        await postComment({ github, context, core, env });
        return core;
    };

    test("差分があり未投稿なら、目印を付けて新規投稿する", async () => {
        const github = createGithub([{ id: 1, body: "LGTM" }]);

        await post(github, "report");

        expect(github.rest.issues.createComment).toHaveBeenCalledWith(
            { owner: "acme", repo: "shop", issue_number: 7, body: `${MARKER}\nreport` }
        );
    });

    test("投稿済みなら、差分がなくなった場合も同じコメントを更新する", async () => {
        const github = createGithub([{ id: 5, body: `${MARKER}\nold` }]);

        await post(github, "none", "false");

        expect(github.rest.issues.updateComment).toHaveBeenCalledWith(
            { owner: "acme", repo: "shop", comment_id: 5, body: `${MARKER}\nnone` }
        );
        expect(github.rest.issues.createComment).not.toHaveBeenCalled();
    });

    test("別の .erd のコメントは更新しない", async () => {
        const github = createGithub([{ id: 5, body: "<!-- erd-designer-schema-diff:other.erd -->\nold" }]);

        await post(github, "report");

        expect(github.rest.issues.updateComment).not.toHaveBeenCalled();
        expect(github.rest.issues.createComment).toHaveBeenCalledTimes(1);
    });

    test("差分がなく未投稿なら、投稿しない", async () => {
        const github = createGithub([]);

        await post(github, "none", "false");

        expect(github.rest.issues.createComment).not.toHaveBeenCalled();
    });

    test("権限不足は警告に留め、それ以外の失敗は伝播させる", async () => {
        const forbidden = createGithub([]);
        forbidden.rest.issues.createComment.mockRejectedValue(Object.assign(new Error("forbidden"), { status: 403 }));
        const core = await post(forbidden, "report");
        expect(core.warning).toHaveBeenCalledTimes(1);

        const broken = createGithub([]);
        broken.rest.issues.createComment.mockRejectedValue(Object.assign(new Error("broken"), { status: 500 }));
        await expect(post(broken, "report")).rejects.toThrow("broken");
    });

    test("上限を超えるレポートは行の境界で切り詰める", async () => {
        const github = createGithub([]);

        await post(github, "| row |\n".repeat(10000));

        const body: string = github.rest.issues.createComment.mock.calls[0][0].body;
        expect(body.length).toBeLessThan(65536);
        expect(body).toContain("| row |\n\n_The rest is omitted.");
    });
});
