/** Site themes. The CSS for each lives in app/globals.css under :root[data-theme="..."]. */
export const THEME_KEY = "theme";

export const THEMES = [
  { id: "gold", name: "Gold", blurb: "Black and gold", swatch: "linear-gradient(135deg, #07090f 0 46%, #d9a728 47% 100%)" },
  { id: "icy", name: "Icy", blurb: "Light blue and white", swatch: "linear-gradient(135deg, #ffffff 0 42%, #bfe3fa 43% 70%, #0a8ad0 71% 100%)" },
  { id: "chroma", name: "Chroma", blurb: "Glowing rainbow ribbons over darkness", swatch: "linear-gradient(135deg, #17181c 0 30%, transparent 30%), conic-gradient(from 200deg, #ff4d8d, #ffab5e, #ffd470, #8be58d, #34e5c4, #3b82f6, #8b5cf6, #ff4d8d)" },
  { id: "tropical", name: "Tropical Lux", blurb: "Turquoise, gold, marble and crimson", swatch: "linear-gradient(135deg, #050c0c 0 22%, #f4efe2 23% 29%, #26c9b0 30% 54%, #d8b56a 55% 78%, #c5273e 79% 100%)" },
  { id: "sunset", name: "Sunset", blurb: "Orange, pink and golden hour", swatch: "linear-gradient(135deg, #ff7a9c 0%, #ff9f68 48%, #ffd36b 100%)" },
  { id: "coral", name: "Coral", blurb: "Coral, blush and gold on midnight navy", swatch: "linear-gradient(135deg, #0d1226 0 36%, #ff8f7a 37% 68%, #d49a3a 69% 100%)" },
  { id: "vip", name: "Onyx VIP", blurb: "Unlocked for operators and leaderboard leaders", swatch: "linear-gradient(135deg, #07080c 0 40%, #e8d3a0 41% 74%, #aeb8cc 75% 100%)" },
  { id: "verdant", name: "Verdant", blurb: "Green, emerald and gold", swatch: "linear-gradient(135deg, #05110c 0 40%, #8fd18a 41% 74%, #d9a728 75% 100%)" },
  { id: "crimson", name: "Crimson", blurb: "Crimson, ruby and gold", swatch: "linear-gradient(135deg, #160a0f 0 40%, #d94f5f 41% 74%, #e8d3a0 75% 100%)" },
  { id: "nebula", name: "Nebula", blurb: "Deep violet and starlight", swatch: "linear-gradient(135deg, #0a0618 0 40%, #8b5cf6 41% 74%, #d9a728 75% 100%)" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

// VIP is unlocked by the session response, so the boot script never applies a saved VIP theme.
const NON_DEFAULT = THEMES.filter((t) => t.id !== "gold" && t.id !== "vip").map((t) => t.id);

/** Runs in <head> before first paint so a saved theme never flashes the default. */
export const THEME_BOOT =
  `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});` +
  `if(${JSON.stringify(NON_DEFAULT)}.indexOf(t)>-1)document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;
