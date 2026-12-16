/** Brand tokens, the same palette the app uses. */
const C = {
  espresso: '#4B3024',
  ink2: '#8A7871',
  gold: '#C89A52',
  goldText: '#AA8346',
  cream: '#F5EBDD',
  ivory: '#FFFCF7',
  beige: '#EAD8C2',
  line: '#EAD8C2',
};

const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export type PageData = {
  branchId: string;
  branchName: string;
  businessName: string;
  logoUrl: string | null;
  photos: string[];
  addressLines: string[];
  phone: string | null;
  hours: { weekday: string; text: string }[];
  services: { id: string; nameAr: string; priceEgp: string | null }[];
  mapUrl: string | null;
  /** True when the branch cannot be shown; the page then says so and nothing else. */
  unavailable?: boolean;
};

/** The branch page: server-rendered, Arabic, right to left, readable with no JavaScript. */
export function renderBranchPage(d: PageData): string {
  if (d.unavailable) {
    return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" />
<title>ستايلك</title>
<style>body{margin:0;background:${C.ivory};color:${C.espresso};font-family:system-ui,-apple-system,"Segoe UI",Cairo,Tahoma,sans-serif;
display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center}</style>
</head><body><p>المركز مش متاح دلوقتي. جرّب تاني بعد شوية.</p></body></html>`;
  }
  const title = `${esc(d.branchName)} – ${esc(d.businessName)} | ستايلك`;
  const photos = d.photos.length
    ? `<h2>صور المركز</h2>
    <div class="photos">${d.photos.map((src) => `<img src="${esc(src)}" alt="" loading="lazy" />`).join('')}</div>`
    : '';
  const services = d.services.length
    ? `<h2>الخدمات والأسعار</h2>
    <ul class="services">${d.services
      .map(
        (s) =>
          `<li><span class="name">${esc(s.nameAr)}</span>${
            s.priceEgp ? `<span class="price">${esc(s.priceEgp)} جنيه</span>` : ''
          }</li>`,
      )
      .join('')}</ul>`
    : `<h2>الخدمات والأسعار</h2><p class="muted">المركز لسه مضافش خدماته.</p>`;
  const hours = d.hours.length
    ? `<h2>مواعيد العمل</h2>
    <ul class="hours">${d.hours.map((h) => `<li><span>${esc(h.weekday)}</span><span>${esc(h.text)}</span></li>`).join('')}</ul>`
    : `<h2>مواعيد العمل</h2><p class="muted">مواعيد العمل مش متاحة، كلم المركز.</p>`;
  const address = `<h2>العنوان</h2>
    <p class="address">${d.addressLines.map((line) => esc(line)).join('<br />')}</p>
    ${d.phone ? `<p class="phone"><a href="tel:${esc(d.phone)}" dir="ltr">${esc(d.phone)}</a></p>` : ''}
    ${d.mapUrl ? `<p><a class="map" href="${esc(d.mapUrl)}" rel="noreferrer">افتح الخريطة</a></p>` : ''}`;
  const serviceOptions = d.services.length
    ? `<label for="service">الخدمة اللي عايزها</label>
      <select id="service" name="service">
        ${d.services.map((s) => `<option value="${esc(s.id)}">${esc(s.nameAr)}</option>`).join('')}
      </select>`
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>${title}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: ${C.ivory}; color: ${C.espresso};
         font-family: system-ui, -apple-system, "Segoe UI", Cairo, Tahoma, sans-serif; line-height: 1.6; }
  main { max-width: 640px; margin: 0 auto; padding: 18px 16px 40px; }
  header { text-align: center; padding: 10px 0 6px; }
  header img.logo { max-height: 72px; max-width: 70%; }
  h1 { font-size: 20px; margin: 10px 0 2px; }
  .sub { color: ${C.ink2}; font-size: 14px; margin: 0 0 14px; }
  h2 { font-size: 15px; margin: 22px 0 8px; color: ${C.goldText}; }
  .actions { display: grid; gap: 10px; margin: 16px 0 4px; }
  .btn { display: block; width: 100%; text-align: center; border: 0; border-radius: 12px;
         padding: 14px 16px; font-size: 16px; font-weight: 600; text-decoration: none; cursor: pointer; }
  .btn.primary { background: ${C.espresso}; color: ${C.ivory}; }
  .btn.gold { background: ${C.gold}; color: ${C.espresso}; }
  .photos { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .photos img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 10px; background: ${C.cream}; }
  ul { list-style: none; margin: 0; padding: 0; }
  .services li, .hours li { display: flex; justify-content: space-between; gap: 12px;
    padding: 9px 12px; background: #fff; border: 1px solid ${C.line}; border-radius: 10px; margin-bottom: 6px; }
  .services .price { color: ${C.goldText}; font-weight: 600; white-space: nowrap; }
  .address, .muted { color: ${C.ink2}; margin: 0 0 6px; }
  .phone a { color: ${C.espresso}; font-weight: 600; }
  form { background: #fff; border: 1px solid ${C.line}; border-radius: 12px; padding: 14px; margin-top: 10px; }
  label { display: block; font-size: 14px; margin: 10px 0 6px; }
  input, select { width: 100%; padding: 12px; font-size: 16px; border: 1px solid ${C.line};
                  border-radius: 10px; background: ${C.ivory}; color: ${C.espresso}; }
  .ticket { margin-top: 12px; padding: 14px; border-radius: 12px; background: ${C.cream}; display: none; }
  .ticket.show { display: block; }
  .ticket .number { font-size: 22px; font-weight: 700; }
  .ticket .note { color: ${C.ink2}; font-size: 14px; margin-top: 6px; }
  .error { color: #a42121; font-size: 14px; margin-top: 10px; display: none; }
  .error.show { display: block; }
  footer { text-align: center; color: ${C.ink2}; font-size: 12px; margin-top: 26px; }
</style>
</head>
<body>
<main>
  <header>
    ${d.logoUrl ? `<img class="logo" src="${esc(d.logoUrl)}" alt="${esc(d.businessName)}" />` : ''}
    <h1>${esc(d.branchName)}</h1>
    <p class="sub">${esc(d.businessName)}</p>
  </header>

  <div class="actions">
    <button class="btn gold" id="take-ticket" type="button">خد تذكرة دور</button>
  </div>

  <div id="ticket-form-wrap" style="display:none">
    <form id="ticket-form">
      <label for="name">اسمك</label>
      <input id="name" name="name" autocomplete="name" maxlength="80" required />
      ${serviceOptions}
      <div style="height:12px"></div>
      <button class="btn primary" type="submit">خد رقمك</button>
      <p class="error" id="error"></p>
    </form>
    <div class="ticket" id="ticket">
      <div class="number" id="ticket-number"></div>
      <div class="note">خليك قريب من المحل، هننادي على رقمك.</div>
    </div>
  </div>

  ${photos}
  ${services}
  ${hours}
  ${address}

  <footer>ستايلك</footer>
</main>
<script>
(function () {
  var branchId = ${JSON.stringify(d.branchId)};
  var openBtn = document.getElementById('take-ticket');
  var wrap = document.getElementById('ticket-form-wrap');
  var form = document.getElementById('ticket-form');
  var errorBox = document.getElementById('error');
  var ticketBox = document.getElementById('ticket');
  var messages = {
    NAME_REQUIRED: 'اكتب اسمك الأول.',
    QUEUE_CLOSED: 'الدور كامل النهاردة. جرّب تاني بعد شوية أو كلم المحل.',
    BRANCH_NOT_FOUND: 'المركز مش متاح دلوقتي. جرّب تاني بعد شوية.',
    SERVICE_NOT_FOUND: 'المركز مش متاح دلوقتي. جرّب تاني بعد شوية.'
  };
  openBtn.addEventListener('click', function () {
    wrap.style.display = 'block';
    openBtn.style.display = 'none';
    document.getElementById('name').focus();
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    errorBox.className = 'error';
    var body = { name: document.getElementById('name').value };
    var service = document.getElementById('service');
    if (service) body.serviceId = service.value;
    fetch('/api/public/branches/' + branchId + '/queue/ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result.ok) {
        var code = (result.data && result.data.error && result.data.error.code) || '';
        errorBox.textContent = messages[code] || messages.BRANCH_NOT_FOUND;
        errorBox.className = 'error show';
        return;
      }
      var d = result.data;
      form.style.display = 'none';
      ticketBox.className = 'ticket show';
      document.getElementById('ticket-number').textContent = d.ahead > 0
        ? 'رقمك ' + d.ticketNumber + '. قدامك ' + d.ahead + '، والانتظار حوالي ' + d.estimatedWaitMinutes + ' دقيقة.'
        : 'رقمك ' + d.ticketNumber + '. إنت اللي بعدهم.';
    }).catch(function () {
      errorBox.textContent = messages.BRANCH_NOT_FOUND;
      errorBox.className = 'error show';
    });
  });
})();
</script>
</body>
</html>`;
}
