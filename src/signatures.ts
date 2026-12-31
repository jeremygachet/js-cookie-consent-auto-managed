import type { Kind, Signature } from "./core/types.js";

type Category = Signature["category"];

type Purpose = Signature["purpose"];

const sig = (vendor: string, category: Category, patterns: string[], hosts: string[], purpose: Purpose, kinds?: Kind[]): Signature =>
  ({ vendor, category, patterns, hosts, purpose, ...(kinds && { kinds }) });

const text = (en: string, fr: string, de: string, es: string, it: string): Purpose => ({ en, fr, de, es, it });

const AUDIENCE = text("Audience measurement", "Mesure d’audience", "Reichweitenmessung", "Medición de audiencia", "Misurazione del pubblico");
const COOKIELESS = text("Cookieless audience measurement", "Mesure d’audience sans cookie", "Reichweitenmessung ohne Cookies", "Medición de audiencia sin cookies", "Misurazione del pubblico senza cookie");
const ADS = text("Advertising and campaign measurement", "Publicité et mesure des campagnes", "Werbung und Kampagnenmessung", "Publicidad y medición de campañas", "Pubblicità e misurazione delle campagne");
const VISITORS = text("Visitor tracking and marketing", "Suivi des visiteurs et marketing", "Besucher-Tracking und Marketing", "Seguimiento de visitantes y marketing", "Tracciamento dei visitatori e marketing");
const SESSION = text("User session", "Session de l’utilisateur", "Benutzersitzung", "Sesión del usuario", "Sessione dell’utente");
const AUTH = text("Authentication", "Authentification", "Authentifizierung", "Autenticación", "Autenticazione");
const BASKET = text("Shopping basket", "Panier d’achat", "Warenkorb", "Cesta de la compra", "Carrello");
const CSRF = text("Cross-site request forgery protection", "Protection contre la falsification de requêtes", "Schutz vor Anfragenfälschung", "Protección contra la falsificación de peticiones", "Protezione dalla falsificazione delle richieste");
const SECURITY = text("Security and bot protection", "Sécurité et protection contre les robots", "Sicherheit und Schutz vor Bots", "Seguridad y protección contra bots", "Sicurezza e protezione dai bot");
const FRAUD = text("Payment security and fraud prevention", "Sécurité du paiement et lutte contre la fraude", "Zahlungssicherheit und Betrugsprävention", "Seguridad de pagos y prevención del fraude", "Sicurezza dei pagamenti e prevenzione delle frodi");
const BALANCING = text("Load balancing", "Répartition de charge", "Lastverteilung", "Balanceo de carga", "Bilanciamento del carico");
const CHAT = text("Support chat", "Messagerie avec le support", "Support-Chat", "Chat de soporte", "Chat di assistenza");
const VIDEO = text("Embedded video playback", "Lecture de vidéos intégrées", "Wiedergabe eingebetteter Videos", "Reproducción de vídeos integrados", "Riproduzione di video incorporati");

const both: Kind[] = ["cookie", "local"];

/**
 * Vendors whose cookie or storage names are publicly documented.
 * A `necessary` one is only a suggestion: the site has to declare the entry before it is allowed.
 * Hosts are matched by domain suffix; keep them narrow, `autoBlock` acts on them.
 */
