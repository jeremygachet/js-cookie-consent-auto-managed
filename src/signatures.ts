import type { Kind, Signature } from "./core/types.js";

type Category = Signature["category"];

const sig = (vendor: string, category: Category, patterns: string[], hosts: string[], fr: string, en: string, kinds?: Kind[]): Signature =>
  ({ vendor, category, patterns, hosts, purpose: { fr, en }, ...(kinds && { kinds }) });

const AUDIENCE: [string, string] = ["Mesure d’audience", "Audience measurement"];
const ADS: [string, string] = ["Publicité et mesure des campagnes", "Advertising and campaign measurement"];
const SESSION: [string, string] = ["Session de l’utilisateur", "User session"];
const CSRF: [string, string] = ["Protection contre la falsification de requêtes", "Cross-site request forgery protection"];
const SECURITY: [string, string] = ["Sécurité et protection contre les robots", "Security and bot protection"];
const FRAUD: [string, string] = ["Sécurité du paiement et lutte contre la fraude", "Payment security and fraud prevention"];
const CHAT: [string, string] = ["Messagerie avec le support", "Support chat"];
const VIDEO: [string, string] = ["Lecture de vidéos intégrées", "Embedded video playback"];

const both: Kind[] = ["cookie", "local"];

/**
 * Vendors whose cookie or storage names are publicly documented.
 * Hosts are matched by domain suffix; keep them narrow, `autoBlock` acts on them.
 */
