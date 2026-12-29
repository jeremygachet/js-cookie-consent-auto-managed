import { LightningElement, api } from "lwc";
import { connect, send } from "c/cookieConsentEvents";

/**
 * Button that opens the cookie preferences. It can also forward the analytics choice to Salesforce
 * with the `set-consent` experience interaction of LWR sites.
 */
export default class CookieConsentButton extends LightningElement {
  /** Lets the preferences panel give the focus back to the button when it closes. */
  static delegatesFocus = true;

  /**
   * Text of the button.
   *
   * @type {string}
   */
  @api label = "Manage cookies";

  _forwardConsent = false;
  _disconnect;
  /** Last value given to Salesforce. */
  _forwarded;

  /**
   * Forwards the analytics choice to Salesforce: once a decision exists, then at each change.
   *
   * @type {boolean}
   */
  @api
  get forwardConsent() {
    return this._forwardConsent;
  }
  set forwardConsent(value) {
    this._forwardConsent = value;
    this._watch();
  }

  connectedCallback() {
    this._connected = true;
    this._watch();
  }

  disconnectedCallback() {
    this._connected = false;
    this._watch();
  }

  handleClick() {
    send("open");
  }

  /** Listens only while inserted in the page and asked to forward. */
  _watch() {
    const wanted = this._connected && this._forwardConsent;
    if (wanted && !this._disconnect) {
      this._disconnect = connect((message) => this._forward(message));
    } else if (!wanted && this._disconnect) {
      this._disconnect();
      this._disconnect = undefined;
    }
  }

  _forward({ status, allowed }) {
    // Without a decision there is nothing to report, unless an earlier one has just been withdrawn.
    if (status !== "decided" && this._forwarded === undefined) return;
    const value = allowed.analytics === true;
    if (value === this._forwarded) return;
    this._forwarded = value;
    this.dispatchEvent(
      new CustomEvent("experience_interaction", {
        bubbles: true,
        composed: true,
        detail: { name: "set-consent", value }
      })
    );
  }
}