export const signatures: Signature[] = [
  sig("Google Analytics", "analytics", ["_ga", "_ga_*", "_gid", "_gat", "_gat_*", "__utm*"], ["google-analytics.com", "analytics.google.com", "googletagmanager.com"], AUDIENCE),
  sig("Google Ads", "marketing", ["_gcl_*", "_gac_*", "IDE", "test_cookie", "__gads", "__gpi", "__gpi_optout", "__eoi", "GED_PLAYLIST_ACTIVITY"], ["doubleclick.net", "googleadservices.com", "googlesyndication.com"], ADS),
  sig("Meta", "marketing", ["_fbp", "_fbc", "fr"], ["connect.facebook.net"], ADS),
  sig("Matomo", "analytics", ["_pk_*", "mtm_*", "_paq"], ["matomo.cloud"], AUDIENCE),
  sig("Hotjar", "analytics", ["_hj*"], ["hotjar.com", "hotjar.io"], AUDIENCE, ["cookie", "local", "session"]),
  sig("Microsoft Clarity", "analytics", ["_clck", "_clsk", "CLID"], ["clarity.ms"], AUDIENCE),
  sig("TikTok", "marketing", ["_ttp", "_tt_enable_cookie"], ["analytics.tiktok.com"], ADS),
  sig("LinkedIn", "marketing", ["li_fat_id", "li_sugr", "bcookie", "lidc", "UserMatchHistory", "AnalyticsSyncHistory"], ["snap.licdn.com", "px.ads.linkedin.com"], ADS),
  sig("Pinterest", "marketing", ["_pin_unauth", "_pinterest_*", "_epik"], ["ct.pinterest.com", "s.pinimg.com"], ADS),
  sig("X", "marketing", ["guest_id", "guest_id_ads", "guest_id_marketing", "personalization_id", "_twclid"], ["static.ads-twitter.com", "analytics.twitter.com", "platform.twitter.com"], ADS),
  sig("Microsoft Advertising", "marketing", ["_uetsid", "_uetvid", "_uetsid_exp", "_uetvid_exp", "MUID"], ["bat.bing.com"], ADS, both),
  sig("Snapchat", "marketing", ["_scid", "_scid_r", "_sctr", "sc_at"], ["sc-static.net", "tr.snapchat.com"], ADS),
  sig("HubSpot", "marketing", ["__hstc", "__hssc", "__hssrc", "hubspotutk"], ["hs-scripts.com", "hs-analytics.net", "hsforms.net"], VISITORS),
  sig("Intercom", "functional", ["intercom-*", "intercom.*"], ["widget.intercom.io", "intercomcdn.com"], CHAT, ["cookie", "local", "session"]),
  sig("Crisp", "functional", ["crisp-client*"], ["client.crisp.chat"], CHAT, ["cookie", "local", "session"]),
  sig("Segment", "analytics", ["ajs_anonymous_id", "ajs_user_id", "ajs_group_id"], ["cdn.segment.com"], AUDIENCE, both),
  sig("Mixpanel", "analytics", ["mp_*_mixpanel", "__mp_opt_in_out_*"], ["cdn.mxpnl.com", "api.mixpanel.com"], AUDIENCE, both),
  sig("Amplitude", "analytics", ["AMP_*", "amp_*", "amplitude_id*"], ["cdn.amplitude.com", "api.amplitude.com"], AUDIENCE, both),
  sig("PostHog", "analytics", ["ph_*_posthog"], ["posthog.com"], AUDIENCE, ["cookie", "local", "session"]),
  sig("Plausible", "analytics", [], ["plausible.io"], COOKIELESS),
  sig("YouTube", "marketing", ["YSC", "VISITOR_INFO1_LIVE", "VISITOR_PRIVACY_METADATA"], ["youtube.com"], VIDEO),
  sig("Vimeo", "analytics", ["vuid"], ["player.vimeo.com"], VIDEO),
  sig("Stripe", "necessary", ["__stripe_mid", "__stripe_sid"], ["js.stripe.com"], FRAUD),
  sig("Cloudflare", "necessary", ["__cf_bm", "cf_clearance", "__cfruid", "_cfuvid"], [], SECURITY),
  sig("AWS load balancer", "necessary", ["AWSALB", "AWSALBCORS", "AWSALBTG", "AWSALBTGCORS", "AWSELB"], [], BALANCING),
  sig("Azure App Service", "necessary", ["ARRAffinity", "ARRAffinitySameSite"], [], BALANCING),
  // Not "necessary": the CNIL has sanctioned sites using reCAPTCHA without consent.
  sig("Google reCAPTCHA", "functional", ["_GRECAPTCHA"], [], SECURITY, both),
  sig("PHP", "necessary", ["PHPSESSID"], [], SESSION),
  sig("Java", "necessary", ["JSESSIONID"], [], SESSION),
  sig("ASP.NET", "necessary", ["ASP.NET_SessionId", ".AspNetCore.Session", ".AspNetCore.Antiforgery.*"], [], SESSION),
  sig("Express", "necessary", ["connect.sid"], [], SESSION),
  sig("Laravel", "necessary", ["laravel_session"], [], SESSION),
  sig("Laravel / Angular CSRF", "necessary", ["XSRF-TOKEN"], [], CSRF),
  sig("Django CSRF", "necessary", ["csrftoken"], [], CSRF),
  sig("Django", "necessary", ["sessionid"], [], SESSION),
  sig("Ruby on Rails", "necessary", ["_*_session"], [], SESSION),
  sig("Auth.js / NextAuth", "necessary", ["next-auth.*", "__Secure-next-auth.*", "__Host-next-auth.*", "authjs.*", "__Secure-authjs.*", "__Host-authjs.*"], [], AUTH),
  sig("WordPress", "necessary", ["wordpress_logged_in_*", "wordpress_sec_*", "wordpress_test_cookie"], [], SESSION),
  sig("WooCommerce", "necessary", ["woocommerce_cart_hash", "woocommerce_items_in_cart", "wp_woocommerce_session_*"], [], BASKET),
];
