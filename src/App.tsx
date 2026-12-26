import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';

import './App.css'
import LocalApplication from '~/features/LocalApplication';
import GoogleDriveApplication from '~/features/GoogleDriveApplication';
import TermsOfServicePanel from '~/features/regal/TermsOfServicePanel';
import PrivacyPolicyPanel from '~/features/regal/PrivacyPolicyPanel';
import VsCodeExtensionApplication from '~/features/VsCodeExtensionApplication';

import erdTheme from '~/components/ErdTheme';
import BrowserSystemThemeResolver from '~/components/theme/BrowserSystemThemeResolver';
import VsCodeSystemThemeResolver from '~/components/theme/VsCodeSystemThemeResolver';
import BrowserUserPreferenceStore from '~/components/user-preference/BrowserUserPreferenceStore';
import VsCodeUserPreferenceStore from '~/components/user-preference/VsCodeUserPreferenceStore';
import UserPreferenceProvider from '~/components/user-preference/UserPreferenceProvider';

const App = () => {

  if (window.vscodeApi) {
    return <VsCodeApp vscodeApi={window.vscodeApi} />;
  }

  return <BrowserApp />;
}

const BrowserApp = () => {
  const store = React.useMemo(() => new BrowserUserPreferenceStore(), []);
  const resolver = React.useMemo(() => new BrowserSystemThemeResolver(), []);

  return (
    <ThemeProvider theme={erdTheme} defaultMode="light" storageManager={null}>
      <UserPreferenceProvider store={store} resolver={resolver}>
        <BrowserRouter>
          <div className='App'>
            <Routes>
              <Route path='/erd-designer/gdrive/*' element={<GoogleDriveApplication />} />
              {/* 規約類の本体は public/*.html。この 2 つの URL は Google Marketplace から参照されるため、
                  静的ページだけで配信できると確認できるまで維持する(削除条件は issue #303)。
                  両方が存在する間、文面の改定は public/*.html と各 Panel の双方に反映する。 */}
              <Route path='/erd-designer/terms_of_service' element={<TermsOfServicePanel />} />
              <Route path='/erd-designer/privacy_policy' element={<PrivacyPolicyPanel />} />
              <Route path='*' element={<LocalApplication />} />
            </Routes>
          </div>
        </BrowserRouter>
      </UserPreferenceProvider>
    </ThemeProvider>
  );
};

type VsCodeAppProps = {
  vscodeApi: VsCodeApi
};

const VsCodeApp = ({ vscodeApi }: VsCodeAppProps) => {
  const store = React.useMemo(() => new VsCodeUserPreferenceStore(vscodeApi), [vscodeApi]);
  const resolver = React.useMemo(() => new VsCodeSystemThemeResolver(), []);

  return (
    // mode の保存は UserPreferenceProvider の Store に一本化するため、MUI 側の localStorage 保存は無効にする
    <ThemeProvider theme={erdTheme} defaultMode="light" storageManager={null}>
      <UserPreferenceProvider store={store} resolver={resolver}>
        <div className='App'>
          <VsCodeExtensionApplication vscodeApi={vscodeApi} />
        </div>
      </UserPreferenceProvider>
    </ThemeProvider>
  );
}

export default App;