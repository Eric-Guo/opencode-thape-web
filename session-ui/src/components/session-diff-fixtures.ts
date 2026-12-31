import { formatPatch, OMIT_HEADERS, structuredPatch } from "diff"

export function snapshotPatch(file: string, before: string, after: string) {
  // Core's VcsPatch preserves trailing tabs on snapshot headers. jsdiff 10 drops them for empty labels.
  const header = `Index: ${file}\n${"=".repeat(67)}\n--- ${file}\t\n+++ ${file}\t\n`
  return header + formatPatch(structuredPatch(file, file, before, after, "", "", { context: Infinity }), OMIT_HEADERS)
}
