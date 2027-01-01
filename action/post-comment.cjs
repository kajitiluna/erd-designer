const fs = require("node:fs");

// GitHub のコメント本文の上限は 65536 文字。末尾の案内文と目印の分を差し引いておく。
const MAX_REPORT_LENGTH = 60000;

/**
 * Creates or updates the schema diff comment of one .erd file on the pull request.
 * Called from action.yml through actions/github-script.
 */
const postComment = async ({ github, context, core, env }) => {
    const marker = `<!-- erd-designer-schema-diff:${encodeURIComponent(env.ERD_FILE)} -->`;
    const report = fs.readFileSync(env.ERD_REPORT_PATH, "utf-8");
    const body = `${marker}\n${limitLength(report)}`;
    const target = { owner: context.repo.owner, repo: context.repo.repo };

    try {
        const comments = await github.paginate(
            github.rest.issues.listComments, { ...target, issue_number: context.issue.number, per_page: 100 }
        );
        const postedComment = comments.find(comment => (comment.body ?? "").startsWith(marker));

        if (postedComment != null) {
            await github.rest.issues.updateComment({ ...target, comment_id: postedComment.id, body });
            return;
        }

        // 配置の変更だけの PR に「差分なし」を投稿しても、レビューする人には読む価値がない
        if (env.ERD_HAS_DIFFERENCES !== "true") {
            core.info("No schema differences, so no comment was created.");
            return;
        }

        await github.rest.issues.createComment({ ...target, issue_number: context.issue.number, body });
    } catch (error) {
        // fork からの PR ではトークンが読み取り専用になる。利用者には直せないため、ジョブを失敗させない。
        if (error.status !== 403) {
            throw error;
        }
        core.warning(
            "The token cannot comment on this pull request, so the result is only in the job summary. "
            + "Pull requests from a fork always behave this way; otherwise add `pull-requests: write` to the job permissions."
        );
    }
};

const limitLength = (report) => {
    if (report.length <= MAX_REPORT_LENGTH) {
        return report;
    }

    // 表の行の途中で切ると表示が崩れるため、行の境界まで戻す
    const lastLineEnd = report.lastIndexOf("\n", MAX_REPORT_LENGTH);
    return `${report.slice(0, lastLineEnd)}\n\n_The rest is omitted. See the job summary for the full report._\n`;
};

module.exports = postComment;
