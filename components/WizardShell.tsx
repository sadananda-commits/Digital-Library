"use client";
import type { ReactNode } from "react";

type Props = {
  title: string; step: number; total: number; children: ReactNode;
  onBack: () => void; backLabel?: string; onNext: () => void; nextLabel?: string; busy?: boolean;
};

/* One question per screen: progress bar, big content area, fixed Back / Next buttons */
export default function WizardShell(p: Props) {
  return (
    <div className="wzwrap">
      <div className="wzcard">
        <div className="wzmeta">{p.title}</div>
        <div className="wzbar"><i style={{ width: `${(p.step / p.total) * 100}%` }} /></div>
        <div className="wzstep">Step {p.step} of {p.total}</div>
        {p.children}
      </div>
      <div className="wznav">
        <button type="button" className="wzbtn ghost" onClick={p.onBack} disabled={p.busy}>{p.backLabel ?? "← Back"}</button>
        <button type="button" className="wzbtn" onClick={p.onNext} disabled={p.busy}>
          {p.busy ? "Saving…" : p.nextLabel ?? "Next →"}
        </button>
      </div>
    </div>
  );
}
