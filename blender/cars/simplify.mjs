// Called by kit.py: thins a mesh. The borders between regions and the way light falls on it are kept. Extra arguments: wanted number of triangles, flags (Prune, Permissive).
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready; const f = process.argv[2], b = readFileSync(f), n = b.readUInt32LE(0), k = b.readUInt32LE(4), err = b.readFloatLE(8), w = b.readFloatLE(12), at = b.buffer.slice(b.byteOffset + 16, b.byteOffset + b.length);
const P = new Float32Array(at, 0, n * 3), N = new Float32Array(at, n * 12, n * 3), I = new Uint32Array(at, n * 24, k), [out] = S.simplifyWithAttributes(I, P, 3, N, 3, [w, w, w], null, +(process.argv[3] ?? 0) * 3, err, ['ErrorAbsolute', ...process.argv.slice(4)]);
writeFileSync(f, Buffer.from(out.buffer, out.byteOffset, out.byteLength));