export const signatures: Signature[] = [
  sig("Google Analytics", "analytics", ["_ga", "_ga_*", "_gid", "_gat", "_gat_*", "__utm*"], ["google-analytics.com", "analytics.google.com", "googletagmanager.com"], ...AUDIENCE),
  sig("Google Ads", "marketing", ["_gcl_*", "_gac_*", "IDE", "test_cookie"], ["doubleclick.net", "googleadservices.com", "googlesyndication.com"], ...ADS),
  sig("Meta", "marketing", ["_fbp", "_fbc", "fr"], ["connect.facebook.net"], ...ADS),
  sig("Matomo", "analytics", ["_pk_*", "mtm_*", "_paq"], ["matomo.cloud"], ...AUDIENCE),
  sig("Hotjar", "analytics", ["_hj*"], ["hotjar.com", "hotjar.io"], ...AUDIENCE, ["cookie", "local", "session"]),
  sig("Microsoft Clarity", "analytics", ["_clck", "_clsk", "CLID"], ["clarity.ms"], ...AUDIENCE),
  sig("TikTok", "marketing", ["_ttp", "_tt_enable_cookie"], ["analytics.tiktok.com"], ...ADS),
  sig("LinkedIn", "marketing", ["li_fat_id", "li_sugr", "bcookie", "lidc", "UserMatchHistory", "AnalyticsSyncHistory"], ["snap.licdn.com", "px.ads.linkedin.com"], ...ADS),
  sig("Pinterest", "marketing", ["_pin_unauth", "_pinterest_*", "_epik"], ["ct.pinterest.com", "s.pinimg.com"], ...ADS),
  sig("X", "marketing", ["guest_id", "guest_id_ads", "guest_id_marketing", "personalization_id", "_twclid"], ["static.ads-twitter.com", "analytics.twitter.com", "platform.twitter.com"], ...ADS),
  sig("Microsoft Advertising", "marketing", ["_uetsid", "_uetvid", "_uetsid_exp", "_uetvid_exp", "MUID"], ["bat.bing.com"], ...ADS, both),
  sig("Snapchat", "marketing", ["_scid", "_scid_r", "_sctr", "sc_at"], ["sc-static.net", "tr.snapchat.com"], ...ADS),
  sig("HubSpot", "marketing", ["__hstc", "__hssc", "__hssrc", "hubspotutk"], ["hs-scripts.com", "hs-analytics.net", "hsforms.net"], "Suivi des visiteurs et marketing", "Visitor tracking and marketing"),
  sig("Intercom", "functional", ["intercom-*", "intercom.*"], ["widget.intercom.io", "intercomcdn.com"], ...CHAT, ["cookie", "local", "session"]),
  sig("Crisp", "functional", ["crisp-client*"], ["client.crisp.chat"], ...CHAT, ["cookie", "local", "session"]),
  sig("Segment", "analytics", ["ajs_anonymous_id", "ajs_user_id", "ajs_group_id"], ["cdn.segment.com"], ...AUDIENCE, both),
  sig("Mixpanel", "analytics", ["mp_*_mixpanel", "__mp_opt_in_out_*"], ["cdn.mxpnl.com", "api.mixpanel.com"], ...AUDIENCE, both),
  sig("Amplitude", "analytics", ["AMP_*", "amp_*", "amplitude_id*"], ["cdn.amplitude.com", "api.amplitude.com"], ...AUDIENCE, both),
  sig("PostHog", "analytics", ["ph_*_posthog"], ["posthog.com"], ...AUDIENCE, ["cookie", "local", "session"]),
  sig("Plausible", "analytics", [], ["plausible.io"], "Mesure d’audience sans cookie", "Cookieless audience measurement"),
  sig("YouTube", "marketing", ["YSC", "VISITOR_INFO1_LIVE", "VISITOR_PRIVACY_METADATA"], ["youtube.com"], ...VIDEO),
  sig("Vimeo", "analytics", ["vuid"], ["player.vimeo.com"], ...VIDEO),
  sig("Stripe", "necessary", ["__stripe_mid", "__stripe_sid"], ["js.stripe.com"], ...FRAUD),
  sig("Cloudflare", "necessary", ["__cf_bm", "cf_clearance", "__cfruid", "_cfuvid"], [], ...SECURITY),
  sig("AWS load balancer", "necessary", ["AWSALB", "AWSALBCORS", "AWSALBTG", "AWSALBTGCORS", "AWSELB"], [], "Répartition de charge", "Load balancing"),
  sig("Azure App Service", "necessary", ["ARRAffinity", "ARRAffinitySameSite"], [], "Répartition de charge", "Load balancing"),
  sig("Google reCAPTCHA", "necessary", ["_GRECAPTCHA"], [], ...SECURITY, both),
  sig("PHP", "necessary", ["PHPSESSID"], [], ...SESSION),
  sig("Java", "necessary", ["JSESSIONID"], [], ...SESSION),
  sig("ASP.NET", "necessary", ["ASP.NET_SessionId", ".AspNetCore.Session", ".AspNetCore.Antiforgery.*"], [], ...SESSION),
  sig("Express", "necessary", ["connect.sid"], [], ...SESSION),
  sig("Laravel", "necessary", ["laravel_session"], [], ...SESSION),
  sig("Laravel / Angular CSRF", "necessary", ["XSRF-TOKEN"], [], ...CSRF),
  sig("Django CSRF", "necessary", ["csrftoken"], [], ...CSRF),
  sig("Django", "necessary", ["sessionid"], [], ...SESSION),
  sig("Ruby on Rails", "necessary", ["_*_session"], [], ...SESSION),
  sig("Symfony", "necessary", ["symfony"], [], ...SESSION),
  sig("Auth.js / NextAuth", "necessary", ["next-auth.*", "__Secure-next-auth.*", "__Host-next-auth.*", "authjs.*", "__Secure-authjs.*", "__Host-authjs.*"], [], "Authentification", "Authentication"),
  sig("WordPress", "necessary", ["wordpress_logged_in_*", "wordpress_sec_*", "wordpress_test_cookie"], [], ...SESSION),
  sig("WooCommerce", "necessary", ["woocommerce_cart_hash", "woocommerce_items_in_cart", "wp_woocommerce_session_*"], [], "Panier d’achat", "Shopping basket"),
  sig("PayPal", "necessary", ["ts_c", "x-pp-s"], [], ...FRAUD),
];
