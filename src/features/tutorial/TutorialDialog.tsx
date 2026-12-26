import React from "react";
import {
    Box, Button, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, Grow, Link, Stack, Typography
} from "@mui/material";

import useAutoFocus from "~/components/keyboard/useAutoFocus";
import type { TutorialId } from "~/components/user-preference/TutorialProgress";
import TutorialContent from "~/features/tutorial/TutorialContent";
import TutorialLanguage from "~/features/tutorial/TutorialLanguage";

type TutorialDialogProps = {
    tutorialId: TutorialId,
    /**
     * Whether the user asked for it. When it opens by itself no button takes the focus,
     * so a key meant for the screen behind cannot close it unread.
     */
    isRequested: boolean,
    onClose: () => void
};

/**
 * Explains a feature with a short video and a few sentences.
 * The title is announced first; the video then unfolds and starts playing, so nothing moves before the user knows the topic.
 * Mount it only while it is shown, so the video is not fetched earlier.
 */
const TutorialDialog = ({ tutorialId, isRequested, onClose }: TutorialDialogProps) => {
    const [videoStatus, setVideoStatus] = React.useState<"available" | "failed">("available");
    const [isReducedMotion] = React.useState<boolean>(prefersReducedMotion);
    const [stage, setStage] = React.useState<TutorialStage>(isReducedMotion ? "expanded" : "entering");
    const videoRef = React.useRef<HTMLVideoElement | null>(null);
    const autoFocusRef = useAutoFocus<HTMLButtonElement>(isRequested);

    React.useEffect(() => {
        if (stage !== "announcing") {
            return;
        }

        const timeoutId = setTimeout(() => setStage("expanded"), ANNOUNCEMENT_MS);
        return () => clearTimeout(timeoutId);
    }, [stage]);

    const handleEntered = () => {
        setStage(previous => (previous === "entering") ? "announcing" : previous);
    };

    const handleExpanded = () => {
        // 自動再生を拒否されても操作部から再生できるため、失敗は扱わない
        videoRef.current?.play().catch(() => { /* do nothing */ });
    };

    const language = TutorialLanguage.current();
    const content = TutorialContent.find(tutorialId, language);

    return (
        <Dialog open fullWidth maxWidth="md" onClose={onClose} transitionDuration={isReducedMotion ? 0 : ENTERING_MS}
            slots={{ transition: Grow }} slotProps={{ transition: { onEntered: handleEntered } }}>
            <DialogTitle lang={language}>{content.title}</DialogTitle>
            <DialogContent lang={language}>
                <Typography variant="body1">{content.summary}</Typography>
                <Collapse in={stage === "expanded"} timeout={EXPANDING_MS} onEntered={handleExpanded}>
                    <Stack spacing={2} sx={{ paddingTop: 2 }}>
                        {(videoStatus === "available") && (
                            <Box component="video" ref={videoRef} src={content.videoUrl} aria-label={content.title}
                                muted loop playsInline controls preload="auto"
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
                </Collapse>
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

/** `entering`: the dialog is appearing. `announcing`: only the title and summary are shown. `expanded`: everything is. */
type TutorialStage = "entering" | "announcing" | "expanded";

const ENTERING_MS = 300;
const ANNOUNCEMENT_MS = 500;
const EXPANDING_MS = 400;

const prefersReducedMotion = (): boolean => {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
};

// 読み込み前後で高さが変わると説明文の位置が動くため、録画と同じ比率を先に確保する。
// 低い画面では動画を縮め、要点をスクロールせずに読めるようにする。360px は動画以外の部分とダイアログの余白の高さ。
const VIDEO_STYLE = {
    width: "min(100%, max(320px, calc((100vh - 360px) * 1.6)))", alignSelf: "center", aspectRatio: "8 / 5", border: "1px solid", borderColor: "divider", borderRadius: 1
} as const;

export default TutorialDialog;
