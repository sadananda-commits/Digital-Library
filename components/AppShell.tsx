import type { ReactNode } from "react";

/* Compact, app-like screen for login and start: brand, title and content sit together at the top (no big empty areas) */
export default function AppShell({ title, right, children, footer }: {
  title?: ReactNode; right?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="appshell">
      <div className="appcard">
        <div className="apphead">
          <div className="lgbrand"><span className="lgmark">📚</span><b>Little Library</b></div>
          {right}
        </div>
        {title && <h2 className="apptitle">{title}</h2>}
        {children}
        {footer && <div className="appfoot">{footer}</div>}
      </div>
    </div>
  );
}
