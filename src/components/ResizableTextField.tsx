import { TextField, TextFieldProps } from "@mui/material";

type ResizableTextFieldProps = Omit<TextFieldProps, "multiline">;

/** Multiline text field whose height the user can change by dragging its lower right corner, even while disabled. */
const ResizableTextField = ({ sx, ...props }: ResizableTextFieldProps) => {
    const callerStyles = Array.isArray(sx) ? sx : [sx];

    return <TextField {...props} multiline sx={[RESIZABLE_STYLE, ...callerStyles]} />;
};

// リサイズは textarea ではなく外枠で受ける。textarea の高さは MUI が内容に合わせて書き直すため、利用者が変えた高さが保たれない。
// resize は overflow が visible の要素には効かないため、overflow と組で指定する。
// textarea は広げた外枠に追従させる。MUI が高さの計測に使う非表示の textarea まで対象にすると、計測値が際限なく伸びる。
const RESIZABLE_STYLE = {
    "& .MuiInputBase-root": { resize: "vertical", overflow: "auto" },
    "& textarea:not([aria-hidden])": { minHeight: "100%" }
} as const;

export default ResizableTextField;
