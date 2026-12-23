/**
 * The two addresses every branch carries: the page a printed code opens and the
 * PNG of that code. Absolute, because the owner app shows them without knowing
 * which host is serving.
 */
export function publicBase(): string {
  return (process.env.PUBLIC_BASE_URL ?? 'https://stylek-api.onrender.com').replace(/\/+$/, '');
}

export function branchLinks(branch: { id: string; slug?: string | null }): {
  publicPageUrl: string;
  qrImageUrl: string;
} {
  const base = publicBase();
  // The page address is the slug, because that is what a card prints; the image
  // URL keeps the UUID, because it is fetched by the app and never printed.
  const address = branch.slug ?? branch.id;
  return {
    publicPageUrl: `${base}/b/${address}`,
    qrImageUrl: `${base}/api/public/branches/${branch.id}/qr.png`,
  };
}
