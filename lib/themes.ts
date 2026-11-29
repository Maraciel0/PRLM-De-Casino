/** Site themes. The CSS for each lives in app/globals.css under :root[data-theme="..."]. */
export const THEME_KEY = "theme";

export const THEMES = [
  { id: "gold", name: "Gold", blurb: "Black and gold", swatch: "linear-gradient(135deg, #07090f 0 46%, #d9a728 47% 100%)" },
  { id: "icy", name: "Icy", blurb: "Light blue and white", swatch: "linear-gradient(135deg, #ffffff 0 42%, #bfe3fa 43% 70%, #0a8ad0 71% 100%)" },
  { id: "chroma", name: "Chroma", blurb: "Full spectrum", swatch: "conic-gradient(from 200deg, #34e5c4, #8be58d, #ffd470, #ffab5e, #1f8cff, #34e5c4)" },
  { id: "lagoon", name: "Lagoon", blurb: "Teal, turquoise and a little red", swatch: "linear-gradient(135deg, #03191c 0 34%, #2ee6c5 35% 72%, #ff5b5b 73% 100%)" },
  { id: "sunset", name: "Sunset", blurb: "Orange, pink and golden hour", swatch: "linear-gradient(135deg, #ff7a9c 0%, #ff9f68 48%, #ffd36b 100%)" },
  { id: "vip", name: "Onyx VIP", blurb: "Black, champagne and platinum", swatch: "linear-gradient(135deg, #07080c 0 40%, #e8d3a0 41% 74%, #aeb8cc 75% 100%)" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const NON_DEFAULT = THEMES.filter((t) => t.id !== "gold").map((t) => t.id);

/** Runs in <head> before first paint so a saved theme never flashes the default. */
export const THEME_BOOT =
  `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});` +
  `if(${JSON.stringify(NON_DEFAULT)}.indexOf(t)>-1)document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;
