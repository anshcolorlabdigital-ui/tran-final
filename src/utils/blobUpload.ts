const VERCEL_BLOB_TOKEN = 'vercel_blob_rw_SKGiN7aWZFaEOZlT_VCU0gBfKDlktMa8neBhJqOKccMqH1B';

/**
 * Uploads a QR code image file to Vercel Blob Storage and returns the public URL.
 */
export async function uploadQrToVercelBlob(file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const pathname = `qr-codes/${Date.now()}-${safeName}`;
  const endpoint = `https://blob.vercel-storage.com/${pathname}`;

  const response = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${VERCEL_BLOB_TOKEN}`,
      'x-api-version': '7',
      'x-content-type': file.type || 'image/png',
      'x-add-random-suffix': '1'
    },
    body: file
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Vercel Blob upload failed (${response.status}): ${errText}`);
  }

  const data = await response.json();
  if (!data || !data.url) {
    throw new Error('Vercel Blob response did not include a URL.');
  }

  return data.url as string;
}

/**
 * Normalizes and matches search text against space-separated tokens,
 * handling numbers and multiplication separators (*, x, ×) seamlessly.
 */
export function matchesSearchTokens(haystack: string, query: string): boolean {
  const q = query.toLowerCase().trim();
  if (!q) return true;

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s*[*×]\s*/g, 'x')
      .replace(/\s+/g, ' ')
      .trim();

  const normHaystack = normalize(haystack);
  const rawHaystack = haystack.toLowerCase();
  const tokens = normalize(q).split(' ').filter(Boolean);

  return tokens.every(token => normHaystack.includes(token) || rawHaystack.includes(token));
}
