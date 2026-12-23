// ONE list of models, used by both pages (index.html and marker.html).
// To add a model: put the .glb file in this folder, then add one line below.
//   id    = short name used in the link (letters/numbers, no spaces)
//   name  = what people see on the buttons
//   file  = the .glb file name (no spaces is safest)
//   usdz  = optional iPhone file for "AR on a table" (only the doll has one)
//   scale = optional size on the marker (1 = real size, 0.5 = half, 2 = double)
//   credit = optional credit line shown on the first page
window.MODELS = [
  { id: 'doll',  name: 'Akuaba doll',         file: 'doll.glb',                usdz: 'doll.usdz',
    credit: 'Akuaba Fertility Doll Ghana by V\u00e4rldskulturmuseerna, Sketchfab, CC BY' },
  { id: 'bust',  name: 'Nefertiti bust',      file: 'nefertiti_bust.glb',      scale: 0.5,
    credit: 'Nefertiti Bust by re1monsen, Sketchfab, CC BY (textures resized)' },
  { id: 'venus', name: 'Venus of Willendorf', file: 'venus_of_willendorf.glb', scale: 2.5,
    credit: 'Venus of Willendorf by Natural History Museum Vienna, Sketchfab, CC BY-NC (simplified)' },
  { id: 'pot',   name: 'Pot',                 file: 'pot.glb',                 scale: 2,
    credit: 'Pot 3D scanned by raguramkgr, Sketchfab, CC BY (simplified)' },
  { id: 'elorm', name: 'Elorm',               file: 'elorm.glb',               scale: 0.4 },
  { id: 'adom',  name: 'Adom Cocoa Stand',    file: 'adom_cocoa_stand.glb',    scale: 0.7 },
  { id: 'packaging1',     name: 'Packaging Lesson 1',      file: 'packaging_ar_lesson_1.glb',   scale: 0.7 },
  { id: 'mielle',         name: 'Mielle Label Lesson',     file: 'mielle_label_ar_lesson.glb' },
  { id: 'packagingstill', name: 'Packaging Still Model 1', file: 'packaging_still_model_1.glb' },
];
