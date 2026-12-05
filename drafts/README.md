# Drafts

Work that is kept here for later and is **not used by the site**.

## new-themes-globals.css

A copy of `app/globals.css` from around 1 December 2026 (uploaded on 3 December), with three new themes added:

- **Verdant**: green, emerald and gold (headline font Cinzel)
- **Crimson**: crimson, ruby and gold (headline font Cormorant)
- **Nebula**: deep violet and starlight (headline font Orbitron)

It also has some small polish: border-colour transitions on cards and panels, a softer win glow on the dice
read-out, and a scrolling theme menu.

It can't replace `app/globals.css` as it stands. It predates Coral, poker, the dice range meter and the operator
screens, so swapping it in would remove their styling. To finish the three themes, they also need:

- the three headline fonts in `app/fonts` and `app/layout.tsx`
- background and panel artwork: `public/themes/{verdant,crimson,nebula}-deco.svg` and `panel-{verdant,crimson,nebula}.svg`
- memory-card sets in `public/cards/{verdant,crimson,nebula}/`
- entries in `lib/themes.ts` so they appear in the theme menu

The new theme blocks can then be copied into `app/globals.css` next to the existing themes.
