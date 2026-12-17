import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

export function ZoneNavigation({
  title,
  active,
  open,
  children,
}: {
  title: string;
  active: boolean;
  open: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const expanded = active && !collapsed;
  return (
    <div className="zone-branch">
      <div className="zone-heading">
        <button
          type="button"
          className={active ? "nav-item active" : "nav-item"}
          aria-current={active ? "location" : undefined}
          onClick={() => {
            setCollapsed(false);
            open();
          }}
        >
          {title}
        </button>
        <button
          type="button"
          className="zone-toggle"
          aria-label={t(
            expanded
              ? "Menü einklappen: {{name}}"
              : "Menü ausklappen: {{name}}",
            { name: title },
          )}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            if (!active) open();
            setCollapsed(expanded);
          }}
        >
          <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
        </button>
      </div>
      <div className="zone-links" id={id} hidden={!expanded}>
        {children}
      </div>
    </div>
  );
}
