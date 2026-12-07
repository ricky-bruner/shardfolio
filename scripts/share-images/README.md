# Share images

The link preview (`src/app/opengraph-image.png`) and Apple home-screen icon
(`src/app/apple-icon.png`) are committed as plain PNGs, because GitHub Pages
serves Next's generated image routes without a file extension (and so with the
wrong content type).

These files are the code that drew them. To re-render after a design change:

1. Copy `opengraph-image.tsx`, `apple-icon.tsx` and `brand-art.tsx` into
   `src/app/`, and move the two `.png` files (and `opengraph-image.alt.txt`)
   out of the way.
2. Download Bricolage Grotesque ExtraBold (OFL, Google Fonts) somewhere outside
   the repo and run `SHARE_FONT=/path/to/font.ttf npx next build`.
3. Copy `out/opengraph-image` and `out/apple-icon` back to `src/app/` as
   `.png` files, and remove the `.tsx` copies from `src/app/` again.

Keep the art abstract: no Displate artwork in images we host.
