(() => {
  'use strict';

  const script = document.currentScript;
  const base = script ? new URL('.', script.src).pathname : '/S-File-Transfer/';
  const manifestUrl = `${base}manifest.webmanifest`;
  let deferredPrompt = null;
  let banner = null;
  let helpDialog = null;
  let dismissed = false;

  const isInstalled = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    window.navigator.standalone === true;

  const addManifestLinks = () => {
    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = manifestUrl;
      document.head.appendChild(link);
    }
    if (!document.querySelector('meta[name="theme-color"]')) {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = '#0969da';
      document.head.appendChild(meta);
    }
    if (!document.querySelector('meta[name="mobile-web-app-capable"]')) {
      const meta = document.createElement('meta');
      meta.name = 'mobile-web-app-capable';
      meta.content = 'yes';
      document.head.appendChild(meta);
    }
    if (!document.querySelector('link[rel="apple-touch-icon"]')) {
      const icon = document.createElement('link');
      icon.rel = 'apple-touch-icon';
      icon.href = `${base}pwa-icons/icon-192.png`;
      document.head.appendChild(icon);
    }
  };

  const addStyles = () => {
    if (document.getElementById('swb-pwa-styles')) return;
    const style = document.createElement('style');
    style.id = 'swb-pwa-styles';
    style.textContent = `
      #swb-pwa-banner{position:fixed;z-index:2147483000;right:18px;bottom:18px;width:min(360px,calc(100vw - 36px));box-sizing:border-box;padding:16px 16px 14px;border:1px solid rgba(120,150,190,.28);border-radius:18px;background:#fff;color:#183153;box-shadow:0 18px 55px rgba(20,55,100,.22);font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;}
      #swb-pwa-banner .swb-pwa-row{display:flex;gap:12px;align-items:center;padding-right:24px}
      #swb-pwa-banner .swb-pwa-icon{width:48px;height:48px;flex:0 0 48px;border-radius:13px}
      #swb-pwa-banner strong{display:block;font-size:15px;color:#12345a}
      #swb-pwa-banner small{display:block;margin-top:3px;color:#65758b;font-size:12px}
      #swb-pwa-banner .swb-pwa-actions{display:flex;gap:9px;margin-top:13px}
      #swb-pwa-banner button,#swb-pwa-help button{border:0;border-radius:10px;padding:10px 14px;font-weight:650;cursor:pointer;font-size:13px}
      #swb-pwa-install{background:#0969da;color:#fff;flex:1}
      #swb-pwa-later{background:#eef3f9;color:#496078}
      #swb-pwa-close{position:absolute;right:10px;top:9px;background:transparent;color:#6b7b90;padding:4px 8px;font-size:19px}
      #swb-pwa-help{position:fixed;z-index:2147483001;inset:0;background:rgba(9,25,48,.48);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;font:14px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
      #swb-pwa-help .swb-pwa-dialog{max-width:420px;width:100%;background:#fff;color:#183153;border-radius:18px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.25)}
      #swb-pwa-help h2{margin:0 0 8px;font-size:19px}
      #swb-pwa-help p{margin:8px 0;color:#52657b}
      #swb-pwa-help .swb-pwa-help-close{margin-top:12px;background:#0969da;color:white;width:100%}
      @media(max-width:480px){#swb-pwa-banner{right:10px;bottom:10px;width:calc(100vw - 20px)}}
    `;
    document.head.appendChild(style);
  };

  const showHelp = () => {
    if (helpDialog) return;
    const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const instructions = isAppleMobile
      ? 'Safari-তে Share বাটন চাপুন, তারপর Add to Home Screen নির্বাচন করুন।'
      : 'Chrome/Edge-এর address bar-এর Install icon নির্বাচন করুন। সেটি না থাকলে Browser menu খুলে Install page as app / Apps → Install this site as an app নির্বাচন করুন।';
    helpDialog = document.createElement('div');
    helpDialog.id = 'swb-pwa-help';
    helpDialog.innerHTML = `<div class="swb-pwa-dialog" role="dialog" aria-modal="true" aria-labelledby="swb-pwa-help-title"><h2 id="swb-pwa-help-title">Install SWB Cloud</h2><p>${instructions}</p><p>Browser install option না দেখালে কিছুক্ষণ ব্যবহার করে পরে আবার চেষ্টা করুন। Install সম্পন্ন করতে আপনার অনুমতি প্রয়োজন।</p><button type="button" class="swb-pwa-help-close">Got it</button></div>`;
    helpDialog.addEventListener('click', (event) => {
      if (event.target === helpDialog || event.target.closest('.swb-pwa-help-close')) {
        helpDialog.remove();
        helpDialog = null;
      }
    });
    document.body.appendChild(helpDialog);
  };

  const removeBanner = () => {
    if (banner) banner.remove();
    banner = null;
  };

  const showBanner = () => {
    if (banner || dismissed || isInstalled()) return;
    addStyles();
    banner = document.createElement('aside');
    banner.id = 'swb-pwa-banner';
    banner.setAttribute('aria-label', 'Install SWB Cloud app');
    banner.innerHTML = `
      <button id="swb-pwa-close" type="button" aria-label="Close">×</button>
      <div class="swb-pwa-row">
        <img class="swb-pwa-icon" src="${base}pwa-icons/icon-192.png" alt="" />
        <div><strong>Install SWB Cloud</strong><small>Add the file-transfer portal to your device for quick access.</small></div>
      </div>
      <div class="swb-pwa-actions"><button id="swb-pwa-install" type="button">Install app</button><button id="swb-pwa-later" type="button">Later</button></div>`;

    banner.querySelector('#swb-pwa-install').addEventListener('click', async () => {
      if (!deferredPrompt) {
        showHelp();
        return;
      }
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') removeBanner();
      } finally {
        deferredPrompt = null;
      }
    });
    const dismiss = () => {
      dismissed = true;
      removeBanner();
    };
    banner.querySelector('#swb-pwa-later').addEventListener('click', dismiss);
    banner.querySelector('#swb-pwa-close').addEventListener('click', dismiss);
    document.body.appendChild(banner);
  };

  addManifestLinks();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${base}sw.js`, { scope: base })
        .catch((error) => console.error('[SWB PWA] Service worker registration failed:', error));
    }, { once: true });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
  });

  window.addEventListener('appinstalled', () => {
    removeBanner();
    dismissed = true;
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.setTimeout(showBanner, 1400), { once: true });
  } else {
    window.setTimeout(showBanner, 1400);
  }
})();
