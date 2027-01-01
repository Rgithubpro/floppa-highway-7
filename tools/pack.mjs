// Makes the models smaller (16-bit positions, 8-bit normals, shared vertices): node tools/pack.mjs [cars/miraz wheels ...]. Safe to run again after a Blender export.
import { readdirSync, statSync } from 'node:fs';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, weld } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS), only = process.argv.slice(2), files = only.length ? only.map(n => `public/models/${n}.glb`) : ['cockpit', 'wheels', 'traffic', 'heavy'].map(n => `public/models/${n}.glb`).concat(readdirSync('public/models/cars').map(f => `public/models/cars/${f}`)); let a = 0, b = 0;
await Promise.all(files.map(async f => { a += statSync(f).size; const d = (await io.read(f)).setLogger(new Logger(Logger.Verbosity.ERROR)); await d.transform(weld(), dedup({ propertyTypes: [PropertyType.ACCESSOR] }), quantize({ quantizePosition: 14, quantizeNormal: 8 }), prune({ keepLeaves: true, keepExtras: true })); await io.write(f, d); b += statSync(f).size; }));
console.log(`${files.length} files: ${(a / 1e6).toFixed(1)} MB -> ${(b / 1e6).toFixed(1)} MB`);
