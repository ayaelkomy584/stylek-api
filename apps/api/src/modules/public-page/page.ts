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
  /** The branch's own clock, so the day buttons match what the shop calls today. */
  timezone?: string;
  /** Sunday-first weekday names, the same ones the app and the hours list use. */
  weekdays?: string[];
  /** Weekdays the branch actually opens; the day chips offer only these. */
  openWeekdays?: number[];
  /** Minutes of notice the booking itself requires, so the page offers no less. */
  leadMinutes?: number;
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
  const serviceChips = (id: string) =>
    d.services.length
      ? `<label>${'الخدمة اللي عايزها'}</label>
      <div class="chips" id="${id}">
        ${d.services
          .map(
            (s) =>
              `<button type="button" class="chip" data-id="${esc(s.id)}" aria-pressed="false">${esc(s.nameAr)}</button>`,
          )
          .join('')}
      </div>`
      : '';
  const serviceOptions = d.services.length
    ? `<label for="service">الخدمة اللي عايزها</label>
      <select id="service" name="service">
        ${d.services.map((s) => `<option value="${esc(s.id)}">${esc(s.nameAr)}</option>`).join('')}
      </select>`
    : '';

  const bookingServiceOptions = d.services.length
    ? `<label for="b-service">الخدمة اللي عايزها</label>
      <select id="b-service" name="service">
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
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
  .chip { border: 1px solid ${C.line}; background: ${C.ivory}; color: ${C.espresso}; border-radius: 10px;
          padding: 9px 12px; font-size: 15px; cursor: pointer; }
  .chip[aria-pressed="true"] { background: ${C.espresso}; color: ${C.ivory}; border-color: ${C.espresso}; }
  .chip[disabled] { opacity: .45; cursor: default; }
  .btn[disabled] { opacity: .5; }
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
    ${d.services.length ? '<button class="btn gold" id="book-appointment" type="button">احجز ميعاد</button>' : ''}
    <button class="btn primary" id="take-ticket" type="button">خد تذكرة دور</button>
  </div>

  <div id="booking-form-wrap" style="display:none">
    <form id="booking-form">
      <label for="b-name">اسمك</label>
      <input id="b-name" name="name" autocomplete="name" maxlength="80" required />
      <label for="b-phone">رقم موبايلك</label>
      <input id="b-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20"
             pattern="[0-9+][0-9 +\-()]{6,19}" required />
      ${serviceChips('b-services')}
      <div class="chips" id="b-days"></div>
      <div class="chips" id="b-slots"></div>
      <p class="muted" id="b-slots-note" style="display:none"></p>
      <div style="height:12px"></div>
      <button class="btn primary" id="b-submit" type="submit" disabled>ابعت طلب الحجز</button>
      <p class="error" id="b-error"></p>
      <!-- The number already has an account: the app is where that person signs
           in, so the page hands them to it instead of leaving them stuck. -->
      <div id="b-open-app" style="display:none;margin-top:10px">
        <a class="btn primary" id="b-open-app-link" href="#">افتح التطبيق</a>
      </div>
    </form>
    <div class="ticket" id="b-done">
      <div class="note">تم استلام طلبك. المركز هيكلمك يأكد الميعاد.</div>
    </div>
  </div>

  <div id="ticket-form-wrap" style="display:none">
    <form id="ticket-form">
      <label for="name">اسمك</label>
      <input id="name" name="name" autocomplete="name" maxlength="80" required />
      ${serviceChips('t-services')}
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
  /** The services whose chips are pressed, in the order they were picked. */
  function pickedServices(groupId) {
    var group = document.getElementById(groupId);
    if (!group) return [];
    return Array.prototype.filter
      .call(group.children, function (chip) { return chip.getAttribute('aria-pressed') === 'true'; })
      .map(function (chip) { return chip.getAttribute('data-id'); });
  }
  function wireChips(groupId, onChange) {
    var group = document.getElementById(groupId);
    if (!group) return;
    Array.prototype.forEach.call(group.children, function (chip) {
      chip.addEventListener('click', function () {
        var on = chip.getAttribute('aria-pressed') === 'true';
        chip.setAttribute('aria-pressed', on ? 'false' : 'true');
        if (onChange) onChange(pickedServices(groupId));
      });
    });
  }
  wireChips('t-services');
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
    var picked = pickedServices('t-services');
    var body = { name: document.getElementById('name').value };
    if (picked.length) { body.serviceIds = picked; body.serviceId = picked[0]; }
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
        : 'رقمك ' + d.ticketNumber + '. إنت الأول.';
    }).catch(function () {
      errorBox.textContent = messages.BRANCH_NOT_FOUND;
      errorBox.className = 'error show';
    });
  });

  // Booking from the page: a name, a phone, a service and a time. No account.
  var tz = ${JSON.stringify(d.timezone ?? 'Africa/Cairo')};
  var weekdays = ${JSON.stringify(d.weekdays ?? [])};
  var openWeekdays = ${JSON.stringify(d.openWeekdays ?? [0, 1, 2, 3, 4, 5, 6])};
  var bookBtn = document.getElementById('book-appointment');
  var bWrap = document.getElementById('booking-form-wrap');
  var bForm = document.getElementById('booking-form');
  var bError = document.getElementById('b-error');
  var bDays = document.getElementById('b-days');
  var bSlots = document.getElementById('b-slots');
  var bNote = document.getElementById('b-slots-note');
  var bSubmit = document.getElementById('b-submit');
  var bServiceGroup = 'b-services';
  var chosenSlot = null;
  // The same two hours the booking itself enforces, so nothing is offered and
  // then refused.
  var LEAD_MINUTES = ${JSON.stringify(d.leadMinutes ?? 120)};
  var bookingMessages = {
    NAME_REQUIRED: 'اكتب اسمك الأول.',
    SLOT_TOO_SOON: 'المواعيد اللي في الساعتين الجايين مش متاحة للحجز من هنا. اختار ميعاد بعد كده.',
    SLOT_TAKEN: 'الميعاد ده اتحجز قبلك بلحظة. اختار ميعاد تاني.',
    BRANCH_NOT_FOUND: 'المركز مش متاح دلوقتي. جرّب تاني بعد شوية.',
    SERVICE_NOT_FOUND: 'المركز مش متاح دلوقتي. جرّب تاني بعد شوية.',
    NOT_ACCEPTING: 'المركز مش متاح دلوقتي. جرّب تاني بعد شوية.',
    // The number already belongs to an account, so the page cannot book for it.
    // It sits right above the button that opens the app, so the two read as one
    // instruction: sign in there, then book.
    PHONE_HAS_ACCOUNT: 'الرقم ده عليه حساب. سجّل دخولك من التطبيق عشان تحجز.',
    // A name that is blank or one character never reaches the server's own
    // checks; the validation layer refuses it first.
    VALIDATION_FAILED: 'اكتب اسمك.'
  };

  var bOpenApp = document.getElementById('b-open-app');
  var bOpenAppLink = document.getElementById('b-open-app-link');

  function showBookingError(text, code) {
    bError.textContent = text;
    bError.className = 'error show';
    // A phone that already has an account cannot book from this page: the
    // person has to finish in the app, so give them the way there.
    if (code === 'PHONE_HAS_ACCOUNT') {
      bOpenAppLink.setAttribute('href', 'stylek://branch/' + encodeURIComponent(branchId));
      bOpenApp.style.display = 'block';
    }
  }

  /** The shop's own calendar day, not the phone's. */
  function dayKey(offsetDays) {
    var when = new Date(Date.now() + offsetDays * 86400000);
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(when);
    var out = {};
    parts.forEach(function (part) { out[part.type] = part.value; });
    return out.year + '-' + out.month + '-' + out.day;
  }

  function dayLabel(key) {
    var bits = key.split('-');
    var weekday = weekdays[new Date(key + 'T12:00:00Z').getUTCDay()] || '';
    return weekday + ' ' + Number(bits[2]) + '/' + Number(bits[1]);
  }

  function loadSlots(key) {
    var picked = pickedServices(bServiceGroup);
    if (!picked.length) { bSlots.innerHTML = ''; bSubmit.disabled = true; return; }
    chosenSlot = null;
    bSubmit.disabled = true;
    bSlots.innerHTML = '';
    bNote.style.display = 'none';
    var url = '/api/public/branches/' + branchId + '/availability?date=' + encodeURIComponent(key)
      + '&serviceId=' + encodeURIComponent(picked[0])
      + '&leadMinutes=' + LEAD_MINUTES;
    fetch(url).then(function (res) { return res.json(); }).then(function (data) {
      var free = (data.slots || []).filter(function (slot) { return slot.available; });
      if (!free.length) {
        if (data.reasonAr) { bNote.textContent = data.reasonAr; bNote.style.display = 'block'; }
        return;
      }
      free.forEach(function (slot) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.setAttribute('aria-pressed', 'false');
        chip.textContent = slot.localTime;
        chip.addEventListener('click', function () {
          chosenSlot = slot;
          bSubmit.disabled = false;
          Array.prototype.forEach.call(bSlots.children, function (other) {
            other.setAttribute('aria-pressed', other === chip ? 'true' : 'false');
          });
        });
        bSlots.appendChild(chip);
      });
    }).catch(function () { showBookingError(bookingMessages.BRANCH_NOT_FOUND); });
  }

  if (bookBtn) {
    bookBtn.addEventListener('click', function () {
      bWrap.style.display = 'block';
      bookBtn.style.display = 'none';
      openBtn.style.display = 'none';
      wrap.style.display = 'none';
      bDays.innerHTML = '';
      var firstOpen = true;
      for (var i = 0; i < 7; i += 1) {
        (function (offset) {
          var key = dayKey(offset);
          // A day the branch is shut is not offered as a date at all.
          if (openWeekdays.indexOf(new Date(key + 'T12:00:00Z').getUTCDay()) < 0) return;
          var isFirst = firstOpen;
          firstOpen = false;
          var chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'chip';
          chip.setAttribute('aria-pressed', isFirst ? 'true' : 'false');
          chip.textContent = dayLabel(key);
          chip.addEventListener('click', function () {
            Array.prototype.forEach.call(bDays.children, function (other) {
              other.setAttribute('aria-pressed', other === chip ? 'true' : 'false');
            });
            loadSlots(key);
          });
          bDays.appendChild(chip);
          if (isFirst) loadSlots(key);
        })(i);
      }
      document.getElementById('b-name').focus();
    });

    wireChips(bServiceGroup, function () { loadSlots(dayKey(0)); });

    bForm.addEventListener('submit', function (event) {
      event.preventDefault();
      bError.className = 'error';
      if (!chosenSlot) return;
      bSubmit.disabled = true;
      var body = {
        name: document.getElementById('b-name').value,
        phone: document.getElementById('b-phone').value,
        serviceId: pickedServices(bServiceGroup)[0],
        serviceIds: pickedServices(bServiceGroup),
        startsAt: chosenSlot.startsAt
      };
      fetch('/api/public/branches/' + branchId + '/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      }).then(function (result) {
        if (!result.ok) {
          var code = (result.data && result.data.error && result.data.error.code) || '';
          showBookingError(bookingMessages[code] || bookingMessages.BRANCH_NOT_FOUND, code);
          bSubmit.disabled = false;
          return;
        }
        bForm.style.display = 'none';
        document.getElementById('b-done').className = 'ticket show';
      }).catch(function () {
        showBookingError(bookingMessages.BRANCH_NOT_FOUND);
        bSubmit.disabled = false;
      });
    });
  }
})();
</script>
</body>
</html>`;
}
