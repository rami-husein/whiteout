// Chaikin corner-cutting smoothing (TDD P2.3). Pure and worker-safe:
// + - * / only, no DOM, no Date/random.

export function chaikin(pts: Float32Array, closed: boolean, passes: number): Float32Array {
  if (passes <= 0 || pts.length < 4) {
    return pts.slice();
  }

  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    const n = cur.length / 2;
    if (n < 2) {
      return cur.slice();
    }

    if (closed) {
      const out = new Float32Array(n * 2 * 2);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const j = i + 1 === n ? 0 : i + 1;
        const x0 = cur[i * 2];
        const y0 = cur[i * 2 + 1];
        const x1 = cur[j * 2];
        const y1 = cur[j * 2 + 1];
        out[o++] = 0.75 * x0 + 0.25 * x1;
        out[o++] = 0.75 * y0 + 0.25 * y1;
        out[o++] = 0.25 * x0 + 0.75 * x1;
        out[o++] = 0.25 * y0 + 0.75 * y1;
      }
      cur = out;
    } else {
      const segments = n - 1;
      const out = new Float32Array((segments * 2 + 2) * 2);
      let o = 0;
      // Keep the first endpoint.
      out[o++] = cur[0];
      out[o++] = cur[1];
      for (let i = 0; i < segments; i++) {
        const x0 = cur[i * 2];
        const y0 = cur[i * 2 + 1];
        const x1 = cur[(i + 1) * 2];
        const y1 = cur[(i + 1) * 2 + 1];
        out[o++] = 0.75 * x0 + 0.25 * x1;
        out[o++] = 0.75 * y0 + 0.25 * y1;
        out[o++] = 0.25 * x0 + 0.75 * x1;
        out[o++] = 0.25 * y0 + 0.75 * y1;
      }
      // Keep the last endpoint.
      out[o++] = cur[(n - 1) * 2];
      out[o] = cur[(n - 1) * 2 + 1];
      cur = out;
    }
  }

  return cur;
}
