import { API_BASE_URL } from './api';

class RealtimeClient {
  constructor() {
    this.ws = null;
    this.listeners = new Set();
    this.statusListeners = new Set();
    this.connected = false;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.manualClose = false;
  }

  getWsUrl() {
    const token = localStorage.getItem('token') || '';
    const wsBase = API_BASE_URL.replace(/^http/i, 'ws');
    return `${wsBase}/realtime/ws?token=${encodeURIComponent(token)}`;
  }

  notifyStatus(isConnected) {
    this.connected = isConnected;
    this.statusListeners.forEach((cb) => {
      try {
        cb(isConnected);
      } catch (e) {
        console.error(e);
      }
    });
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.manualClose = false;
    const token = localStorage.getItem('token');
    if (!token) {
      this.notifyStatus(false);
      return;
    }

    try {
      this.ws = new WebSocket(this.getWsUrl());

      this.ws.onopen = () => {
        this.notifyStatus(true);
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send('ping');
          }
        }, 25000);
      };

      this.ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed.type === 'PONG') return;
          this.listeners.forEach((cb) => {
            try {
              cb(parsed);
            } catch (e) {
              console.error('Realtime listener error:', e);
            }
          });
        } catch (err) {
          console.error('Malformed WebSocket payload:', err);
        }
      };

      this.ws.onclose = () => {
        this.notifyStatus(false);
        if (this.pingTimer) clearInterval(this.pingTimer);
        if (!this.manualClose && localStorage.getItem('token')) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => this.connect(), 3000);
        }
      };

      this.ws.onerror = () => {
        this.notifyStatus(false);
      };
    } catch (e) {
      console.error('WebSocket connect error:', e);
      this.notifyStatus(false);
    }
  }

  disconnect() {
    this.manualClose = true;
    clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.notifyStatus(false);
  }

  subscribe(listener) {
    this.listeners.add(listener);
    if (!this.ws && localStorage.getItem('token')) {
      this.connect();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeStatus(listener) {
    this.statusListeners.add(listener);
    listener(this.connected);
    return () => {
      this.statusListeners.delete(listener);
    };
  }
}

export const realtimeClient = new RealtimeClient();
