import RegalTextPanel from "~/features/regal/RegalTextPanel";

const termsOfService = `
# ERD Designer | 利用規約

**※ 本書は日本語および英語で記載されていますが、解釈に関しては日本語版を優先します。**

## 定義

- 「本サービス」とは、本アプリケーションおよび関連するサービスを指します。
- 「利用者」とは、本サービスを利用する個人または法人を指します。
- 「本アプリケーション」とは、本ソフトウェアそのもの、およびその機能を指します。
- 「開発者」とは、本アプリケーションを開発し、公開する個人を指します。

## 本規約への同意

- 本サービスの利用をもって、利用者は本規約に同意いただいたものとします。
- 利用者が未成年の場合は、本サービスの利用をもって、親権者その他の法定代理人の同意を得たものとします。

## 規約の変更

- 本サービスは、利用者の承諾を得ることなく、いつでも、本規約の内容を改定することができるものとし、利用者はこれを異議なく承諾するものとします。
- 本サービスの利用規約を変更するときは、本アプリケーションの開発リポジトリで管理している \`README.md\` に変更があった旨を記載することで、利用者に通知したものとします。
- 前本規約の改定の効力は、本サービスが前項により通知を行った時点から生じるものとします。
- 利用者は、本規約変更後、本サービスを利用した時点で、変更後の本利用規約に異議なく同意したものとみなされます。

## サービス内容と利用範囲

- 本アプリケーションは、ER 図の作成、編集を行うためのツールです。
- Google ドライブアプリとして利用する場合、利用者が明示的に選択したファイルに対してのみアクセス・操作を行います。
- Google ドライブアプリ以外で利用する場合、編集内容はローカルマシンのみに保存され、インターネット上には保存されません。
- 本サービスは、広告やスパム目的では利用されません。

## サポートおよび OSS の性質について

- 本アプリケーションはオープンソースとして提供されており、コミュニティベースでの更新および改善が行われます。公式な商用サポートは提供しておりません。
- 利用者は、利用に関する問題やバグレポート等については、GitHub のイシュー機能等を通じて報告してください。
  - GitHub Issue ページ : https://github.com/kajitiluna/erd-designer/issues
- 上記において、開発者は報告された問題やバグレポート等を全て解決する義務は負いません。

## 個人情報等の取り扱い

- 本サービスは、利用者が作成、編集した情報については、本サービスのみの利用とし、第三者への提供は行いません。
- データの取り扱いに関しては、[プライバシーポリシー](https://kajitiluna.github.io/erd-designer/privacy_policy) を参照してください。

## 禁止行為

- 本サービスの利用に際し、開発者は、利用者に対し、次に掲げる行為を禁止します。
  - 開発者または第三者の知的財産権を侵害する行為
  - 開発者または第三者の名誉・信用を毀損または不当に差別もしくは誹謗中傷する行為
  - 開発者または第三者の財産を侵害する行為、または侵害する恐れのある行為
  - 開発者または第三者に経済的損害を与える行為
  - 開発者または第三者に対する脅迫的な行為
  - コンピューターウィルス、有害なプログラムを仕様またはそれを誘発する行為
  - 本サービスのインフラ設備に対して過度な負担となるストレスをかける行為
  - 本サービスのサーバーやシステム、セキュリティへの攻撃
  - 開発者提供のインターフェース以外の方法で開発者サービスにアクセスを試みる行為
  - 上記の他、開発者が不適切と判断する行為

## 免責

- 開発者は、本サービスの内容変更、中断、終了によって生じたいかなる損害についても、一切責任を負いません。
- 開発者は、本サービスの利用に起因するいかなる損害についても、一切責任を負いません。
- 本アプリケーションは現状有姿（as-is）の状態で提供され、特定の目的への適合性や完全性について保証しません。

## 知的財産権

- 本アプリケーションのソースコードは、Apache License 2.0 に Commons Clause License Condition v1.0 を付加したライセンスに基づき提供されます。商用での利用は可能ですが、本アプリケーションまたはこれを基にした製品・サービスを有償で販売することはできません。
- 利用者がアップロードまたは指定するファイルに関する権利は、引き続き利用者に帰属します。

## 準拠法および管轄

- 本規約の有効性，解釈及び履行については，日本法に準拠し，日本法に従って解釈されるものとします。
- 開発者と利用者等との間での論議・訴訟その他一切の紛争については、訴額に応じて、東京簡易裁判所又は東京地方裁判所を専属的合意管轄裁判所とします｡

## 改定履歴
- 制定日：2025 年 03 月 29 日
- 改定日：2025 年 11 月 06 日
  - 改定内容：プライバシーポリシーおよびサポート情報の明確化。
- 改定日：2026 年 11 月 08 日
  - 改定内容：ソースコードのライセンスに Commons Clause を付加。


---


# ERD Designer | Terms of Service (English)

**※ This document is presented in both Japanese and English. In the event of any inconsistency or ambiguity in interpretation, the Japanese version shall prevail.**

## Definitions

- "Service" refers to this Application and its related services.
- "User" means any individual or entity that uses the Service.
- "Application" refers to the software itself and its functionalities.
- "Developer" means the individual who develops and publishes the Application.

## Acceptance of These Terms

- By using the Service, the User agrees to these Terms of Service.
- If the User is a minor, the use of the Service implies that the necessary consent from a parent or legal guardian has been obtained.

## Changes to the Terms

- The Service may modify these Terms at any time without the User’s consent, and the User agrees to such modifications.
- Changes to these Terms will be communicated by posting a notice in the \`README.md\` file of the Application’s development repository.
- The revised Terms become effective once the Service has issued a notice as described above.
- Continued use of the Service after changes are made shall constitute acceptance of the revised Terms.

## Service Description and Scope

- The Application is a tool for creating and editing Entity Relationship Diagrams (ERDs).
- When used as a Google Drive App, it only accesses and edits files explicitly selected by the User.
- When used outside Google Drive, data is stored only on the local machine and is not saved on the internet.
- The Service is **not intended for advertisement or spamming purposes**.

## Support and the Nature of the OSS

- The source code of the Application is publicly available and maintained by the community; no official commercial support is provided.
- Users may report issues or bugs via GitHub’s issue tracking system or through similar channels.
  - GitHub Issues: https://github.com/kajitiluna/erd-designer/issues
- The Developer is not obligated to resolve every reported issue or bug.

## Privacy Policy

- The Service shall use any information created or edited by the User solely for the purposes of the Service, and shall not provide such information to any third party.
- For more information, please refer to the [Privacy Policy](https://kajitiluna.github.io/erd-designer/privacy_policy).

## Prohibited Actions

- In connection with the use of the Service, the Developer prohibits the User from engaging in any of the following:
  - Infringing on the intellectual property rights of the Developer or any third party.
  - Damaging or unfairly disparaging the reputation or credit of the Developer or any third party.
  - Infringing, or risking the infringement of, the property rights of the Developer or any third party.
  - Causing economic harm to the Developer or any third party.
  - Engaging in any threatening behavior toward the Developer or any third party.
  - Using or inducing computer viruses or harmful programs.
  - Creating excessive load or stress on the Service’s infrastructure.
  - Attacking the Service’s servers, systems, or security.
  - Attempting to access the Service through any interface other than that provided by the Developer.
  - Any other actions deemed inappropriate by the Developer.

## Disclaimer

- The Developer shall not be liable for any damages resulting from changes, interruptions, or termination of the Service.
- The Developer is not responsible for any direct or indirect damages arising from the use of the Service.
- The Application is provided "as-is" without any warranties regarding its suitability for any particular purpose or its completeness.

## Intellectual Property Rights

- The source code of the Application is provided under the Apache License 2.0 with the Commons Clause License Condition v1.0. Commercial use is permitted, but selling the Application or a product or service based on it is not.
- Any rights to files uploaded or specified by the User remain with the User.

## Governing Law and Jurisdiction

- These Terms shall be governed by and construed in accordance with the laws of Japan.
- Any dispute arising between the Developer and the User shall be subject to the exclusive jurisdiction of the Tokyo Summary Court or the Tokyo District Court, in accordance with the claim amount.

## Revision History

- Established: 2025-03-29
- Revised: 2025-11-06
  - Summary of Revisions: Clarified privacy, support, and compliance details.
- Revised: 2026-11-08
  - Summary of Revisions: Added the Commons Clause to the source code license.
`;

const TermsOfServicePanel = () => {
  return (
    <RegalTextPanel markdown={termsOfService} />
  );
}

export default TermsOfServicePanel;
