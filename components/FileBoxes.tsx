"use client";
import { Thumb, isImg } from "@/components/ImageViewer";

type F = { id: string; file_name: string; file_path: string; created_at?: string };

/* Two boxes side by side, like the table view: the teacher's files (questions) and the student's files (answers).
   Photos show as thumbnails at once; other files are links. */
export default function FileBoxes<T extends F>(p: {
  leftLabel: string; rightLabel: string; left: T[]; right: T[];
  leftEmpty?: string; rightEmpty?: string;
  thumbs: Record<string, string>; rot: Record<string, number>;
  onRotate: (id: string, d: number) => void;
  onView: (title: string, list: T[], f: T) => void;
  onOpen: (f: T) => void;
}) {
  const boxes: [string, T[], string][] = [
    [p.leftLabel, p.left, p.leftEmpty ?? "Nothing attached"],
    [p.rightLabel, p.right, p.rightEmpty ?? "Nothing uploaded yet"],
  ];
  return (
    <div className="upcols formfiles">
      {boxes.map(([label, list, empty]) => {
        const pics = list.filter((f) => isImg(f.file_name) && p.thumbs[f.id]);
        const others = list.filter((f) => !pics.includes(f));
        return (
          <div key={label} className="upbox">
            <div className="uphd">{label}{list.length ? ` (${list.length})` : ""}</div>
            {list.length === 0 && <div className="stnone">{empty}</div>}
            {pics.length > 0 && (
              <div className="thgrid">
                {pics.map((f) => (
                  <Thumb key={f.id} url={p.thumbs[f.id]} name={f.file_name} deg={p.rot[f.id] ?? 0}
                    onRotate={(d) => p.onRotate(f.id, d)} onOpen={() => p.onView(label, pics, f)} />
                ))}
              </div>
            )}
            {others.map((f) => (
              <div key={f.id} className="ansfile">
                <button type="button" className="stlink" onClick={() => p.onOpen(f)}>📄 {f.file_name}</button>
                {f.created_at && <small>{new Date(f.created_at).toLocaleString()}</small>}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
