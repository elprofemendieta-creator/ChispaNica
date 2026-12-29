/* ChispaNica · métricas públicas anónimas. No guarda IP, nombre, correo ni teléfono en la tabla de métricas. */
(function () {
  'use strict';
  const cfg = window.CHISPA_CONFIG || {};
  const endpoint = String(cfg.SUPABASE_URL || '').replace(/\/$/, '') + '/rest/v1/rpc/record_public_analytics_event';
  const apiKey = cfg.SUPABASE_ANON_KEY || '';
  const VISITOR_KEY = 'chispa_analytics_visitor_v1';
  const labels = {
    inicio: 'Inicio', tienda: 'Tienda', subastas: 'Subastas',
    aprende: '¿Sabías qué?', juegos: 'Juegos', perfil: 'Perfil',
    info: 'Información', estadisticas: 'Estadísticas'
  };
  if (!cfg.SUPABASE_URL || !apiKey || !endpoint.startsWith('https://')) return;

  function visitorId() {
    try {
      let value = localStorage.getItem(VISITOR_KEY);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '')) {
        value = (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
          const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
        }));
        localStorage.setItem(VISITOR_KEY, value);
      }
      return value;
    } catch (_) { return null; }
  }

  function deviceType() {
    const ua = navigator.userAgent || '';
    if (/tablet|ipad|playbook|silk/i.test(ua)) return 'Tableta';
    if (/mobi|android|iphone|ipod/i.test(ua)) return 'Celular';
    return 'Computadora';
  }

  function trafficSource() {
    const params = new URLSearchParams(location.search);
    const tagged = params.get('utm_source') || params.get('fbclid') && 'Facebook' || params.get('gclid') && 'Google';
    if (tagged) return String(tagged).slice(0, 80);
    const ref = document.referrer;
    if (!ref) return 'Directo';
    try {
      const host = new URL(ref).hostname.toLowerCase().replace(/^www\./, '');
      if (host === location.hostname.toLowerCase()) return 'Navegación interna';
      if (/facebook|fb\.com|instagram|threads/.test(host)) return 'Facebook / Instagram';
      if (/whatsapp|wa\.me/.test(host)) return 'WhatsApp';
      if (/google/.test(host)) return 'Google';
      if (/tiktok/.test(host)) return 'TikTok';
      if (/youtube/.test(host)) return 'YouTube';
      return host.slice(0, 80);
    } catch (_) { return 'Otro sitio'; }
  }

  const id = visitorId();
  if (!id) return;
  const source = trafficSource();
  const device = deviceType();
  let lastPage = '';
  let lastPageAt = 0;
  const recentProducts = new Map();

  function send(event) {
    const body = {
      p_visitor_id: id,
      p_event_type: event.type,
      p_page: String(event.page || 'Inicio').slice(0, 60),
      p_source: source,
      p_device: device,
      p_product_id: event.productId || null,
      p_product_name: event.productName ? String(event.productName).slice(0, 140) : null
    };
    fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).catch(() => {});
  }

  function currentPage() {
    const active = document.querySelector('.view.active');
    if (active && active.id) {
      const key = active.id.replace(/^view-/, '');
      return labels[key] || key;
    }
    if (location.pathname.endsWith('/estadisticas.html')) return labels.estadisticas;
    return 'Inicio';
  }

  function recordPage(page) {
    const now = Date.now();
    if (page === lastPage && now - lastPageAt < 1200) return;
    lastPage = page;
    lastPageAt = now;
    send({ type: 'page_view', page });
  }

  function recordProduct(card, productId) {
    const nameEl = card && card.querySelector('.product-title, h3, .product-body h3');
    const name = nameEl ? nameEl.textContent.trim() : '';
    if (!name) return;
    const key = productId || name.toLowerCase();
    const now = Date.now();
    if (recentProducts.has(key) && now - recentProducts.get(key) < 30000) return;
    recentProducts.set(key, now);
    send({ type: 'product_view', page: 'Tienda', productId: productId || null, productName: name });
  }

  function onNavigation(event) {
    const control = event.target.closest('[data-view], [data-go]');
    if (!control) return;
    const key = control.dataset.view || control.dataset.go;
    if (!key || !labels[key]) return;
    setTimeout(() => recordPage(labels[key]), 80);
  }

  document.addEventListener('click', function (event) {
    onNavigation(event);
    const detail = event.target.closest('[data-product-detail]');
    if (detail) {
      const card = detail.closest('.product-card') || detail;
      recordProduct(card, detail.dataset.productDetail || null);
      return;
    }
    const card = event.target.closest('.product-card');
    if (card && event.target.closest('a, button')) recordProduct(card, null);
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => recordPage(currentPage()), 100), { once: true });
  } else {
    setTimeout(() => recordPage(currentPage()), 100);
  }

  window.addEventListener('popstate', () => setTimeout(() => recordPage(currentPage()), 80));
  window.addEventListener('hashchange', () => setTimeout(() => recordPage(currentPage()), 80));
})();