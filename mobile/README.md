# Shipping to the App Store and Google Play

The mobile apps will be the same `web/` folder wrapped with [Capacitor](https://capacitorjs.com).
Nothing is installed yet. Config is in `../capacitor.config.json`.

## One-time setup (from the project root)

```bash
npm install @capacitor/core @capacitor/ios @capacitor/android
npm install -D @capacitor/cli
npx cap add ios        # needs Xcode
npx cap add android    # needs Android Studio
```

After each web change: `npx cap sync`, then `npx cap open ios` or `npx cap open android`.

In the native apps, recipe links are fetched directly (no CORS), so no relay is needed.
This has not been tested on a device yet.

## Before submitting

- [ ] Set `publicUrl` in `web/js/config.js`, or shared links will not work from the apps
- [ ] Add `@capacitor/share` (Android's in-app web view lacks the web share menu)
- [ ] Replace `com.example.deglutify` with your own app ID (it can't change after release)
- [ ] Apple Developer Program and Google Play Console accounts
- [ ] PNG app icons and splash screens (`@capacitor/assets` generates them)
- [ ] Privacy policy URL, plus the privacy labels / data safety forms
- [ ] Medical disclaimer visible in the app and the listing
- [ ] Add real native value (share-sheet "send to Deglutify", saved recipes). Apple can reject
      apps that are only a wrapped website.
- [ ] Review recipe-site terms and copyright for import and sharing features
