/* Small look-and-feel helpers shared by the study pages */

export const STATUS_ICON: Record<string, string> = {
  "Not Assigned": "⚪", "Assigned": "📌", "In Progress": "⏳", "Partially Done": "🌗", "Done": "✅",
};

const SUBJECTS: [RegExp, string][] = [
  [/math|algebra|geometry|arithmetic|calcul/i, "🧮"],
  [/english|grammar|literature|writing|reading|spelling/i, "📖"],
  [/danish|dansk|hindi|sanskrit|language|french|german|spanish|tamil|telugu/i, "🗣️"],
  [/science|physics|chemistry|biology|nature/i, "🔬"],
  [/history|social|civics|culture/i, "🏛️"],
  [/geograph|map|earth/i, "🌍"],
  [/art|draw|paint|craft|colou?r/i, "🎨"],
  [/music|song|singing|kirtan|harmonium|tabla/i, "🎵"],
  [/comput|coding|program|\bit\b|robot/i, "💻"],
  [/sport|pe\b|gym|yoga|swim|football|cricket|dance/i, "⚽"],
  [/gita|bhagavad|veda|scripture|philosoph|prayer|sloka|shloka|bhakti/i, "🕉️"],
  [/quiz|test|exam|revision/i, "🧠"],
];

/* an icon for a subject name, or a default for the row kind */
export function subjectIcon(subject: string, kind: "class" | "homework"): string {
  for (const [re, ico] of SUBJECTS) if (re.test(subject || "")) return ico;
  return kind === "class" ? "📘" : "📝";
}

export const initial = (name: string) => (name.trim()[0] || "?").toUpperCase();

/* a stable colour class av0..av5 for a name (avatars) */
export function avClass(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return "av" + (h % 6);
}
