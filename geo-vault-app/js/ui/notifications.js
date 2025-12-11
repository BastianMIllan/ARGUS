/**
 * GeoVault - Toast Notifications
 */

const Toast = {
    container: null,
    queue: [],
    
    /**
     * Initialize toast container
     */
    init() {
        this.container = document.getElementById('toast-container');
        // Create container if it doesn't exist
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.id = 'toast-container';
            this.container.className = 'toast-container';
            document.body.appendChild(this.container);
        }
    },

    /**
     * Show toast notification
     */
    show(message, type = 'info', duration = 3000) {
        if (!this.container) this.init();
        
        // Double-check container exists
        if (!this.container) {
            console.warn('[Toast] Container not available, logging message:', type, message);
            return null;
        }
        
        const icons = {
            success: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
            error: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
            warning: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
            info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
        };

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <div class="toast-icon">${icons[type] || icons.info}</div>
            <span class="toast-message">${message}</span>
            <button class="toast-close" onclick="this.parentElement.remove()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
        `;

        this.container.appendChild(toast);

        // Auto remove
        if (duration > 0) {
            setTimeout(() => {
                toast.style.animation = 'fadeOut 0.3s ease forwards';
                setTimeout(() => toast.remove(), 300);
            }, duration);
        }

        return toast;
    },

    /**
     * Success toast
     */
    success(message, duration = 3000) {
        return this.show(message, 'success', duration);
    },

    /**
     * Error toast
     */
    error(message, duration = 4000) {
        return this.show(message, 'error', duration);
    },

    /**
     * Warning toast
     */
    warning(message, duration = 4000) {
        return this.show(message, 'warning', duration);
    },

    /**
     * Info toast
     */
    info(message, duration = 3000) {
        return this.show(message, 'info', duration);
    },

    /**
     * Loading toast (doesn't auto-dismiss)
     */
    loading(message) {
        if (!this.container) this.init();
        
        const toast = document.createElement('div');
        toast.className = 'toast info';
        toast.id = 'loading-toast';
        toast.innerHTML = `
            <div class="toast-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin">
                    <path d="M21 12a9 9 0 11-6.219-8.56"/>
                </svg>
            </div>
            <span class="toast-message">${message}</span>
        `;

        this.container.appendChild(toast);
        return toast;
    },

    /**
     * Dismiss loading toast
     */
    dismissLoading() {
        const loading = document.getElementById('loading-toast');
        if (loading) {
            loading.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => loading.remove(), 300);
        }
    },

    /**
     * Clear all toasts
     */
    clearAll() {
        if (this.container) {
            this.container.innerHTML = '';
        }
    }
};

// Add fadeOut animation
const style = document.createElement('style');
style.textContent = `
    @keyframes fadeOut {
        from { opacity: 1; transform: translateX(0); }
        to { opacity: 0; transform: translateX(100%); }
    }
`;
document.head.appendChild(style);

// Make available globally
window.Toast = Toast;
