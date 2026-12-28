import '@testing-library/jest-dom';

import DisplayMessages from '~/components/i18n/DisplayMessages';

// 実行環境の言語に左右されないよう、テストは英語の表示で統一する
DisplayMessages.activate('en');
