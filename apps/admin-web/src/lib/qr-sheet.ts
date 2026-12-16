/**
 * The printable sheet a centre puts on its counter: the business name above, the
 * code in the middle, the branch name under it. One page, A4, nothing to trim.
 *
 * The code is drawn at 120mm with an 18mm page margin, so the four-module quiet
 * zone survives a printer that cannot print to the edge.
 */
export function printBranchCode(opts: { apiBase: string; businessName: string; branchName: string; branchId: string }) {
  const origin = opts.apiBase.replace(/\/api\/?$/, '');
  const qrUrl = `${origin}/api/public/branches/${opts.branchId}/qr.png?size=1024`;
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<title>${esc(opts.branchName)}</title>
<style>
  @page { size: A4 portrait; margin: 18mm; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { font-family: system-ui, -apple-system, "Segoe UI", Cairo, Tahoma, sans-serif; }
  .sheet { height: 261mm; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .business { font-size: 26pt; font-weight: 700; margin: 0 0 12mm; line-height: 1.3; }
  .qr { width: 120mm; height: 120mm; display: block; }
  .branch { font-size: 20pt; font-weight: 600; margin: 12mm 0 0; line-height: 1.3; }
  @media print { .sheet { height: auto; min-height: 250mm; } }
</style></head>
<body>
  <div class="sheet">
    <p class="business">${esc(opts.businessName)}</p>
    <img class="qr" src="${qrUrl}" alt="" />
    <p class="branch">${esc(opts.branchName)}</p>
  </div>
  <script>window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 300); });</script>
</body></html>`;
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
