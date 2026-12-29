import { LightningElement, api } from "lwc";
import { connect } from "c/cookieConsentEvents";

/** Categories that can be gated. Anything else is refused. */
const CATEGORIES = ["necessary", "functional", "analytics", "marketing"];

/**
 * Shows its default slot only while a cookie category is allowed, and its `fallback` slot otherwise.
 * It refuses as long as the consent script has not answered.
 *
 * This is a display rule, not a blocker: content passed to the default slot may still be created, and
 * load its resources, while it is hidden.
 *
 * @slot fallback
 */
export default class CookieConsentGate extends LightningElement {
  /**
   * `functional`, `analytics`, `marketing` or `necessary`.
   *
   * @type {string}
   */
  @api category = "analytics";

  /** Last permissions received. */
  _permissions;
  _disconnect;

  get allowed() {
    return CATEGORIES.includes(this.category) && this._permissions?.[this.category] === true;
  }

  connectedCallback() {
    // A component moved in the page starts refusing again: it may have missed changes.
    this._permissions = undefined;
    this._disconnect = connect((message) => {
      this._permissions = message.allowed;
    });
  }

  disconnectedCallback() {
    this._disconnect();
  }
}
