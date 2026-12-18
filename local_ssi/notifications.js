/* Refresh the account-scoped bell while SSI is open; never fetch another recipient. */
(() => {
    const start = () => {
        const bell = document.querySelector('.ssi-notification[data-count-url]');
        if (!bell) { return; }
        const badge = bell.querySelector('.ssi-notification-count');
        let pending = false;
        const refresh = async () => {
            if (document.hidden || pending) { return; }
            pending = true;
            try {
                const response = await fetch(bell.dataset.countUrl, {credentials: 'same-origin', cache: 'no-store'});
                if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) { return; }
                const data = await response.json();
                if (!Number.isInteger(data.unread) || data.unread < 0) { return; }
                badge.textContent = data.unread > 99 ? '99+' : String(data.unread);
                badge.hidden = data.unread === 0;
                bell.setAttribute('aria-label', `Thông báo: ${data.unread} chưa đọc`);
            } catch (_) { /* Preserve the last known count during an offline/expired session. */ }
            finally { pending = false; }
        };
        const timer = window.setInterval(refresh, 30000);
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('pagehide', () => window.clearInterval(timer), {once: true});
    };
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', start, {once: true}); }
    else { start(); }
})();
