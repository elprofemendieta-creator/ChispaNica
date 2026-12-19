/* Configuración por entorno:
   - marketplace-foundation y sus despliegues inmutables usan Supabase Nica (DEV).
   - el dominio público y los demás entornos usan Supabase de producción.
   Las claves publishable son públicas; nunca incluir service_role ni claves secretas aquí. */
const host = window.location.hostname.toLowerCase();
const isMarketplaceTest =
  host === 'marketplace-foundation--chispanica.netlify.app' ||
  /^[a-f0-9]{24}--chispanica\\.netlify\\.app$/i.test(host);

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
