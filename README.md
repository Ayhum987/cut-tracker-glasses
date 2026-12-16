# Cut tracker for Meta Ray-Ban Display

A web app for the Meta Ray-Ban Display glasses:

* Calories and protein left today, with targets that follow your steps and weekly weight check-ins
* Snap a meal for an AI estimate, snap a nutrition label, or scan a barcode (Open Food Facts)
* Type what you ate, edit or fix any entry, and ask questions about your day
* Food log, steps and weight are saved on the glasses (local storage)

## Setup (Vercel)

1. Import this repo into Vercel (no build settings needed).
2. In the Vercel project, add two environment variables:
   * `ANTHROPIC_API_KEY`: your key from console.anthropic.com
   * `APP_PASSCODE`: any passcode you pick
3. Deploy, then add the Vercel URL to your glasses in the Meta AI app (Developer Mode, App connections, Add a Web App).
4. On the glasses, open Body, then AI passcode, and type the same passcode once.

The API key stays on the server in `api/ai.js` and never reaches the glasses. Barcode data comes from Open Food Facts. The barcode reader in `vendor/` is ZXing (MIT license).
