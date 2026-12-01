# Switching on the real map (MapTiler)

**Status: not done. No MapTiler account or key exists, nothing has been paid for, and nothing in the repository contains a key.** Until you do this, the Explore page shows the list, and a clearly labelled placeholder map appears only in local and test runs. In staging and production, with no key, there is simply no map: the list is the whole page.

Everything on the code side is built and tested against a fictional key and a stubbed tile host (`tests/integration/maptiler.test.ts`, `tests/e2e/maptiler.spec.ts`, `tests/unit/maptiler-check.test.ts`). What is **not** verified is the live service itself: that has to be you, with the check at step 5.

## Steps

1. **Check you may use it.** MapTiler's free plan is limited to non-commercial use (their [terms](https://www.maptiler.com/terms/cloud/)). Confirm with MapTiler that a charity pilot qualifies, and read the current monthly limits on their [pricing page](https://www.maptiler.com/cloud/pricing/). A third-party summary from June 2026 gives 5,000 sessions and 100,000 requests a month on the free plan, with maps stopping when it runs out; treat that as unverified until you have read the pricing page yourself. Nothing here adds a paid service.
2. **Create the account** (use multi-factor sign-in) and, under **API keys**, create **one key per environment** (staging, production). Name them so you can tell them apart.
3. **Restrict each key to your site.** In the key's settings, set **Allowed HTTP origins** to the exact public address of that environment, for example `https://map.example.org`. Without this, anyone who views the page source can spend your quota. (Setting an allowed User-Agent as well applies both rules together, which a browser cannot satisfy: use origins only.)
4. **Put the key and style in the configuration.** In `apps/public/wrangler.jsonc`, in the `staging` and `production` blocks, replace `OWNER_SUPPLIED` for `MAPTILER_KEY` with that environment's key, and set `MAP_STYLE_ID` to the id of the map you chose in your MapTiler account (the default is `streets-v4`, the id used in MapTiler's own raster tile example). A browser key is not a secret in the usual sense (it is visible to visitors, which is why step 3 matters), so it is a plain variable, not a `wrangler secret`. `npm run verify-config -- --deploy` refuses to pass while any `OWNER_SUPPLIED` remains.
5. **Check it works, from your own computer, before deploying:**

   ```sh
   read -s MAPTILER_KEY && export MAPTILER_KEY      # type the key; nothing is shown or saved in your history
   PUBLIC_ORIGIN=https://map.example.org MAP_STYLE_ID=streets-v4 npm run check:maptiler -- --yes
   ```

   It makes two tile requests with your key (they count towards your quota) and prints `PASS` or `FAIL` with a plain reason for each: a tile loads for your site address, and the key **refuses** a different site address. If the second says the key is not restricted, go back to step 3. It never prints the key, and it refuses to run in CI.
6. **Set a usage alert** in your MapTiler account (an email at, say, 70% of the monthly quota) so a busy month does not surprise you.
7. **Look at it.** Deploy to staging (your decision, B-10), open Explore on a phone and a laptop, and check the map is calm enough for the people you built it for. **The choice of base map style is provisional until co-design**: the style is one variable, so changing it later is a one-line edit.

## What the product does with it (already built)

- **Tiles:** raster tiles from `https://api.maptiler.com/maps/<style>/{z}/{x}/{y}.png?key=...`, zoom 8 to 18, restricted to the city bounds. No geocoding, no tile proxying, no other provider.
- **Content-security-policy:** the tile host is allowed on the Explore page **only**. Every other page, and every API response, keeps the strict policy (asserted per route).
- **Attribution:** "© MapTiler" and "© OpenStreetMap contributors" are always visible on the map and link to their copyright pages, as the terms require.
- **Pins:** real buttons you can reach with the keyboard, each named "Place, kind. Show this place in the list".
- **The list is the complete alternative.** A "Skip the map and go to the list" link comes first, the list has everything the map has, and **Map | List** switches between them.
- **If tiles fail** (key restricted, quota used up, offline): after three failed tiles a plain message says "The map pictures could not load. The pins and the list still work." with a **Try again** button; nothing is blocked.
- **Taking the map away:** delete the `MAPTILER_KEY` value in staging or production and the page shows the list only.
