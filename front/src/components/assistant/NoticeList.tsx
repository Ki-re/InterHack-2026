import { useTranslation } from "@/contexts/LanguageContext";
import { text, type Speaker } from "@/domain/sentences";
import type { Notice } from "@/domain/types";

type NoticeListProps = {
  notices: readonly Notice[];
  today: Date;
  onOpen: (notice: Notice) => void;
};

function renderField(value: Notice["title"], speaker: Speaker): string {
  return typeof value === "string" ? value : text(value, speaker).replace(/\*/g, "");
}

/** Delegate notifications list; unread items use dot+bold plus hidden unread text (D656). */
export function NoticeList({ notices, today, onOpen }: NoticeListProps) {
  const { t, language } = useTranslation();
  const speaker = { t, today, language };

  return (
    <ul className="nl scr">
      {notices.map((notice) => (
        <li key={notice.id} className={notice.unread ? "un" : undefined}>
          <button type="button" id={`n${notice.id}`} onClick={() => onOpen(notice)}>
            <b>{renderField(notice.title, speaker)}</b>
            {notice.unread && <i className="sr">{` (${t("ui.shell.unread_one")})`}</i>}
            <span>{renderField(notice.body, speaker)}</span>
            <time>{t(`time.${notice.ago.unit}_ago`, { n: notice.ago.n })}</time>
          </button>
        </li>
      ))}
    </ul>
  );
}
