/**
 * The sheet a centre prints from: the card at its real size, and one button.
 *
 * Nothing else is on the page, because the only thing that should reach the paper
 * is the card. The button's word is the one the app already uses for this action
 * («احفظ أو اطبع»), so the owner meets the same word here as on his phone.
 */
export const cardSheetHtml = (branchId: string | null): string => {
  if (!branchId) {
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>STYLEK</title></head><body></body></html>`;
  }
  const card = `/api/public/branches/${branchId}/card.png`;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>STYLEK</title>
<style>
  html, body { margin: 0; padding: 0; background: #f4f1ec; }
  body { font-family: "Noto Naskh Arabic", system-ui, sans-serif; color: #1b1310; }
  .sheet { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 24px; }
  .card { width: 90mm; background: #fff; box-shadow: 0 2px 12px rgba(27,19,16,.12); }
  .card img { display: block; width: 100%; height: auto; }
  button { font: inherit; font-size: 16px; padding: 10px 22px; border: 0; border-radius: 10px;
           background: #1b1310; color: #f5efe6; cursor: pointer; }
  @media print {
    html, body { background: #fff; }
    .sheet { padding: 0; gap: 0; }
    .card { box-shadow: none; width: 90mm; }
    button { display: none; }
    @page { margin: 0; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="card"><img src="${card}?mm=90" alt=""></div>
    <button onclick="window.print()">اطبع</button>
  </div>
</body>
</html>`;
};
