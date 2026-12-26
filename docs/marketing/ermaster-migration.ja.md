# ERMaster の .erm を VS Code に移す

> 筆者は、この記事で紹介する ERD Designer の開発者です。

ERMaster で作った ER 図が残っているけれど、開くためだけに Eclipse を用意するのは手間がかかります。
この記事では、`.erm` ファイルを VS Code で開き、編集を続けられる状態にする手順を紹介します。

## 手順

1. VS Code に拡張機能 [ERD Designer](https://marketplace.visualstudio.com/items?itemName=kajitiluna.erd-designer) を入れる
2. `.erm` ファイルを開く

これで同じフォルダーに `.erd` ファイルが作られ、エディタで開きます。元の `.erm` は変更されません。
インストールせずに試したい場合は、[ブラウザ版](https://kajitiluna.github.io/erd-designer)の
「Import from .erd / .erm file」でも読み込めます。データはブラウザ内に保存されます。

## 何が引き継がれるか

| ERMaster | 変換後 |
|---|---|
| テーブル、カラム、リレーション | そのまま |
| カラムグループ | Column Group |
| インデックス、一意キー | そのまま |
| ノート | メモ |
| カテゴリ | Perspective |
| 色 | そのまま |

ビュー、シーケンス、トリガー、テストデータ、変更履歴などは引き継がれません。
複合一意キーを参照する外部キーも対象外です。変換できなかった項目は、変換後に表示されます。

対応するのは MySQL、PostgreSQL、SQLite、SQL Server の `.erm` です。Oracle などのファイルはエラーになります。

## 移行後に変わること

- **Git で管理しやすい**: `.erd` は JSON なので、差分を確認できます
- **Excel 定義書を出力できる**: 「Export」→「Export specification」で出力します。書式は ERMaster と異なり、テンプレートのカスタマイズはできません
- **AI エージェントから編集できる**: Claude Code などに、テーブルの追加を頼めます（試験的機能）

## 移行前に確かめたいこと

いきなり全部を移さず、まず1ファイルを変換し、テーブル数、外部キー、カラムの型を元の図と見比べることをおすすめします。
うまく変換できないファイルがあれば、[Issue](https://github.com/kajitiluna/erd-designer/issues) で教えてください。
