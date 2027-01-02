/* Configuración por entorno:
   - marketplace-foundation y sus despliegues inmutables usan Supabase Nica (DEV).
   - el dominio público y los demás entornos usan Supabase de producción.
   Las claves publishable son públicas; nunca incluir service_role ni claves secretas aquí. */
const host = window.location.hostname.toLowerCase();
const isMarketplaceTest =
  host === 'marketplace-foundation--chispanica.netlify.app';

window.CHISPA_CONFIG = isMarketplaceTest
  ? {
      SUPABASE_URL: "https://damdotasxzmqcpdqqnsv.supabase.co",
      SUPABASE_ANON_KEY: "sb_publishable_dXGQDR4pFbnMAzYL6nvE9A_dPJj3nUy",
      WHATSAPP_NUMBER: "50588170531"
    }
  : {
      SUPABASE_URL: "https://vrfdvythxysbhugrermx.supabase.co",
      SUPABASE_ANON_KEY: "sb_publishable_qomvhRRFkvrepVZkJgAJaw_JMLuWh_t",
      WHATSAPP_NUMBER: "50588170531"
    };

// Configuración aislada del punto de venta:
// en el preview marketplace-foundation, SOLO /ventas usa producción.
// El resto de la web conserva CHISPA_CONFIG (base DEV).
window.CHISPA_POS_CONFIG =
  window.location.hostname.toLowerCase() === 'marketplace-foundation--chispanica.netlify.app'
    ? {
        SUPABASE_URL: "https://vrfdvythxysbhugrermx.supabase.co",
        SUPABASE_ANON_KEY: "sb_publishable_qomvhRRFkvrepVZkJgAJaw_JMLuWh_t",
        WHATSAPP_NUMBER: "50588170531"
      }
    : window.CHISPA_CONFIG;
