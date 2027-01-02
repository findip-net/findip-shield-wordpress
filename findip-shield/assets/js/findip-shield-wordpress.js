(function () {
  'use strict';

  var settings = window.findipShieldSettings || {};
  var shield = window.FindIP;
  var sentPostConsentPageEvents = false;

  // wp_localize_script casts booleans to strings ("1" / ""), so every flag
  // must be normalized before comparison.
  function flag(value, fallback) {
    if (value === true || value === '1' || value === 1) {
      return true;
    }

    if (value === false || value === '' || value === '0' || value === 0) {
      return false;
    }

    return fallback;
  }

  var consentRequired = flag(settings.consentRequired, false);
  var autoTrack = flag(settings.autoTrack, true);
  var autoDetectForms = flag(settings.autoDetectForms, true);
  var woocommerceEnabled = flag(settings.woocommerce, false);

  if (!shield || !settings.siteKey) {
    return;
  }

  if (consentRequired) {
    shield.setConsent(false);
  }

  shield.init({
    siteKey: settings.siteKey,
    privacyMode: settings.privacyMode || 'strict',
    autoTrack: autoTrack,
    autoDetectForms: autoDetectForms,
    consentRequired: consentRequired,
    noConsentMode: settings.noConsentMode || 'strict',
    integration: settings.integration || 'wordpress',
    pushToDataLayer: true
  });

  document.addEventListener('findip:consent', function (event) {
    var detail = event.detail || {};
    var granted = detail.granted === true;

    shield.setConsent(granted);

    if (granted && settings.noConsentMode === 'disabled' && !sentPostConsentPageEvents) {
      sentPostConsentPageEvents = true;
      shield.track('session_start', {
        custom: { integration: 'wordpress' }
      });
      shield.track('page_view', {
        custom: { integration: 'wordpress' }
      });
    }
  });

  function hasCheckoutErrors() {
    try {
      return window.wp.data.select('wc/store/validation').hasValidationErrors() === true;
    } catch (error) {
      return false;
    }
  }

  if (!woocommerceEnabled) {
    return;
  }

  if (settings.pageEvent === 'order_received') {
    shield.track('custom', {
      custom: {
        integration: 'woocommerce',
        event_type: 'order_received'
      }
    });
  } else if (settings.pageEvent === 'cart_view') {
    shield.track('custom', {
      custom: {
        integration: 'woocommerce',
        event_type: 'cart_view'
      }
    });
  }

  if (window.jQuery) {
    window.jQuery(document.body).on('checkout_error', function () {
      shield.track('payment_failed', {
        custom: { integration: 'woocommerce' }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    // WooCommerce's docs show the hooks directly on wc.blocksCheckoutEvents;
    // its releases (9.9 and later) keep them in .checkoutEvents.
    var blocksEvents = (window.wc && window.wc.blocksCheckoutEvents) || {};
    var checkoutEvents = blocksEvents.checkoutEvents || blocksEvents;

    if (!checkoutEvents.onCheckoutSuccess) {
      return;
    }

    // The Checkout block sends its order from a button click, never as a form
    // submit, so Shield's form protection has to be asked before the order goes.
    if (checkoutEvents.onCheckoutValidation && shield.checkSubmit) {
      checkoutEvents.onCheckoutValidation(function () {
        var form = document.querySelector('form.wc-block-checkout__form');

        // WooCommerce is about to refuse an incomplete form itself.
        if (!form || hasCheckoutErrors()) {
          return true;
        }

        return shield.checkSubmit(form, 'checkout').then(function (allowed) {
          // No message here: Shield's own notice already tells the visitor.
          return allowed ? true : { type: 'error' };
        });
      });
    }

    checkoutEvents.onCheckoutSuccess(function () {
      shield.track('custom', {
        custom: {
          integration: 'woocommerce',
          event_type: 'checkout_success'
        }
      });
      return true;
    });

    checkoutEvents.onCheckoutFail(function () {
      shield.track('payment_failed', {
        custom: { integration: 'woocommerce' }
      });
      return true;
    });
  });
})();
