// The hand tracker's files come from its npm package. Copying them into public/
// means the page loads everything from its own site and nothing from anyone else's.
import { cpSync, mkdirSync } from 'node:fs';

const from = 'node_modules/@mediapipe/hands/';
const to = 'public/hand-tracker/';
mkdirSync(to, { recursive: true });
for (const file of [
  'hands.js', 'hands.binarypb', 'hand_landmark_full.tflite',
  'hands_solution_packed_assets.data', 'hands_solution_packed_assets_loader.js',
  'hands_solution_simd_wasm_bin.js', 'hands_solution_simd_wasm_bin.wasm', 'hands_solution_simd_wasm_bin.data',
  'hands_solution_wasm_bin.js', 'hands_solution_wasm_bin.wasm',
]) cpSync(from + file, to + file);
