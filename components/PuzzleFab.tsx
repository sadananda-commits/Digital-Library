"use client";
import { usePathname } from "next/navigation";

/* Puzzle button on every screen. Hidden on the puzzle itself and where the top row already has it. */
export default function PuzzleFab() {
  const path = usePathname();
  return (<>
    <style>{`.pzfab{position:fixed;left:14px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:40;padding:11px 16px;border-radius:99px;background:linear-gradient(135deg,#f472b6,#7c3aed);color:#fff;font-weight:800;text-decoration:none;box-shadow:0 8px 22px #7c3aed66}body:has(.pztop) .pzfab{display:none}.dbfab{position:fixed;left:14px;bottom:calc(136px + env(safe-area-inset-bottom,0px));z-index:60;padding:11px 16px;border-radius:99px;background:#1e1b4b;color:#fff;font-weight:800;text-decoration:none;box-shadow:0 8px 22px #0004}`}</style>
    {path !== "/puzzle" && <a className="pzfab" href="/puzzle">🧩 Puzzle</a>}
    {path !== "/start" && path !== "/login" && <a className="dbfab" href="/start">🏠 Dashboard</a>}
  </>);
}
