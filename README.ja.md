<img src="src/logo.svg" alt="logo" width="200" style="display: block; margin: 20 auto;">

# ERD Designer

[English](README.md) | 日本語

**ERD Designer** は、データベースのスキーマをキャンバス上で設計する無料の ER 図ツールです。ソースコードも公開しています。
ブラウザ、VS Code、Google Drive で同じ `.erd` ファイルを編集でき、AI エージェントからも操作できます。

### ▶ [ブラウザで試す — kajitiluna.github.io/erd-designer](https://kajitiluna.github.io/erd-designer)

インストールもアカウント登録も不要です。作成した図はブラウザ内に保存されます。

![テーブルとリレーションを配置したキャンバス](images/01_canvas.png)

## できること

- **キャンバスで設計** — テーブルの配置、カラムの編集、リレーションの作成を画面上で行い、7種類のデータベース向けに DDL を出力します
- **論理名と物理名** — テーブルとカラムに両方の名前を持たせ、表示を切り替えられます
- **AI エージェントから編集** — Claude Code や GitHub Copilot CLI がプラグイン経由で同じ図を編集します。VS Code 拡張は MCP サーバーも内蔵しています（いずれも試験的機能）
- **Git でレビュー** — `.erd` は JSON 形式です。Pull Request にはテーブル・カラム単位の変更一覧をコメントできます
- **カラムの共通化** — `created_at` などの共通カラムを一度定義し、複数のテーブルで使い回せます

対応データベース: PostgreSQL、MySQL、MariaDB、SQL Server、SQLite、BigQuery、Snowflake

## ERMaster からの移行

`.erm` ファイルを開くだけで `.erd` に変換できます。Eclipse は不要で、元のファイルは変更しません。

| 利用形態 | 手順 |
|---|---|
| VS Code | `.erm` ファイルを開くと、隣に `.erd` を作成して開きます |
| ブラウザ | スタート画面の「Import from .erd / .erm file」から選択します |
| Google Drive | Drive 上の `.erm` ファイルを開き、確認ダイアログで確定します |

テーブル、カラム、カラムグループ、リレーション、インデックス、一意キー、ノート、カテゴリ、色を引き継ぎます。
対応するのは MySQL、PostgreSQL、SQLite、SQL Server のファイルです。ビュー、シーケンス、トリガーなどは引き継がれません。

詳しくは [ERMaster からの移行ガイド](https://kajitiluna.github.io/erd-designer/guides/ja/ermaster-migration.html) をご覧ください。

## Excel テーブル定義書

設計した ER 図から、メニュー操作だけで Excel のテーブル定義書を出力できます。

- シートの構成: 目次、ER 図、テーブル一覧、カラム一覧、テーブルごとの詳細
- テーブルごとの詳細には、論理名、物理名、型、制約、外部キー、インデックス、説明を記載
- Google Drive 版では Google スプレッドシートに出力

定義書の見出しは英語です。出力例は [Excel テーブル定義書ガイド](https://kajitiluna.github.io/erd-designer/guides/ja/excel-specification.html) にあります。

## 設計と実データベースの照合

コマンドラインツール [`@kajitiluna/erd-cli`](packages/erd-cli/README.md) で、設計と実際のデータベースのズレを検出できます。

- `db-diff` — PostgreSQL、MySQL、MariaDB と設計を比較します。発行するのは `SELECT` だけです
- `erd-diff` — `.erd` の2つの版を、テーブル・カラム単位で比較します
- `migrate-ddl` — 差を埋める `ALTER` / `CREATE TABLE` 文の下書きを作ります。自動では適用しません
- `export-ddl` — 設計全体の `CREATE` 文を出力します

## インストール

| 利用形態 | 入手先 |
|---|---|
| ブラウザ | [kajitiluna.github.io/erd-designer](https://kajitiluna.github.io/erd-designer) |
| VS Code | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=kajitiluna.erd-designer) |
| Cursor、VSCodium など | [Open VSX](https://open-vsx.org/extension/kajitiluna/erd-designer) |
| Google Drive | [Google Workspace Marketplace](https://workspace.google.com/marketplace/app/erd_designer/952307856491) |

VS Code では、コマンドパレットの「ERD Designer: New Diagram」から始められます。

AI エージェント用プラグインの導入方法は[英語版 README](README.md#ai-agent-integration-agent-plugin) をご覧ください。

## マニュアル

使い方の詳細は [Wiki（日本語）](https://github.com/kajitiluna/erd-designer/wiki/JP%E2%80%900.-Home) にまとめています。
不具合の報告や要望は [Issues](https://github.com/kajitiluna/erd-designer/issues) へお寄せください。

## ライセンス

Apache License 2.0 に [Commons Clause](https://commonsclause.com/) License Condition v1.0 を付加しています。

- **できること** — 業務や有償案件での利用、改変、無償での再配布。作成した `.erd`、図、DDL、定義書は自由に利用・販売できます
- **できないこと** — ERD Designer 自体や、その機能を実質的な価値とする製品・サービスの販売

正式な条件は [LICENSE](LICENSE) をご確認ください。
