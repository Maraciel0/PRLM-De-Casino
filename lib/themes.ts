/** Site themes. The CSS for each lives in app/globals.css under :root[data-theme="..."]. */
export const THEME_KEY = "theme";

export const THEMES = [
  { id: "gold", name: "Gold", blurb: "Black, gold and a sunburst", swatch: "linear-gradient(135deg, #07090f 0 38%, #d9a728 39% 52%, #f2c14a 53% 60%, #07090f 61% 100%)" },
  { id: "icy", name: "Icy", blurb: "Frosted blue and silver fans", swatch: "linear-gradient(135deg, #ffffff 0 38%, #bfe3fa 39% 54%, #0a8ad0 55% 64%, #ffffff 65% 100%)" },
  { id: "chroma", name: "Chroma", blurb: "Dark grey with rainbow ribbons", swatch: "linear-gradient(135deg, #17181c 0 30%, transparent 30%), conic-gradient(from 200deg, #ff4d8d, #ffab5e, #ffd470, #8be58d, #34e5c4, #3b82f6, #8b5cf6, #ff4d8d)" },
  { id: "tropical", name: "Tropical Lux", blurb: "Emerald, gold and crimson palms", swatch: "linear-gradient(135deg, #050c0c 0 28%, #d8b56a 29% 42%, #26c9b0 43% 66%, #c5273e 67% 100%)" },
  { id: "sunset", name: "Sunset", blurb: "Plum, peach and gilded arches", swatch: "linear-gradient(135deg, #2a1024 0 30%, #ff7a9c 31% 50%, #ffb45c 51% 76%, #ffd36b 77% 100%)" },
  { id: "vip", name: "Onyx VIP", blurb: "Onyx, champagne and platinum", swatch: "linear-gradient(135deg, #07080c 0 36%, #e8d3a0 37% 58%, #aeb8cc 59% 74%, #07080c 75% 100%)" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

// VIP is unlocked by the session response, so the boot script never applies a saved VIP theme.
const NON_DEFAULT = THEMES.filter((t) => t.id !== "gold" && t.id !== "vip").map((t) => t.id);

/** Runs in <head> before first paint so a saved theme never flashes the default. */
export const THEME_BOOT =
  `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});` +
  `if(${JSON.stringify(NON_DEFAULT)}.indexOf(t)>-1)document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;
