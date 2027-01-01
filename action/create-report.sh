#!/usr/bin/env bash
# Writes the schema difference between the base branch and the checked-out pull request as Markdown.
# Called from action.yml; the results are handed over through GITHUB_OUTPUT.
set -euo pipefail

fail() {
    echo "::error::$1"
    exit 1
}

if [[ -z "${GITHUB_BASE_REF:-}" ]]; then
    fail "This action compares a pull request with its base branch. Run it on the pull_request event."
fi

file="${INPUT_FILE#./}"
# 改行は GITHUB_OUTPUT への項目の追加に、絶対パスや .. は作業ディレクトリ外の参照になる
if [[ -z "${file}" || "${file}" == /* || "/${file}/" == */../* || "${file}" == *$'\n'* ]]; then
    fail "The file input must be a path relative to the repository root."
fi

work_dir="$(mktemp -d "${RUNNER_TEMP}/erd-diff.XXXXXX")"
report_path="${work_dir}/report.md"

# 完全な clone に --depth を付けると shallow に変わり、後続のステップが履歴を失う
depth_options=()
if [[ "$(git rev-parse --is-shallow-repository)" == "true" ]]; then
    depth_options=(--depth=1)
fi

# pull_request イベントの既定の checkout は、PR をベースに仮にマージしたコミットで、その第1親が PR の変更を含まないベースになる。
# ベースの最新と比べると、実行のやり直しまでにマージされた別の PR の変更が混ざる。
base_ref="refs/heads/${GITHUB_BASE_REF}"
if [[ "${GITHUB_REF:-}" == refs/pull/*/merge && "$(git rev-parse HEAD)" == "${GITHUB_SHA:-}" ]]; then
    # shallow clone では HEAD^1 を解決できないため、コミットの中身から読む
    base_ref="$(git cat-file -p HEAD | sed -n 's/^parent //p' | head -n 1)"
fi
git fetch --quiet --no-tags ${depth_options[@]+"${depth_options[@]}"} origin "${base_ref}" \
    || fail "Failed to fetch the base branch. Run actions/checkout before this action."

in_base=false
if git cat-file -e "FETCH_HEAD:${file}" 2>/dev/null; then
    in_base=true
fi

has_differences=true
if [[ ! -f "${file}" && "${in_base}" == "false" ]]; then
    fail "${file} was not found in the pull request or in the base branch."
elif [[ ! -f "${file}" ]]; then
    printf '### 📐 Schema changes\n\n`%s` is removed in this pull request.\n' "${file}" > "${report_path}"
elif [[ "${in_base}" == "false" ]]; then
    printf '### 📐 Schema changes\n\n`%s` is new in this pull request, so there is no base revision to compare with.\n' \
        "${file}" > "${report_path}"
else
    # レポートには比較した2つのパスがそのまま載るため、読んで分かる相対パスになるように配置する
    mkdir -p "${work_dir}/$(dirname "${file}")" "${work_dir}/base/$(dirname "${file}")"
    cp "${file}" "${work_dir}/${file}"
    git show "FETCH_HEAD:${file}" > "${work_dir}/base/${file}"

    # erd-diff は DB に接続しないため、optionalDependencies の DB ドライバーは要らない
    npm install --prefix "${work_dir}/cli" --omit=optional --ignore-scripts --no-audit --no-fund --loglevel=error \
        "@kajitiluna/erd-cli@${CLI_VERSION}"

    cd "${work_dir}"
    cli="${work_dir}/cli/node_modules/@kajitiluna/erd-cli/erd-cli.cjs"
    node "${cli}" erd-diff --file "${file}" --from "base/${file}" --format markdown > "${report_path}"
    node "${cli}" erd-diff --file "${file}" --from "base/${file}" --format json > "${work_dir}/report.json" 2>/dev/null
    has_differences="$(node -p 'JSON.parse(fs.readFileSync(process.argv[1], "utf-8")).differences.length > 0' \
        "${work_dir}/report.json")"
fi

# コメントを書けない場合 (fork からの PR など) でも結果を読めるよう、Summary には必ず残す
cat "${report_path}" >> "${GITHUB_STEP_SUMMARY}"

{
    echo "file=${file}"
    echo "report-path=${report_path}"
    echo "has-differences=${has_differences}"
} >> "${GITHUB_OUTPUT}"
