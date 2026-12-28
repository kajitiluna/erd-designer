import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react-swc'
import { lingui } from '@lingui/vite-plugin'

// 英語は翻訳ファイルを持たず、ソースコードの原文をそのまま表示する。プラグインの既定では本番ビルドだけ原文が
// 取り除かれて画面に内部 ID が出てしまうため、原文を残す指定をテストと本番の両方で共有する。
// この指定は lingui.config.ts に書いてもプラグインには反映されない。
const linguiPlugin = () => {
  return lingui({ macroTransform: { macro: { descriptorFields: 'message' } } })
}

// https://vite.dev/config/
export default defineConfig({
  base: '/erd-designer',
  // vitest はこの設定ファイルをそのまま読み込むため、react() を無条件に呼ぶと
  // テスト実行のたびに [vite:react-swc] の"no swc plugins are used"警告が出る。
  // テストに JSX トランスパイルは不要(*.test.tsx は存在しない)なので、
  // process.env.VITEST(vitest が自動設定する)を見て vite build/dev 時のみ有効にする。
  plugins: process.env.VITEST ? [] : [react(), linguiPlugin()],
  resolve: {
    alias: {
      '~': '/src'
    }
  },
  test: {
    projects: [
      {
        // projects はルートの plugins を引き継がないため、Lingui のマクロ変換をここでも有効にする
        plugins: [linguiPlugin()],
        resolve: {
          alias: {
            '~': '/src',
            // vscode は拡張ホストが実行時に注入するモジュールで、npm パッケージとしては存在せず
            // vitest からは解決できない。単体テストに限り空モジュールへ差し替える。
            'vscode': '/src/extension/__tests__/vscode-stub.ts'
          }
        },
        test: {
          name: 'unit',
          environment: 'jsdom',
          globals: true,
          setupFiles: './vitest.setup.ts',
          exclude: [...configDefaults.exclude, '**/*.integration.test.ts'],
          server: {
            deps: {
              // @mui/material ships ESM that reaches react-transition-group through a directory import,
              // which Node cannot resolve on its own. Inlining lets Vite resolve it the way the browser
              // build already does, so MUI components can be rendered in tests.
              inline: ['@mui/material'],
            },
          },
        },
      },
      {
        // integration: 実DBへ接続するテストのみ。node環境で動かし、globalSetup が
        // テスト対象のDBコンテナ群を起動・停止する(詳細は vitest.global-setup.db.ts)。
        resolve: {
          alias: {
            '~': '/src'
          }
        },
        test: {
          name: 'integration',
          environment: 'node',
          globals: true,
          include: ['src/**/__tests__/**/*.integration.test.ts'],
          globalSetup: './vitest.global-setup.db.ts',
          testTimeout: 60_000,
        },
      },
    ],
  },
})
