import { type ReactNode, useState } from "react";
import { t } from "../i18n";

export function TemplateEditorTabs({
  prefix,
  sections,
}: {
  prefix: string;
  sections: { id: string; label: string; content: ReactNode }[];
}) {
  const [selected, setSelected] = useState("general");
  return (
    <>
      <div
        role="tablist"
        aria-label={t("Vorlageneinstellungen")}
        className="application-tabs template-editor-tabs"
      >
        {sections.map(({ id, label }, index) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${prefix}-tab-${id}`}
            aria-controls={`${prefix}-panel-${id}`}
            aria-selected={selected === id}
            tabIndex={selected === id ? 0 : -1}
            onClick={() => setSelected(id)}
            onKeyDown={(event) => {
              const count = sections.length;
              const target = {
                ArrowRight: (index + 1) % count,
                ArrowLeft: (index + count - 1) % count,
                Home: 0,
                End: count - 1,
              }[event.key];
              if (target === undefined) return;
              event.preventDefault();
              const next = sections[target]?.id;
              if (!next) return;
              setSelected(next);
              document.getElementById(`${prefix}-tab-${next}`)?.focus();
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {sections.map(({ id, content }) => (
        <div
          key={id}
          role="tabpanel"
          id={`${prefix}-panel-${id}`}
          aria-labelledby={`${prefix}-tab-${id}`}
          hidden={selected !== id}
        >
          {content}
        </div>
      ))}
    </>
  );
}
