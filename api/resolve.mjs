import { handleApi } from './_shared.mjs';
export default function handler(req, res) {
  return handleApi(req, res, new URL('/api/resolve', 'http://localhost'));
}
