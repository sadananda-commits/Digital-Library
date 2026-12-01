"use client";

export default function ReaderControls({ onBack, onPrev, onNext, canPrev, canNext, label, onNotes, onFit, fitLabel }: {
  onBack: () => void; onPrev: () => void; onNext: () => void; canPrev: boolean; canNext: boolean;
  label: string; onNotes?: () => void; onFit?: () => void; fitLabel?: string;
}) {
  return <>
    <div className="rc rc-left">
      <button aria-label="Back to library" title="Back to library" onClick={onBack}>☰</button>
      <button aria-label="Previous page" title="Previous page" disabled={!canPrev} onClick={onPrev}>‹</button>
    </div>
    <div className="rc rc-right"><button aria-label="Next page" title="Next page" disabled={!canNext} onClick={onNext}>›</button></div>
    <div className="rc rc-top">
      {onNotes && <button aria-label="Notes" title="Notes" onClick={onNotes}>📝</button>}
      {onFit && <button aria-label="Fit" title={fitLabel} onClick={onFit}>⤢</button>}
    </div>
    <div className="rc-label">{label}</div>
  </>;
}
