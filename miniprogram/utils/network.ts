export class WebSocketManager {
  private url: string;
  private socketTask: WechatMiniprogram.SocketTask | null = null;
  private isConnected: boolean = false;
  private messageHandlers: Map<string, Function[]> = new Map();
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;

  constructor(url: string) {
    this.url = url;
  }

  public connect() {
    if (this.isConnected) return;

    this.socketTask = wx.connectSocket({
      url: this.url,
      header: {
        'content-type': 'application/json'
      }
    });

    this.socketTask.onOpen(() => {
      console.log('WebSocket Connected');
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.trigger('connected', {});
    });

    this.socketTask.onMessage((res) => {
      try {
        const data = JSON.parse(res.data as string);
        this.trigger(data.type, data);
      } catch (e) {
        console.error('Failed to parse WebSocket message', e);
      }
    });

    this.socketTask.onClose((res) => {
      console.log('WebSocket Closed', res);
      this.isConnected = false;
      this.handleReconnect();
    });

    this.socketTask.onError((err) => {
      console.error('WebSocket Error', err);
      this.isConnected = false;
    });
  }

  private handleReconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      setTimeout(() => {
        console.log(`Attempting reconnect (${this.reconnectAttempts})...`);
        this.connect();
      }, 2000 * this.reconnectAttempts);
    }
  }

  public on(type: string, handler: Function) {
    if (!this.messageHandlers.has(type)) {
      this.messageHandlers.set(type, []);
    }
    this.messageHandlers.get(type)?.push(handler);
  }

  public off(type: string, handler: Function) {
    const handlers = this.messageHandlers.get(type);
    if (handlers) {
      this.messageHandlers.set(type, handlers.filter(h => h !== handler));
    }
  }

  private trigger(type: string, data: any) {
    const handlers = this.messageHandlers.get(type);
    if (handlers) {
      handlers.forEach(h => h(data));
    }
  }

  public send(data: any) {
    if (this.isConnected && this.socketTask) {
      this.socketTask.send({
        data: JSON.stringify(data)
      });
    } else {
      console.warn('WebSocket is not connected');
    }
  }
}

export const request = (url: string, method: 'GET' | 'POST', data?: any) => {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method,
      data,
      header: {
        'content-type': 'application/json'
      },
      success: (res) => resolve(res.data),
      fail: (err) => reject(err)
    });
  });
};

// Global instance (can be initialized in app.ts)
// export const wsManager = new WebSocketManager('ws://host/ws/game');
