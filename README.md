# Oathkeeper

A pixel habit game: Habitica meets Tamagotchi. This is the GitHub Pages build of the app, which also runs as a Claude artifact.

## Use it
1. Open the site on your phone and computer.
2. **iPhone:** in Safari, tap Share → **Add to Home Screen**. **Mac:** in Safari, File → **Add to Dock** (or install from Chrome's address bar).
3. Sign in with Google. Your save is kept on your account and syncs between your devices.

New players are added as testers by hand for now, so ask Sean before signing in.

## Your save
- Your save lives on your Oathkeeper account. Only you can read it.
- Each device also keeps its own copy, so the app works offline and syncs when it's back online.
- The account keeps past versions of your save. Settings → Save data → **Saved on your account** lists them and can restore one.
- If two devices changed things while out of sync, the saves are combined, nothing thrown away. If anything looks wrong, the app asks which save to keep.

## Updates
New versions are a new `index.html` pushed to this repo. Your save is never stored in the repo, and the app upgrades old saves automatically. With an internet connection the newest version loads; offline, the last version opens from the cache.

## Files
- `index.html`: the whole app
- `version.json`: the current build, which the app checks for updates
- `sw.js`: offline support
- `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon*.png`: home-screen install
- `supabase/functions/push`: the server function that sends phone notifications
