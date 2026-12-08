/**
 * JSON comprimido con gzip, con las APIs de compresión del navegador (también en Node 18+).
 *
 * Lo usan los documentos grandes de la base: el registro de `radarRuns` y, en la multipuesto, la
 * porción de la base usada y los *snapshots*. Comprimido, un documento queda lejos del límite de
 * 1 MiB y la base no indexa cada uno de sus campos.
 */

export async function gzipJson(value: unknown): Promise<{ readonly data: Uint8Array; readonly size: number }> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return { data: new Uint8Array(await new Response(stream).arrayBuffer()), size: json.byteLength };
}

export async function gunzipJson<T>(data: Uint8Array): Promise<T> {
  // La copia tiene su propio ArrayBuffer, como pide Blob (lo que viene de Firestore puede compartirlo).
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text()) as T;
}
