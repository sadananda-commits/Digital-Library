"use client";
import type { ReactNode } from "react";
import { LIBRARY_HREF } from "@/lib/links";

/* Full-screen layout: fixed top, scrolling-only-if-needed middle, fixed bottom buttons */
export function Screen({ top, children, bottom }: { top: ReactNode; children: ReactNode; bottom?: ReactNode }) {
  return (
    <div className="wzfull">
      <div className="wztop">{top}</div>
      <div className="wzbody">{children}</div>
      {bottom && <div className="wznav">{bottom}</div>}
    </div>
  );
}

type Props = {
  title: string; step: number; total: number; children: ReactNode;
  onBack: () => void; backLabel?: string; onNext: () => void; nextLabel?: string; busy?: boolean;
  libraryLink?: boolean; /* shows "📚 Library" (teachers and students) */
};

/* One question per screen with a progress bar and Back / Next */
export default function WizardShell(p: Props) {
  return (
    <Screen
      top={<>
        {p.libraryLink && <a className="stbtn small wzlib" href={LIBRARY_HREF}>📚 Library</a>}
        <div className="wzmeta">{p.title}</div>
        <div className="wzbar"><i style={{ width: `${(p.step / p.total) * 100}%` }} /></div>
        <div className="wzstep">Step {p.step} of {p.total}</div>
      </>}
      bottom={<>
        <button type="button" className="wzbtn ghost" onClick={p.onBack} disabled={p.busy}>{p.backLabel ?? "← Back"}</button>
        <button type="button" className="wzbtn" onClick={p.onNext} disabled={p.busy}>
          {p.busy ? "Saving…" : p.nextLabel ?? "Next →"}
        </button>
      </>}>
      <div className="wzcenter">{p.children}</div>
    </Screen>
  );
}
