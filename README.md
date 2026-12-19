# akuaba-ar

Akuaba doll AR for the classroom. Upload everything in this folder (keep the `lib` folder) and open the site over https.

- `index.html` - AR on any table (Apple AR Quick Look on iPhone, Scene Viewer on Android). Pinch to resize.
- `marker.html` - steadier mode: print `akuaba-marker-A4.pdf` (at 100% size), lay it on the table, point the camera at it. The doll stands on the marker and stays put while you walk around.
- `doll.glb` / `doll.usdz` - the model (Android+web / iPhone).
- `lib/` - AR.js and A-Frame, saved locally so the page does not depend on other websites.
- `akuaba-marker-A4.pdf` / `.png` - the marker to print (15 cm square). If you print it a different size, open `marker.html?size=12` (size in cm).

iPhone: open in Safari. Android: Chrome.

Model: "Akuaba Fertility Doll Ghana" by Varldskulturmuseerna, Sketchfab, CC BY.
