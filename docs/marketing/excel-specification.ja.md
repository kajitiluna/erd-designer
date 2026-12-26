# ER 図から Excel のテーブル定義書を出す

> 筆者は、この記事で紹介する ERD Designer の開発者です。

ER 図とは別に Excel のテーブル定義書を納品する案件では、カラムを1つ足すたびに両方を直すことになります。
片方の更新を忘れると、どちらが正しいのか分からなくなります。

ERD Designer では ER 図だけを編集し、定義書はそこから出力します。

## 出力されるもの

| シート | 内容 |
|---|---|
| Contents | リンク付きの目次 |
| ER Diagram | ER 図の画像 |
| Tables | テーブル一覧 |
| Attributes | 全カラムの一覧 |
| テーブルごと | カラム、型、制約、外部キー、インデックス、説明 |

論理名や説明の日本語はそのまま出ます。見出しは英語で、書式のテンプレートは変更できません。
指定の様式がある案件では、出力結果を転記の元データとして使う形になります。

（ここに出力例の画像 `public/guides/images/excel-specification.png` を入れる）

## 手順

1. VS Code に [ERD Designer](https://marketplace.visualstudio.com/items?itemName=kajitiluna.erd-designer) を入れるか、[ブラウザ版](https://kajitiluna.github.io/erd-designer)を開く
2. ER 図を作る。既存の DDL がある場合は、設定メニューの「Import from DDL」に貼り付ける
3. 「Export」→「Export specification」を選ぶ

## 既存のデータベースがある場合

`pg_dump --schema-only` や `mysqldump --no-data` の結果から `CREATE TABLE` などの文を取り出して貼り付けます。
DDL の取り込みは試験的機能で、対応していない文は取り除く必要があります。

稼働中のデータベースから定義書を作るだけなら、データベースを直接読む tbls のようなツールの方が手軽です。
ER 図を設計の正本にして、変更のたびに定義書も出したい場合に ERD Designer が向いています。
