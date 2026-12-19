# AR Trigger Studio

Main page (`index.html`): anyone can scan a trigger picture, upload a .glb model, then Preview it or open it in AR.
The trigger and model are saved on that person's own phone (browser storage). Nothing is uploaded to any server.

Pages
- `index.html` + `app.bundle.js` - the main app. `src/app.js` is its readable source.
- `marker.html` - your Akuaba lesson setup (private link: add `?preset=akuaba` to the site address). Uses the printed marker `akuaba-marker-A4.pdf` (15 cm).
- `table.html` - Akuaba on any table with Apple/Android AR (pinch to resize), not linked from the main page.
- `doll.glb`, `doll.usdz` - the Akuaba model.
- `lib/` - AR.js, A-Frame, camera file and Draco decoder (saved locally so pages do not depend on other sites).

iPhone: use Safari. Android: Chrome. The site must be opened over https.
Model: "Akuaba Fertility Doll Ghana" by Varldskulturmuseerna, Sketchfab, CC BY.
