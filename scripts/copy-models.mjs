// The trackers' files come from their npm packages. Copying them into public/
// means the page loads everything from its own site and nothing from anyone else's.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const trackers = {
  hands: ['hands.js', 'hands.binarypb', 'hand_landmark_full.tflite', 'hands_solution'],
  pose: ['pose.js', 'pose_web.binarypb', 'pose_landmark_lite.tflite', 'pose_solution'],
  face_mesh: ['face_mesh.js', 'face_mesh.binarypb', 'face_mesh_solution'],
};
const runtime = ['_packed_assets.data', '_packed_assets_loader.js', '_simd_wasm_bin.js', '_simd_wasm_bin.wasm', '_simd_wasm_bin.data', '_wasm_bin.js', '_wasm_bin.wasm'];

rmSync('public/trackers', { recursive: true, force: true });
for (const [name, files] of Object.entries(trackers)) {
  mkdirSync(`public/trackers/${name}`, { recursive: true });
  for (const file of files.flatMap((f) => (f.endsWith('_solution') ? runtime.map((part) => f + part) : [f]))) {
    cpSync(`node_modules/@mediapipe/${name}/${file}`, `public/trackers/${name}/${file}`);
  }
}
