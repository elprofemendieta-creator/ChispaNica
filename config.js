/* Configuración por entorno:
   - marketplace-foundation y sus despliegues inmutables usan Supabase Nica (DEV).
   - el dominio público y los demás entornos usan Supabase de producción.
   Las claves publishable son públicas; nunca incluir service_role ni claves secretas aquí. */
const host = window.location.hostname.toLowerCase();
const isMarketplaceTest =
  host === 'marketplace-foundation--chispanica.netlify.app' ||
  host === 'feature-estadisticas-publicas-20261229--chispanica.netlify.app' ||
  host === 'deploy-preview-6--chispanica.netlify.app' ||
  host === 'deploy-preview-7--chispanica.netlify.app' ||
  host === 'feature-notificaciones-push--chispanica.netlify.app';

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
