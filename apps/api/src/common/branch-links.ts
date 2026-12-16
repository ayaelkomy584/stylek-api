/**
 * The two addresses every branch carries: the page a printed code opens and the
 * PNG of that code. Absolute, because the owner app shows them without knowing
 * which host is serving.
 */
export function publicBase(): string {
  return (process.env.PUBLIC_BASE_URL ?? 'https://stylek-api.onrender.com').replace(/\/+$/, '');
}

export function branchLinks(branchId: string): { publicPageUrl: string; qrImageUrl: string } {
  const base = publicBase();
  return {
    publicPageUrl: `${base}/b/${branchId}`,
    qrImageUrl: `${base}/api/public/branches/${branchId}/qr.png`,
  };
}
