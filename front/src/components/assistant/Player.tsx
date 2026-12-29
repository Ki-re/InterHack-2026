import { useEffect, useState } from "react";

import { useDrawer } from "@/components/alert/Drawer";
import { useToast } from "@/components/shell/Toast";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { useWorkspace } from "@/workspace/WorkspaceContext";

type PlayerProps = {
  id?: string;
  labelKey: string;
  resetKey?: string | number;
};

/** Simulated sample audio toggle: 6 s duration, silent, disabled notice when signed in (D475, D723). */
export function Player({ id, labelKey, resetKey }: PlayerProps) {
  const { t } = useTranslation();
  const { mode } = useWorkspace();
  const { muted } = useDrawer();
  const toast = useToast();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
  }, [muted, resetKey]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(false), 6000);
    return () => window.clearTimeout(timer);
  }, [playing]);

  if (muted) return null;

  function handleClick() {
    if (mode !== "demo") {
      toast(t("demo.tts_disabled"));
      return;
    }
    setPlaying((current) => !current);
  }

  return (
    <button type="button" className="play" id={id} onClick={handleClick}>
      <Icon name={playing ? "stop" : "play"} />
      {t(playing ? "ui.voice.stop_sample" : labelKey)}
    </button>
  );
}

/** Shared mute toggle for sample assistant answers (D470). */
export function MuteButton({ id }: { id: string }) {
  const { t } = useTranslation();
  const { muted, toggleMute } = useDrawer();

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      id={id}
      aria-pressed={muted}
      aria-label={t("audio.mute")}
      title={t(muted ? "audio.unmute" : "audio.mute")}
      onClick={toggleMute}
    >
      <Icon name={muted ? "mute" : "vol"} />
    </Button>
  );
}
