import { useState, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";

const MAX_QUESTION_LENGTH = 500;

type ComposerProps = {
  prefix: "d" | "a";
  clinicName: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onSubmit: (question: string) => void;
};

/** Assistant question form with 500-character limit and sample disclaimer (D474). */
export function Composer({ prefix, clinicName, inputRef, onSubmit }: ComposerProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");

  return (
    <div className="cmp">
      <form
        className="ask"
        data-f="ask"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = value.trim().slice(0, MAX_QUESTION_LENGTH);
          if (!trimmed) {
            inputRef.current?.focus();
            return;
          }
          onSubmit(trimmed);
          setValue("");
          inputRef.current?.focus({ preventScroll: true });
        }}
      >
        <Button
          type="button"
          variant="secondary"
          size="icon"
          id={`${prefix}mic`}
          aria-label={t("ui.voice.record_question")}
        >
          <Icon name="mic" />
        </Button>
        <input
          ref={inputRef}
          className="fld"
          id={`${prefix}in`}
          maxLength={MAX_QUESTION_LENGTH}
          aria-label={`${t("ui.ask.input_label")} ${clinicName}`}
          placeholder={t("ui.ask.placeholder")}
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button type="submit">{t("ai.send")}</Button>
      </form>
      <p className="note">{t("ai.demo_response.disclaimer")}</p>
    </div>
  );
}
