"use client";
import { usePathname } from "next/navigation";

/* Puzzle button on every screen. Hidden on the puzzle itself and where the top row already has it. */
export default function PuzzleFab() {
  if (usePathname() === "/puzzle") return null;
  return (<>
    <style>{`.pzfab{position:fixed;left:14px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:40;padding:11px 16px;border-radius:99px;background:linear-gradient(135deg,#f472b6,#7c3aed);color:#fff;font-weight:800;text-decoration:none;box-shadow:0 8px 22px #7c3aed66}body:has(.pztop) .pzfab{display:none}`}</style>
    <a className="pzfab" href="/puzzle">🧩 Puzzle</a>
  </>);
}
