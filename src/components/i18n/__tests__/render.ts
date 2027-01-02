import React from "react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { render as renderWithoutI18n } from "@testing-library/react";
import type { RenderOptions } from "@testing-library/react";

type WrapperProps = {
    children: React.ReactNode
};

// 翻訳対象の文言を持つコンポーネントは、I18nProvider の外では描画できない
export const render = (view: React.ReactElement, options?: Omit<RenderOptions, "queries">) => {
    const InnerWrapper = options?.wrapper ?? React.Fragment;
    const wrapper = ({ children }: WrapperProps) => {
        const innerView = React.createElement(InnerWrapper, null, children);
        // oxlint-disable-next-line react/no-children-prop -- I18nProvider の型が children を props に要求する
        return React.createElement(I18nProvider, { i18n, children: innerView });
    };

    return renderWithoutI18n(view, { ...options, wrapper });
};
