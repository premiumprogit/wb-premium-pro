/* ============================================
   PREMIUM PRO CONTRACTORS — main.js
   ============================================ */

/* ── Meta Pixel (1307636911301905): eventos com eventID p/ dedupe (CAPI) ── */
window.mgMetaEventId = function (prefix) {
  return (prefix || 'ev') + '.' + Date.now() + '.' + Math.random().toString(36).slice(2, 10);
};
window.mgMetaTrack = function (name, params, eventId) {
  try {
    if (typeof window.fbq !== 'function') return null;
    var eid = eventId || window.mgMetaEventId(name.toLowerCase());
    window.fbq('track', name, params || {}, { eventID: eid });
    return eid;
  } catch (err) { return null; }
};
(function initMetaContactClicks() {
  var lastAt = 0;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = (a.getAttribute('href') || '').toLowerCase();
    var method = href.indexOf('tel:') === 0 ? 'phone'
      : (href.indexOf('wa.me/') !== -1 || href.indexOf('api.whatsapp.com') !== -1 || href.indexOf('whatsapp://') === 0) ? 'whatsapp' : '';
    if (!method) return;
    var now = Date.now();
    if (now - lastAt < 1500) return;
    lastAt = now;
    window.mgMetaTrack('Contact', { contact_method: method, lead_source: (window.MG_LEAD_SOURCE || 'site') });
  }, true);
})();

