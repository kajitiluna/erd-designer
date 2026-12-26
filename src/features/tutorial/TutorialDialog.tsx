import React from "react";
import {
    Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Typography
} from "@mui/material";

import useAutoFocus from "~/components/keyboard/useAutoFocus";
import type { TutorialId } from "~/components/user-preference/TutorialProgress";
import TutorialContent from "~/features/tutorial/TutorialContent";
import TutorialLanguage from "~/features/tutorial/TutorialLanguage";

type TutorialDialogProps = {
    tutorialId: TutorialId,
    onClose: () => void
};

/** Explains a feature with a short video and a few sentences. Mount it only while it is shown, so the video is not fetched earlier. */
const TutorialDialog = ({ tutorialId, onClose }: TutorialDialogProps) => {
    const [videoStatus, setVideoStatus] = React.useState<"available" | "failed">("available");
    const autoFocusRef = useAutoFocus<HTMLButtonElement>(true);

    const language = TutorialLanguage.current();
    const content = TutorialContent.find(tutorialId, language);

    return (
        <Dialog open fullWidth maxWidth="md" onClose={onClose}>
            <DialogTitle lang={language}>{content.title}</DialogTitle>
            <DialogContent lang={language}>
                <Stack spacing={2}>
                    {(videoStatus === "available") && (
                        <Box component="video" src={content.videoUrl} aria-label={content.title}
                            muted loop playsInline controls autoPlay={prefersReducedMotion() === false}
                            onError={() => setVideoStatus("failed")} sx={VIDEO_STYLE} />
                    )}
                    <Box component="ol" sx={{ margin: 0, paddingLeft: 3 }}>
                        {content.points.map(point => (
                            <Typography key={point} component="li" variant="body2" sx={{ paddingY: 0.25 }}>
                                {point}
                            </Typography>
                        ))}
                    </Box>
                </Stack>
            </DialogContent>
            <DialogActions lang={language} sx={{ justifyContent: "space-between", paddingX: 3 }}>
                <Link href={content.manualUrl} target="_blank" rel="noopener noreferrer" variant="body2">
                    {content.manualLabel}
                </Link>
                <Button variant="contained" ref={autoFocusRef} onClick={onClose}>{content.closeLabel}</Button>
            </DialogActions>
        </Dialog>
    );
};

const prefersReducedMotion = (): boolean => {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
};

// 読み込み前後で高さが変わると説明文の位置が動くため、録画と同じ比率を先に確保する。
const VIDEO_STYLE = {
    width: "100%", aspectRatio: "8 / 5", border: "1px solid", borderColor: "divider", borderRadius: 1
} as const;

export default TutorialDialog;