document.addEventListener('DOMContentLoaded', function () {

  /* ── Mobile Menu ── */
  const toggle = document.querySelector('.menu-toggle');
  const nav    = document.querySelector('.nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      const open = nav.classList.toggle('open');
      toggle.classList.toggle('active', open);
      toggle.setAttribute('aria-expanded', open);
    });
    document.addEventListener('click', function (e) {
      if (!toggle.contains(e.target) && !nav.contains(e.target)) {
        nav.classList.remove('open');
        toggle.classList.remove('active');
        toggle.setAttribute('aria-expanded', false);
      }
    });
  }

  /* ── FAQ Accordion ── */
  document.querySelectorAll('.faq__q').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const item = btn.closest('.faq__item');
      const isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq__item.open').forEach(function (el) {
        el.classList.remove('open');
      });
      if (!isOpen) item.classList.add('open');
    });
  });

  /* ── Reveal on Scroll ── */
  const reveals = document.querySelectorAll('.reveal');
  if (reveals.length) {
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          observer.unobserve(e.target);
        }
      });
    }, { threshold: 0.1 });
    reveals.forEach(function (el) { observer.observe(el); });
  }

  /* ── Sticky header shadow ── */
  const header = document.querySelector('.header');
  if (header) {
    window.addEventListener('scroll', function () {
      header.style.boxShadow = window.scrollY > 20
        ? '0 4px 20px rgba(0,0,0,.35)'
        : 'none';
    }, { passive: true });
  }

  /* ── Site forms → CRM webhook ── */
  const CRM_WEBHOOK_URL = window.PREMIUM_PRO_CRM_WEBHOOK_URL ||
    'https://mediagrowth-n8n.63kuy3.easypanel.host/webhook/premium-pro-site-lead';

  /* ── Rastreamento Google Ads/UTM: captura na chegada e persiste (first-touch) ──
     gclid/gbraid/wbraid sobrevivem entre cliques/páginas via sessionStorage, para
     chegarem ao CRM mesmo quando o lead navega antes de enviar o formulário. */
  var TRACK_KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  (function persistTrackingParams() {
    try {
      var params = new URLSearchParams(window.location.search);
      var store = JSON.parse(sessionStorage.getItem('ppTracking') || '{}');
      var changed = false;
      TRACK_KEYS.forEach(function (k) {
        var v = params.get(k);
        if (v && !store[k]) { store[k] = v; changed = true; } // first-touch: não sobrescreve
      });
      if (changed || !sessionStorage.getItem('ppTracking')) {
        sessionStorage.setItem('ppTracking', JSON.stringify(store));
      }
    } catch (e) { /* sessionStorage indisponível: segue sem persistir */ }
  })();
  function getTrackingParam(key) {
    var live = new URLSearchParams(window.location.search).get(key);
    if (live) return live;
    try { return (JSON.parse(sessionStorage.getItem('ppTracking') || '{}')[key]) || ''; }
    catch (e) { return ''; }
  }

  function detectLeadPlatform() {
    const url = window.location.href.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get('utm_source') || '').toLowerCase();
    const utmMedium = (params.get('utm_medium') || '').toLowerCase();

    if (utmSource.includes('google') || utmMedium.includes('cpc') || utmMedium.includes('ppc') || url.includes('google')) {
      return 'GOOGLE';
    }
    if (utmSource.includes('meta') || utmSource.includes('facebook') || utmSource.includes('instagram') || url.includes('meta')) {
      return 'META';
    }
    if (utmSource.includes('tiktok') || url.includes('tiktok')) return 'TIKTOK';
    if (utmSource.includes('linkedin') || url.includes('linkedin')) return 'LINKEDIN';
    return 'ORGANIC';
  }

  function getFormMessage(form, selector) {
    return form.querySelector(selector) || form.parentElement.querySelector(selector);
  }

  function getCheckedValue(form, name) {
    return form.querySelector('[name="' + name + '"]')?.checked ? 'yes' : 'no';
  }

  function normalizePhone(value) {
    const phone = (value || '').toString().trim();
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 10 ? phone : '';
  }

  // Enhanced conversions (Google Ads): guarda e-mail/telefone pra thank-you mandar como user_data
  function toE164US(value) {
    var d = (value || '').toString().replace(/\D/g, '');
    if (d.length === 10) return '+1' + d;
    if (d.length === 11 && d.charAt(0) === '1') return '+' + d;
    return '';
  }

  function storeEnhancedConversionData(payload) {
    try {
      var ud = {};
      var email = (payload.email || '').toString().replace(/\s+/g, '').toLowerCase();
      var phone = toE164US(payload.phone);
      if (email && email.indexOf('@') > 0) ud.email = email;
      if (phone) ud.phone_number = phone;
      if (ud.email || ud.phone_number) sessionStorage.setItem('mg_ec_user_data', JSON.stringify(ud));
    } catch (e) {}
  }

  function buildLeadPayload(form) {
    const formData = new FormData(form);
    const params = new URLSearchParams(window.location.search);
    const platform = detectLeadPlatform();
    const isCall = !!(form && form.hasAttribute('data-lead-call'));

    return {
      lead_type: isCall ? 'call' : 'form',
      name: (formData.get('name') || (isCall ? ('Call lead ' + (formData.get('phone') || '').toString().trim()) : '')).toString().trim(),
      email: (formData.get('email') || '').toString().trim(),
      phone: normalizePhone(formData.get('phone')),
      address: (formData.get('address') || '').toString().trim(),
      city: (formData.get('city') || window.MG_LEAD_CITY || formData.get('zip_town') || '').toString().trim(),
      zip: (formData.get('zip') || '').toString().replace(/\D/g, '').slice(0, 5),
      zip_town: (formData.get('zip_town') || '').toString().trim(),
      service_area: (formData.get('service_area') || '').toString().trim(),
      service: (formData.get('service') || window.MG_LEAD_SERVICE || (isCall ? 'Requested a call back' : '')).toString().trim(),
      budget: (formData.get('budget') || '').toString().trim(),
      timeline: (formData.get('timeline') || '').toString().trim(),
      homeowner: (formData.get('homeowner') || '').toString().trim(),
      contact_preference: (formData.get('contact_preference') || '').toString().trim(),
      message: (formData.get('message') || '').toString().trim(),
      how_did_you_hear: (formData.get('source') || '').toString().trim(),
      consent_transactional: getCheckedValue(form, 'consent_transactional'),
      consent_marketing: getCheckedValue(form, 'consent_marketing'),
      PLATAFORMA: platform,
      FONTE: window.location.href,
      source: (window.MG_LEAD_SOURCE || 'site'),
      source_detail: 'premiumprocontractors.com',
      tags: [(window.MG_LEAD_SOURCE || 'site'), 'premium pro', platform === 'ORGANIC' ? 'lp organic' : 'lp ' + platform.toLowerCase()].concat(window.MG_LEAD_SERVICE ? [window.MG_LEAD_SERVICE] : []).concat(window.MG_LEAD_CITY ? [window.MG_LEAD_CITY] : []).concat(isCall ? ['call', 'ligacao', 'callback'] : []).concat(formData.get('service_area') === 'out-of-area' ? ['out-of-area'] : []),
      pipeline_stage: 'Novos leads',
      page_name: document.title,
      page_path: window.location.pathname,
      utm_source: getTrackingParam('utm_source'),
      utm_medium: getTrackingParam('utm_medium'),
      utm_campaign: getTrackingParam('utm_campaign'),
      utm_content: getTrackingParam('utm_content'),
      utm_term: getTrackingParam('utm_term'),
      gclid: getTrackingParam('gclid'),
      gbraid: getTrackingParam('gbraid'),
      wbraid: getTrackingParam('wbraid'),
      fbclid: getTrackingParam('fbclid')
    };
  }

  /* ── Meta CAPI (26-11-26): o mesmo eventID do navegador vai pro webhook, pra o servidor mandar o Lead com dedup ── */
  function ppCookie(name) {
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }
  function addMetaMatchData(payload, eventId) {
    var fbclid = payload.fbclid || '';
    payload.event_id = eventId;
    payload.event_time = Math.floor(Date.now() / 1000);
    payload.event_source_url = window.location.href;
    payload.fbc = ppCookie('_fbc') || (fbclid ? ('fb.1.' + Date.now() + '.' + fbclid) : '');
    payload.fbp = ppCookie('_fbp');
    payload.client_user_agent = navigator.userAgent || '';
    return payload;
  }

  /* ── Envio reserva (MG 26-11-26): n8n falhou, deu erro ou passou de 8 s = o mesmo lead vai pro
     /api/lead-reserva.php (Hostinger), que tenta o n8n de novo e, se ele seguir fora, cria direto no GHL.
     n8n respondeu OK = nada muda (sem lead duplicado). ── */
  var PP_RESERVA_URL = window.PREMIUM_PRO_RESERVA_URL || '/api/lead-reserva.php';
  var PP_N8N_LIMITE_MS = 8000;

  async function ppSendReserva(payload, motivo) {
    var d = Object.assign({}, payload, { mg_reserva_motivo: motivo });
    const r = await fetch(PP_RESERVA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(d),
      keepalive: true
    });
    if (!r.ok) throw new Error('Reserva HTTP ' + r.status);
    try { if (window.gtag) window.gtag('event', 'lead_reserva', { lead_source: payload.source || 'site', motivo: motivo }); } catch (e) {}
  }

  async function sendLeadToCrm(payload) {
    if (!CRM_WEBHOOK_URL) {
      throw new Error('CRM webhook not configured');
    }
    if (!payload.mg_envio_id) payload.mg_envio_id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, PP_N8N_LIMITE_MS);
    var motivo = '';
    try {
      const response = await fetch(CRM_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctl ? ctl.signal : undefined
      });
      if (response.ok) return;
      motivo = 'http_' + response.status;
    } catch (err) {
      motivo = (err && err.name === 'AbortError') ? 'timeout' : 'rede';
    } finally {
      clearTimeout(timer);
    }
    await ppSendReserva(payload, motivo);
  }


  /* ── Pergunta de faixa de investimento (Bruno 04-11-26): etapa 2 de todo step-form, botões que avançam sozinhos ── */
  var PP_BUDGETS = ['Under $3,000', '$3,000 to $10,000', '$10,000 to $30,000', '$30,000 to $75,000', '$75,000+', 'Not sure yet'];
  function ppBudgetStyle() {
    if (document.getElementById('ppBudgetCss')) return;
    var st = document.createElement('style'); st.id = 'ppBudgetCss';
    st.textContent = '.pp-budget{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}' +
      '.pp-budget label{display:flex;align-items:center;justify-content:center;text-align:center;min-height:52px;padding:10px 12px;border:1.5px solid #d6d3d1;border-radius:10px;background:#fff;font-weight:600;font-size:.95rem;color:#161616;cursor:pointer;transition:border-color .15s,background .15s}' +
      '.pp-budget label:hover{border-color:#DC2626}' +
      '.pp-budget input{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px}' +
      '.pp-budget input:checked + span{color:#DC2626}' +
      '.pp-budget label.is-on{border-color:#DC2626;background:#fef2f2}' +
      '.pp-budget__hint{font-size:.85rem;color:#57534e;margin:4px 0 0}' +
      '.form-progress__steps{flex-wrap:nowrap}.form-progress__steps span{font-size:.72rem;white-space:nowrap}' +
      '.hero__grid>*{min-width:0}' +
      '@media(max-width:600px){.form-progress__steps span{display:flex;justify-content:center}.form-progress__steps span:not(.active){color:transparent}}' +
      '@media(max-width:380px){.pp-budget{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  }
  function addBudgetStep(form) {
    if (form.querySelector('[name="budget"]')) return;
    var steps = form.querySelectorAll('.form-step');
    if (!steps.length) return;
    ppBudgetStyle();
    var uid = 'b' + Math.random().toString(36).slice(2, 7);
    var opts = PP_BUDGETS.map(function (v, i) {
      return '<label for="' + uid + i + '"><input type="radio" name="budget" id="' + uid + i + '" value="' + v + '"' + (i === 0 ? ' required' : '') + '><span>' + v + '</span></label>';
    }).join('');
    var step = document.createElement('div');
    step.className = 'form-step';
    step.setAttribute('data-step', 'budget');
    step.innerHTML = '<div class="form__field"><label class="pp-budget__q">What budget range are you planning for? *</label>' +
      '<p class="pp-budget__hint">It helps us prepare the right options for your project.</p>' +
      '<div class="pp-budget" role="radiogroup">' + opts + '</div></div>';
    steps[0].parentNode.insertBefore(step, steps[0].nextSibling);
    var labels = form.querySelector('.form-progress__steps');
    if (labels && labels.children.length) {
      var sp = document.createElement('span'); sp.textContent = 'Budget';
      labels.insertBefore(sp, labels.children[1] || null);
      labels.style.gridTemplateColumns = 'repeat(' + labels.children.length + ', minmax(0, 1fr))';
    }
  }

  /* ── Filtro antes do orçamento (Claudiney 13-11-26): ZIP da obra (área atendida) + prazo ── */
  var PP_AREA = {
    'Peabody': ['01960', '01961'], 'Salem': ['01970', '01971'],
    'Lynn': ['01901', '01902', '01903', '01904', '01905', '01910'], 'Lynnfield': ['01940'],
    'Danvers': ['01923'], 'Beverly': ['01915', '01965'], 'Marblehead': ['01945'],
    'Swampscott': ['01907'], 'Saugus': ['01906'], 'Wakefield': ['01880'], 'Reading': ['01867'],
    'Stoneham': ['02180'], 'Andover': ['01810', '01812', '01899'], 'North Andover': ['01845'],
    'Topsfield': ['01983'], 'Rowley': ['01969'], 'Essex': ['01929'], 'Gloucester': ['01930', '01931'],
    'Rockport': ['01966'], 'Manchester-by-the-Sea': ['01944'], 'Newburyport': ['01950'],
    'Salisbury': ['01952'], 'Revere': ['02151'], 'Winthrop': ['02152'], 'Belmont': ['02478', '02479'],
    'Boston': ['02108', '02109', '02110', '02111', '02112', '02113', '02114', '02115', '02116', '02117', '02118',
      '02119', '02120', '02121', '02122', '02123', '02124', '02125', '02126', '02127', '02128', '02129', '02130',
      '02131', '02132', '02133', '02134', '02135', '02136', '02163', '02196', '02199', '02201', '02203', '02204',
      '02205', '02206', '02210', '02211', '02212', '02215', '02217', '02222', '02241', '02283', '02284'],
    'Woburn': ['01801', '01806', '01807', '01808', '01813', '01815', '01888'], 'Middleton': ['01949'],
    'Wilmington': ['01887']
  };
  var PP_ZIP_TOWN = {};
  Object.keys(PP_AREA).forEach(function (town) { PP_AREA[town].forEach(function (z) { PP_ZIP_TOWN[z] = town; }); });
  var PP_TIMELINES = ['Within 4 weeks', '1 to 3 months', '3+ months', 'Just researching'];
  /* ── Filtro de qualidade (Theo 24-11-26): a pessoa é dona do imóvel? Não bloqueia, só vai pro CRM ── */
  var PP_OWNERS = ['Yes, I own the home', 'No, I rent', 'Buying the home soon'];

  function ppFilterStyle() {
    if (document.getElementById('ppFilterCss')) return;
    var st = document.createElement('style'); st.id = 'ppFilterCss';
    st.textContent = '.pp-zip input{font-size:1.25rem;letter-spacing:3px;text-align:center;max-width:220px}' +
      '.pp-zip__msg{display:none;margin:10px 0 0;padding:10px 12px;border-radius:10px;font-size:.9rem;line-height:1.45}' +
      '.pp-zip__msg.is-in{display:block;background:#f0fdf4;color:#166534;border:1px solid #bbf7d0}' +
      '.pp-zip__msg.is-out{display:block;background:#fff7ed;color:#7c2d12;border:1px solid #fed7aa}' +
      '.pp-timeline{grid-template-columns:1fr 1fr}';
    document.head.appendChild(st);
  }

  function ppStepBefore(form, step, labelText) {
    var steps = Array.prototype.slice.call(form.querySelectorAll('.form-step'));
    var ref = null;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].querySelector('[name="name"],[name="phone"],[name="email"]')) { ref = steps[i]; break; }
    }
    if (!ref) ref = steps[steps.length - 1];
    var idx = steps.indexOf(ref);
    ref.parentNode.insertBefore(step, ref);
    var labels = form.querySelector('.form-progress__steps');
    if (labels && labels.children.length) {
      var sp = document.createElement('span'); sp.textContent = labelText;
      labels.insertBefore(sp, labels.children[idx] || null);
      labels.style.gridTemplateColumns = 'repeat(' + labels.children.length + ', minmax(0, 1fr))';
    }
  }

  function addZipStep(form) {
    if (form.querySelector('[name="zip"]')) return;
    if (!form.querySelector('.form-step')) return;
    ppFilterStyle();
    var uid = 'z' + Math.random().toString(36).slice(2, 7);
    var step = document.createElement('div');
    step.className = 'form-step';
    step.setAttribute('data-step', 'zip');
    step.innerHTML = '<div class="form__field pp-zip"><label for="' + uid + '">What is the ZIP code of the project? *</label>' +
      '<p class="pp-budget__hint">Our crew works across the North Shore and Greater Boston. This tells us if we can get to you.</p>' +
      '<input type="text" id="' + uid + '" name="zip" required inputmode="numeric" autocomplete="postal-code" maxlength="5" pattern="[0-9]{5}" placeholder="01960" title="Please enter a 5-digit ZIP code">' +
      '<input type="hidden" name="service_area" value="">' +
      '<input type="hidden" name="zip_town" value="">' +
      '<p class="pp-zip__msg" role="status" aria-live="polite"></p></div>';
    ppStepBefore(form, step, 'ZIP');
  }

  function addTimelineStep(form) {
    if (form.querySelector('[name="timeline"]')) return;
    if (!form.querySelector('.form-step')) return;
    ppBudgetStyle(); ppFilterStyle();
    var uid = 't' + Math.random().toString(36).slice(2, 7);
    var opts = PP_TIMELINES.map(function (v, i) {
      return '<label for="' + uid + i + '"><input type="radio" name="timeline" id="' + uid + i + '" value="' + v + '"' + (i === 0 ? ' required' : '') + '><span>' + v + '</span></label>';
    }).join('');
    var step = document.createElement('div');
    step.className = 'form-step';
    step.setAttribute('data-step', 'timeline');
    step.innerHTML = '<div class="form__field"><label class="pp-budget__q">When would you like to start? *</label>' +
      '<p class="pp-budget__hint">No pressure. It helps us plan the visit and the schedule.</p>' +
      '<div class="pp-budget pp-timeline" role="radiogroup">' + opts + '</div></div>';
    ppStepBefore(form, step, 'Timing');
  }

  function addHomeownerStep(form) {
    if (form.querySelector('[name="homeowner"]')) return;
    if (!form.querySelector('.form-step')) return;
    ppBudgetStyle(); ppFilterStyle();
    var uid = 'pp-owner-' + Math.random().toString(36).slice(2, 7) + '-';
    var opts = PP_OWNERS.map(function (v, i) {
      return '<label for="' + uid + i + '"><input type="radio" name="homeowner" id="' + uid + i + '" value="' + v + '"' + (i === 0 ? ' required' : '') + '><span>' + v + '</span></label>';
    }).join('');
    var step = document.createElement('div');
    step.className = 'form-step';
    step.setAttribute('data-step', 'homeowner');
    step.innerHTML = '<div class="form__field"><label class="pp-budget__q">Are you the homeowner? *</label>' +
      '<p class="pp-budget__hint">We ask so the right person is part of the estimate visit.</p>' +
      '<div class="pp-budget pp-owner" role="radiogroup">' + opts + '</div></div>';
    ppStepBefore(form, step, 'Owner');
  }

  function ppCheckZip(form, showOut) {
    var input = form.querySelector('[name="zip"]');
    if (!input) return true;
    var zip = (input.value || '').replace(/\D/g, '').slice(0, 5);
    if (input.value !== zip) input.value = zip;
    var msg = form.querySelector('.pp-zip__msg');
    var areaField = form.querySelector('[name="service_area"]');
    var townField = form.querySelector('[name="zip_town"]');
    if (zip.length < 5) {
      if (msg) { msg.className = 'pp-zip__msg'; msg.textContent = ''; }
      if (areaField) areaField.value = '';
      if (townField) townField.value = '';
      return false;
    }
    var town = PP_ZIP_TOWN[zip] || '';
    if (areaField) areaField.value = town ? 'in-area' : 'out-of-area';
    if (townField) townField.value = town;
    if (msg) {
      if (town) {
        msg.className = 'pp-zip__msg is-in';
        msg.textContent = 'Good news, we work in ' + town + '.';
      } else if (showOut) {
        msg.className = 'pp-zip__msg is-out';
        msg.textContent = 'Thanks for checking with us. ZIP ' + zip + ' is outside the area our crew covers today, so we may not be able to take this project. You can still send your request and we will let you know honestly if we can help.';
      } else {
        msg.className = 'pp-zip__msg'; msg.textContent = '';
      }
    }
    return !!town;
  }

  function initStepForm(form) {
    addBudgetStep(form);
    addZipStep(form);
    addTimelineStep(form);
    addHomeownerStep(form);
    const steps = Array.prototype.slice.call(form.querySelectorAll('.form-step'));
    const nav = form.querySelector('.form-nav');
    const prev = form.querySelector('.form-prev');
    const next = form.querySelector('.form-next');
    const progress = form.querySelector('.form-progress__bar span');
    const labels = Array.prototype.slice.call(form.querySelectorAll('.form-progress__steps span'));
    let current = 0;

    function showStep(index, skipFocus) {
      current = Math.max(0, Math.min(index, steps.length - 1));
      steps.forEach(function (step, stepIndex) {
        step.classList.toggle('active', stepIndex === current);
      });
      labels.forEach(function (label, labelIndex) {
        label.classList.toggle('active', labelIndex === current);
        label.classList.toggle('done', labelIndex < current);
      });
      if (progress) progress.style.width = ((current + 1) / steps.length * 100) + '%';
      if (nav) {
        nav.classList.toggle('is-first', current === 0);
        nav.classList.toggle('is-final', current === steps.length - 1);
      }
      // Sem foco automático ao carregar a página: o foco no load disparava form_start no GA4 em toda visita (MG 20-11-26)
      const firstField = skipFocus ? null : steps[current].querySelector('input, select, textarea');
      if (firstField) firstField.focus({ preventScroll: true });
    }

    function currentStepIsValid() {
      const fields = Array.prototype.slice.call(steps[current].querySelectorAll('input, select, textarea'));
      return fields.every(function (field) {
        return field.reportValidity();
      });
    }

    if (prev) {
      prev.addEventListener('click', function () {
        showStep(current - 1);
      });
    }

    // ZIP fora da área: no 1º "Next" mostra o aviso e segura; no 2º segue (lead marcado out-of-area)
    var zipWarned = '';
    function goNext() {
      if (!currentStepIsValid()) return;
      var zipInput = steps[current].querySelector('[name="zip"]');
      if (zipInput) {
        var inArea = ppCheckZip(form, true);
        if (!inArea && zipWarned !== zipInput.value) { zipWarned = zipInput.value; return; }
      }
      showStep(current + 1);
    }

    if (next) {
      next.addEventListener('click', goNext);
    }

    steps.forEach(function (step) {
      step.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && current < steps.length - 1) {
          event.preventDefault();
          goNext();
        }
      });
    });

    form.addEventListener('input', function (event) {
      var t = event.target;
      if (t && t.name === 'zip') {
        var inArea = ppCheckZip(form, false);
        if ((t.value || '').length === 5 && !inArea) { zipWarned = t.value; ppCheckZip(form, true); }
      }
    });

    form.addEventListener('change', function (event) {
      var t = event.target;
      if (t && (t.name === 'budget' || t.name === 'timeline')) {
        var group = t.closest('.pp-budget');
        if (group) Array.prototype.forEach.call(group.querySelectorAll('label'), function (l) { l.classList.toggle('is-on', l.contains(t)); });
        if (group && current < steps.length - 1) setTimeout(function () { showStep(current + 1); }, 180);
      }
    });

    showStep(0, true);
  }


  /* ── Destaque de CTAs e do formulário (Bruno 04-11-26) ── */
  (function ppCtaHighlight() {
    if (document.getElementById('ppCtaCss')) return;
    var st = document.createElement('style'); st.id = 'ppCtaCss';
    st.textContent =
      '@keyframes ppPulse{0%{box-shadow:0 0 0 0 rgba(220,38,38,.55)}70%{box-shadow:0 0 0 14px rgba(220,38,38,0)}100%{box-shadow:0 0 0 0 rgba(220,38,38,0)}}' +
      '.btn--primary{font-weight:800!important;letter-spacing:.2px;box-shadow:0 10px 24px -8px rgba(220,38,38,.65)!important;transform:translateZ(0);transition:transform .15s,box-shadow .15s,background .15s!important}' +
      '.btn--primary:hover{transform:translateY(-2px);box-shadow:0 14px 28px -8px rgba(220,38,38,.8)!important}' +
      'a.btn--primary[href*="estimate"],a.btn--primary[href*="#estimate"],.hero .btn--primary,.header .btn--primary{animation:ppPulse 2.4s ease-out infinite}' +
      '.btn--ghost:not(.form-prev),.btn--outline{background:#fff!important;color:#0A0A0A!important;border:2px solid #fff!important;font-weight:800!important}' +
      '.btn--ghost:not(.form-prev):hover,.btn--outline:hover{background:#F7F5F2!important}' +
      'section:not(.hero) .btn--outline{border-color:#0A0A0A!important}' +
      '.lead-card{position:relative;border:2px solid #DC2626!important;box-shadow:0 24px 60px -18px rgba(0,0,0,.55),0 0 0 6px rgba(220,38,38,.12)!important}' +
      '.lead-card::before{content:"FREE ESTIMATE IN 24H";position:absolute;top:-14px;left:50%;transform:translateX(-50%);background:#DC2626;color:#fff;font-weight:800;font-size:11px;letter-spacing:2px;padding:6px 14px;border-radius:999px;white-space:nowrap;box-shadow:0 6px 14px -6px rgba(220,38,38,.8)}' +
      '.pp-modal .lead-card::before{top:-12px}' +
      '.lead-card .form-submit{font-size:1.05rem!important;padding-top:16px!important;padding-bottom:16px!important}' +
      '@media (prefers-reduced-motion:reduce){.btn--primary{animation:none!important}}';
    document.head.appendChild(st);
    var addArrow = function () {
      Array.prototype.forEach.call(document.querySelectorAll('a.btn--primary'), function (b) {
        if (b.getAttribute('data-pp-arrow') || /\u2192|\u2794|\u279C/.test(b.textContent) || /^tel:/.test(b.getAttribute('href') || '')) return;
        b.setAttribute('data-pp-arrow', '1'); b.insertAdjacentHTML('beforeend', ' <span aria-hidden="true">\u2192</span>');
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addArrow); else addArrow();
  })();

  /* ── Lead popup (todos os CTAs abrem o mesmo step-form) ── */
  function leadCardHTML(prefix) {
    var p = prefix || 'pp';
    return '' +
      '<div class="lead-card__title">Get a Free Estimate</div>' +
      '<div class="lead-card__sub">Answer one question at a time. Your request goes straight to our team.</div>' +
      '<form data-feedback data-step-form action="#" method="POST">' +
        '<div class="form-progress" aria-label="Estimate request progress">' +
          '<div class="form-progress__bar"><span></span></div>' +
          '<div class="form-progress__steps"><span class="active">Service</span><span>Name</span><span>Phone</span><span>Email</span></div>' +
        '</div>' +
        '<div class="form-step active" data-step="0"><div class="form__field">' +
          '<label for="'+p+'-service">What do you need help with? *</label>' +
          '<select id="'+p+'-service" name="service" required>' +
            '<option value="">Select a service...</option>' +
            '<option>Kitchen Remodeling</option><option>Bathroom Remodeling</option>' +
            '<option>Home Additions</option><option>Interior Painting</option>' +
            '<option>Exterior Painting</option><option>Cabinet Painting</option>' +
            '<option>Carpentry &amp; Trim</option><option>Decks &amp; Patios</option>' +
            '<option>Drywall / Insulation / Plaster</option><option>Framing</option>' +
            '<option>Power Washing</option><option>Multiple Services</option>' +
          '</select></div></div>' +
        '<div class="form-step" data-step="1"><div class="form__field"><label for="'+p+'-name">What is your name? *</label><input type="text" id="'+p+'-name" name="name" required placeholder="John Smith" autocomplete="name"></div></div>' +
        '<div class="form-step" data-step="2"><div class="form__field"><label for="'+p+'-phone">What number should we call or text? *</label><input type="tel" id="'+p+'-phone" name="phone" required placeholder="(617) 555-0100" autocomplete="tel"></div></div>' +
        '<div class="form-step" data-step="3"><div class="form__field"><label for="'+p+'-email">What is your email? *</label><input type="email" id="'+p+'-email" name="email" required placeholder="john@email.com" autocomplete="email"></div>' +
          '<p class="form__note">By submitting, you agree to our <a href="/privacy-policy">Privacy Policy</a> and <a href="/terms">Terms &amp; Conditions</a>. We use your contact information only to respond to your request.</p></div>' +
        '<div class="form-nav">' +
          '<button class="btn btn--ghost form-prev" type="button">Back</button>' +
          '<button class="btn btn--primary btn--block form-next" type="button">Next</button>' +
          '<button class="btn btn--primary btn--block form-submit" type="submit">Send Request</button>' +
        '</div>' +
      '</form>' +
      '<div class="form__success" style="display:none;padding:20px 0;text-align:center;">' +
        '<p style="font-size:1.1rem;font-weight:700;color:#16a34a;margin-bottom:8px;">Request received.</p>' +
        '<p>Claudiney or our team will reach out within 24 hours. If you prefer to speak with us now, you can call directly.</p>' +
        '<div class="form__quick-actions"><a class="btn btn--primary btn--block" data-direct-dial="1" href="tel:' + (window.MG_CALL_NUMBER || '+19783547573') + '">Call Premium Pro</a></div>' +
      '</div>';
  }

  (function initLeadPopup() {
    if (document.getElementById('ppLeadOverlay')) return;
    var st = document.createElement('style');
    st.textContent =
      '.pp-overlay{position:fixed;inset:0;background:rgba(15,23,42,.72);z-index:9998;display:none;align-items:flex-start;justify-content:center;overflow-y:auto;padding:24px 16px}' +
      '.pp-overlay.open{display:flex}' +
      '.pp-modal{background:#fff;border-radius:16px;max-width:480px;width:100%;position:relative;box-shadow:0 24px 60px rgba(0,0,0,.35);margin:auto}' +
      '.pp-modal .lead-card{margin:0;box-shadow:none}' +
      '.pp-close{position:absolute;top:10px;right:14px;background:none;border:0;font-size:30px;line-height:1;color:#94a3b8;cursor:pointer;z-index:2}' +
      '.pp-close:hover{color:#0f172a}' +
      '.pp-call-fab{position:fixed;right:20px;bottom:88px;z-index:9997;width:56px;height:56px;border-radius:50%;background:#16a34a;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,.3);text-decoration:none}' +
      '.pp-call-fab:hover{filter:brightness(1.06)}';
    document.head.appendChild(st);

    var ov = document.createElement('div');
    ov.className = 'pp-overlay';
    ov.id = 'ppLeadOverlay';
    ov.innerHTML = '<div class="pp-modal" role="dialog" aria-modal="true" aria-label="Get a Free Estimate">' +
      '<button class="pp-close" type="button" aria-label="Close">&times;</button>' +
      '<div class="lead-card" style="padding:26px 22px">' + leadCardHTML('pp') + '</div></div>';
    document.body.appendChild(ov);

    function openPopup(e) { if (e) e.preventDefault(); ov.classList.add('open'); document.body.style.overflow = 'hidden'; }
    function closePopup() { ov.classList.remove('open'); document.body.style.overflow = ''; }
    ov.querySelector('.pp-close').addEventListener('click', closePopup);
    ov.addEventListener('click', function (e) { if (e.target === ov) closePopup(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePopup(); });
    window.PP_openLeadPopup = openPopup;

    // Todos os CTAs de conversão abrem o popup (site inteiro)
    var CTA_TXT = /free estimate|get (a )?(free )?(estimate|quote)|request (a |your )?(free )?(quote|estimate)|get started|book|schedule|contact us|start (your |my )?project/i;
    var els = document.querySelectorAll('a, button');
    Array.prototype.forEach.call(els, function (el) {
      if (el.closest('form') || el.closest('.pp-modal')) return;      // não mexe em botões de form/popup
      var href = (el.getAttribute('href') || '').toLowerCase();
      if (href.indexOf('tel:') === 0 || href.indexOf('mailto:') === 0) return; // ligação/email seguem
      if (href.charAt(0) === '#') return; // âncora interna (ex: #lead): rola até o form inline, não abre popup
      var txt = (el.textContent || '').trim();
      var isConvHref = /free-estimate|\/contact(\.html)?$|#estimate|#quote|#contact/.test(href);
      if (isConvHref || (CTA_TXT.test(txt) && el.classList.contains('btn'))) {
        el.setAttribute('data-lead-open', '1');
        el.addEventListener('click', openPopup);
      }
    });
    document.querySelectorAll('[data-lead-open]').forEach(function (el) {
      if (!el.__ppBound) { el.__ppBound = 1; el.addEventListener('click', openPopup); }
    });
    // Obs: o FAB flutuante de ligação (.float-call) já existe no HTML de todas as páginas,
    // com o número de rastreamento correto por tipo de página (SEO/blog vs site).
  })();

  /* ── Call-back popup (TODO botão de ligação captura o número → CRM como "ligação") ── */
  (function initCallPopup() {
    if (document.getElementById('ppCallOverlay')) return;
    var num = (window.MG_CALL_NUMBER || '+19783547573');
    var disp = num.replace(/^\+1/, '').replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3');
    var ov = document.createElement('div');
    ov.className = 'pp-overlay';
    ov.id = 'ppCallOverlay';
    ov.innerHTML = '<div class="pp-modal" role="dialog" aria-modal="true" aria-label="Request a call back">' +
      '<button class="pp-close" type="button" aria-label="Close">&times;</button>' +
      '<div class="lead-card" style="padding:26px 22px">' +
        '<div class="lead-card__title">Call Premium Pro</div>' +
        '<div class="lead-card__sub">Enter your number and we\'ll connect the call now.</div>' +
        '<form data-feedback data-lead-call action="#" method="POST">' +
          '<div class="form__field"><label for="pc-phone">Your phone number *</label><input type="tel" id="pc-phone" name="phone" required placeholder="(617) 555-0100" autocomplete="tel"></div>' +
          '<p class="form__note">We use your number only to connect and follow up on your call.</p>' +
          '<div class="form-nav"><button class="btn btn--primary btn--block" type="submit">Call now</button></div>' +
        '</form>' +
        '<div class="form__success" style="display:none;padding:20px 0;text-align:center;">' +
          '<p style="font-size:1.1rem;font-weight:700;color:#16a34a;margin-bottom:8px;">Connecting your call…</p>' +
          '<p>If the call does not start automatically, tap below.</p>' +
          '<div class="form__quick-actions"><a class="btn btn--primary btn--block" data-direct-dial="1" href="tel:' + num + '">Call ' + disp + '</a></div>' +
        '</div>' +
      '</div></div>';
    document.body.appendChild(ov);
    function openCall(e) { if (e) e.preventDefault(); ov.classList.add('open'); document.body.style.overflow = 'hidden'; }
    function closeCall() { ov.classList.remove('open'); document.body.style.overflow = ''; }
    ov.querySelector('.pp-close').addEventListener('click', closeCall);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeCall(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCall(); });
    window.PP_openCallPopup = openCall;

    // TODOS os botões de ligação abrem o popup — exceto os links de discagem direta (estado de sucesso)
    var callTxt = /\bcall\b|\bcall us\b|call now|call back|ligar|☎/i;
    Array.prototype.forEach.call(document.querySelectorAll('a, button'), function (el) {
      if (el.closest('.pp-modal') || el.closest('.form__success')) return;   // dentro de popup/sucesso: não intercepta
      if (el.getAttribute('data-direct-dial')) return;                        // discagem direta explícita
      var href = (el.getAttribute('href') || '').toLowerCase();
      var txt = (el.textContent || '').trim();
      var isTel = href.indexOf('tel:') === 0;
      var isCallBtn = el.classList.contains('float-call') || (callTxt.test(txt) && (el.classList.contains('btn') || el.classList.contains('float-call')));
      if ((isTel || isCallBtn) && !el.__pcBound) { el.__pcBound = 1; el.addEventListener('click', openCall); }
    });
  })();

  document.querySelectorAll('form[data-step-form]').forEach(initStepForm);

  /* ── Anti-spam (MG 24-11-26): campo-armadilha invisível + envio rápido demais = robô; finge sucesso e não manda pro CRM ── */
  var PP_PAGE_T0 = Date.now();
  function ppAddHoneypot(form) {
    if (form.querySelector('[name="website"]')) return;
    var hp = document.createElement('div');
    hp.setAttribute('aria-hidden', 'true');
    hp.style.cssText = 'position:absolute!important;left:-9999px!important;top:auto!important;width:1px!important;height:1px!important;overflow:hidden!important';
    hp.innerHTML = '<label>Leave this field empty<input type="text" name="website" tabindex="-1" autocomplete="off" value=""></label>';
    form.appendChild(hp);
  }
  function ppIsBot(form) {
    var hp = form.querySelector('[name="website"]');
    if (hp && (hp.value || '').trim() !== '') return true;
    return (Date.now() - PP_PAGE_T0) < 3000;
  }

  document.querySelectorAll('form[data-feedback]').forEach(function (form) {
    ppAddHoneypot(form);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (ppIsBot(form)) {
        var _botMsg = getFormMessage(form, '.form__success');
        form.style.display = 'none';
        if (_botMsg) _botMsg.style.display = 'block';
        return;
      }
      const button = form.querySelector('[type="submit"]');
      const msg = getFormMessage(form, '.form__success');
      const originalText = button ? button.textContent : '';

      if (button) {
        button.disabled = true;
        button.textContent = 'Sending...';
      }

      try {
        var _metaLeadId = window.mgMetaEventId('lead');
        var _leadPayload = addMetaMatchData(buildLeadPayload(form), _metaLeadId);
        await sendLeadToCrm(_leadPayload);
        var _metaLeadParams = { lead_type: _leadPayload.lead_type, content_name: _leadPayload.service || '', lead_source: _leadPayload.source || 'site' };
        // Fora da área atendida: não conta como conversão (sem thank-you/Lead) e mostra resposta honesta
        var _outOfArea = _leadPayload.service_area === 'out-of-area';
        if (_outOfArea && msg) {
          msg.innerHTML = '<p style="font-size:1.1rem;font-weight:700;color:#0A0A0A;margin-bottom:8px;">Thanks, we got your request.</p>' +
            '<p>Your ZIP code is outside the area our crew covers today. We will review your project and let you know honestly if we can take it on.</p>';
        }
        // LP de anúncio: redireciona pra página de obrigado (dispara a conversão de página do Google Ads)
        if (window.MG_THANKYOU_URL && !form.hasAttribute('data-lead-call') && !_outOfArea) {
          if (/^\/lp\//.test(window.MG_THANKYOU_URL)) storeEnhancedConversionData(_leadPayload);
          var _q = ['eid=' + encodeURIComponent(_metaLeadId)];
          if (_leadPayload.service) _q.push('service=' + encodeURIComponent(_leadPayload.service));
          if (_leadPayload.city) _q.push('city=' + encodeURIComponent(_leadPayload.city));
          var _tyUrl = window.MG_THANKYOU_URL + (_q.length ? ('?' + _q.join('&')) : '');
          // Pixel já carregado: manda o Lead aqui e marca o eventID, a thank-you não repete. Senão, a thank-you manda.
          var _fbReady = typeof window.fbq === 'function' && typeof window.fbq.callMethod === 'function';
          if (_fbReady && window.mgMetaTrack('Lead', _metaLeadParams, _metaLeadId)) {
            try { sessionStorage.setItem('mg_meta_lead_' + _metaLeadId, '1'); } catch (e) {}
            setTimeout(function () { window.location.href = _tyUrl; }, 350);
          } else {
            window.location.href = _tyUrl;
          }
          return;
        }
        if (!_outOfArea) window.mgMetaTrack('Lead', _metaLeadParams, _metaLeadId);
        if (msg && form.contains(msg)) {
          Array.prototype.forEach.call(form.children, function (child) {
            if (child !== msg) child.style.display = 'none';
          });
          msg.style.display = 'block';
        } else {
          form.style.display = 'none';
          if (msg) msg.style.display = 'block';
        }
        // Lead de ligação: número já foi pro CRM como "call"; agora disca direto.
        if (form.hasAttribute('data-lead-call')) {
          var callNum = (window.MG_CALL_NUMBER || '+19783547573');
          setTimeout(function () { window.location.href = 'tel:' + callNum; }, 200);
        }
      } catch (error) {
        console.error(error);
        alert('We could not send your request right now. Please call Premium Pro Contractors at (978) 354-7573 or email contact@premiumprocontractors.com.');
        if (button) {
          button.disabled = false;
          button.textContent = originalText;
        }
      }
    });
  });

  /* ── Smooth anchor scrolling ── */
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      const target = document.querySelector(a.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  /* ── Active nav link ── */
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  document.querySelectorAll('.nav a').forEach(function (a) {
    const href = a.getAttribute('href').replace(/\/$/, '') || '/';
    if (path === href || (href !== '/' && path.startsWith(href))) {
      a.classList.add('active');
    }
  });

  /* ── Before/After slider (pointer events + rAF) ── */
  document.querySelectorAll('[data-ba]').forEach(function (container) {
    const after   = container.querySelector('.before-after__after');
    const divider = container.querySelector('.before-after__divider');
    const handle  = container.querySelector('.before-after__handle');
    let dragging  = false;
    let pendingPct = null;
    let rafId = 0;

    function apply(pct) {
      const pctStr = pct + '%';
      after.style.clipPath = 'inset(0 ' + (100 - pct) + '% 0 0)';
      divider.style.left   = pctStr;
      handle.style.left    = pctStr;
    }

    function schedule(pct) {
      pendingPct = Math.max(2, Math.min(98, pct));
      if (rafId) return;
      rafId = requestAnimationFrame(function () {
        rafId = 0;
        if (pendingPct !== null) apply(pendingPct);
      });
    }

    function getPercent(e) {
      const rect = container.getBoundingClientRect();
      return ((e.clientX - rect.left) / rect.width) * 100;
    }

    container.addEventListener('pointerdown', function (e) {
      dragging = true;
      container.setPointerCapture(e.pointerId);
      container.classList.add('is-dragging');
      schedule(getPercent(e));
      e.preventDefault();
    });
    container.addEventListener('pointermove', function (e) {
      if (dragging) schedule(getPercent(e));
    });
    function stop(e) {
      if (!dragging) return;
      dragging = false;
      container.classList.remove('is-dragging');
      try { container.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    container.addEventListener('pointerup', stop);
    container.addEventListener('pointercancel', stop);
    container.addEventListener('pointerleave', stop);
  });

  /* ── Video Sound Toggle ── */
  document.querySelectorAll('.video-sound').forEach(function (btn) {
    const video = btn.closest('.video-wrap').querySelector('video');
    if (!video) return;
    video.muted = true;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', function () {
      video.muted = !video.muted;
      btn.setAttribute('aria-pressed', video.muted ? 'false' : 'true');
      btn.setAttribute('aria-label', video.muted ? 'Unmute video' : 'Mute video');
      if (!video.muted) {
        const p = video.play();
        if (p && p.catch) p.catch(function () {});
      }
    });
  });

});
