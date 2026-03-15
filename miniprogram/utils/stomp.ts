/**
 * Lightweight STOMP client for WeChat Mini Program
 * Implements STOMP 1.1 over wx.connectSocket
 */

// STOMP frame commands
type StompCommand = 'CONNECT' | 'CONNECTED' | 'SEND' | 'SUBSCRIBE' | 'UNSUBSCRIBE' | 'DISCONNECT' | 'MESSAGE' | 'ERROR' | 'RECEIPT';

interface StompFrame {
    command: StompCommand;
    headers: Record<string, string>;
    body: string;
}

interface StompSubscription {
    id: string;
    destination: string;
    callback: (message: StompFrame) => void;
}

interface StompClientOptions {
    url: string;
    reconnectDelay?: number;
    heartbeatOutgoing?: number;
    heartbeatIncoming?: number;
    debug?: boolean;
    connectHeaders?: Record<string, string>;
}

export class StompClient {
    private url: string;
    private socketTask: WechatMiniprogram.SocketTask | null = null;
    private connected: boolean = false;
    private subscriptions: Map<string, StompSubscription> = new Map();
    private subIdCounter: number = 0;
    private reconnectDelay: number;
    private reconnectTimer: any = null;
    private heartbeatOutgoing: number;
    private heartbeatIncoming: number;
    private heartbeatTimer: any = null;
    private debug: boolean;
    private connectHeaders: Record<string, string>;
    private shouldReconnect: boolean = true;
    private connectResolve: ((value: void) => void) | null = null;
    private connectReject: ((reason: any) => void) | null = null;
    private messageQueue: StompFrame[] = [];

    // Callbacks
    public onConnect: (() => void) | null = null;
    public onDisconnect: (() => void) | null = null;
    public onError: ((error: string) => void) | null = null;

    constructor(options: StompClientOptions) {
        this.url = options.url;
        this.reconnectDelay = options.reconnectDelay ?? 5000;
        this.heartbeatOutgoing = options.heartbeatOutgoing ?? 10000;
        this.heartbeatIncoming = options.heartbeatIncoming ?? 10000;
        this.debug = options.debug ?? false;
        this.connectHeaders = options.connectHeaders ?? {};
    }

    private log(...args: any[]) {
        if (this.debug) {
            console.log('[STOMP]', ...args);
        }
    }

    /**
     * Serialize a STOMP frame to string
     */
    private serializeFrame(frame: StompFrame): string {
        let data = frame.command + '\n';
        for (const [key, value] of Object.entries(frame.headers)) {
            data += `${key}:${value}\n`;
        }
        data += '\n'; // Empty line between headers and body
        data += frame.body;
        data += '\0'; // NULL terminator
        return data;
    }

    /**
     * Parse a STOMP frame from string
     */
    private parseFrame(data: string): StompFrame | null {
        // Handle heartbeat
        if (data === '\n' || data === '\r\n') {
            return null; // heartbeat
        }

        const lines = data.split('\n');
        const command = lines[0].replace('\r', '') as StompCommand;
        const headers: Record<string, string> = {};

        let i = 1;
        for (; i < lines.length; i++) {
            const line = lines[i].replace('\r', '');
            if (line === '') break; // empty line = end of headers
            const colonIndex = line.indexOf(':');
            if (colonIndex > 0) {
                const key = line.substring(0, colonIndex);
                const value = line.substring(colonIndex + 1);
                headers[key] = value;
            }
        }

        // Body is everything after the empty line, minus the NULL byte
        const bodyParts = lines.slice(i + 1);
        let body = bodyParts.join('\n');
        // Remove trailing NULL byte(s)
        body = body.replace(/\0/g, '');

        return { command, headers, body };
    }

    /**
     * Connect to WebSocket and perform STOMP handshake
     */
    public activate(): Promise<void> {
        this.shouldReconnect = true;
        return this.doConnect();
    }

    private doConnect(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.connectResolve = resolve;
            this.connectReject = reject;

            this.log('Connecting to', this.url);

            this.socketTask = wx.connectSocket({
                url: this.url,
                header: {
                    'content-type': 'application/json'
                }
            });

            this.socketTask.onOpen(() => {
                this.log('WebSocket opened, sending STOMP CONNECT');
                this.sendStompConnect();
            });

            this.socketTask.onMessage((res) => {
                const data = res.data as string;
                this.handleMessage(data);
            });

            this.socketTask.onClose((res) => {
                this.log('WebSocket closed', res);
                const wasConnected = this.connected;
                this.connected = false;
                this.stopHeartbeat();

                if (wasConnected && this.onDisconnect) {
                    this.onDisconnect();
                }

                if (this.shouldReconnect) {
                    this.scheduleReconnect();
                }
            });

            this.socketTask.onError((err) => {
                this.log('WebSocket error', err);
                if (this.connectReject) {
                    this.connectReject(err);
                    this.connectReject = null;
                    this.connectResolve = null;
                }
                if (this.onError) {
                    this.onError(JSON.stringify(err));
                }
            });
        });
    }

    private sendStompConnect() {
        const frame: StompFrame = {
            command: 'CONNECT',
            headers: {
                'accept-version': '1.1,1.0',
                'heart-beat': `${this.heartbeatOutgoing},${this.heartbeatIncoming}`,
                ...this.connectHeaders
            },
            body: ''
        };
        this.sendFrame(frame);
    }

    private handleMessage(data: string) {
        // Can receive multiple frames in one message
        const frames = data.split('\0').filter(f => f.trim().length > 0);

        for (const raw of frames) {
            const frame = this.parseFrame(raw);
            if (!frame) {
                // heartbeat
                this.log('Received heartbeat');
                continue;
            }

            this.log('Received frame:', frame.command, frame.headers);

            switch (frame.command) {
                case 'CONNECTED':
                    this.handleConnected(frame);
                    break;
                case 'MESSAGE':
                    this.handleStompMessage(frame);
                    break;
                case 'ERROR':
                    this.handleStompError(frame);
                    break;
                case 'RECEIPT':
                    this.log('Receipt:', frame.headers['receipt-id']);
                    break;
                default:
                    this.log('Unknown command:', frame.command);
            }
        }
    }

    private handleConnected(frame: StompFrame) {
        this.log('STOMP connected:', frame.headers);
        this.connected = true;
        this.startHeartbeat();

        // Resubscribe existing subscriptions
        for (const [, sub] of this.subscriptions) {
            this.doSubscribe(sub);
        }

        if (this.connectResolve) {
            this.connectResolve();
            this.connectResolve = null;
            this.connectReject = null;
        }

        // Flush queued messages
        if (this.messageQueue.length > 0) {
            this.log(`Flushing ${this.messageQueue.length} queued messages`);
            for (const frame of this.messageQueue) {
                this.sendFrame(frame);
            }
            this.messageQueue = [];
        }

        if (this.onConnect) {
            this.onConnect();
        }
    }

    private handleStompMessage(frame: StompFrame) {
        const subId = frame.headers['subscription'];
        const subscription = this.subscriptions.get(subId);
        if (subscription) {
            subscription.callback(frame);
        } else {
            this.log('No subscription handler for id:', subId);
        }
    }

    private handleStompError(frame: StompFrame) {
        this.log('STOMP error:', frame.headers['message'], frame.body);
        if (this.onError) {
            this.onError(frame.headers['message'] || frame.body);
        }
    }

    /**
     * Subscribe to a STOMP destination
     */
    public subscribe(destination: string, callback: (message: StompFrame) => void): string {
        const id = 'sub-' + (this.subIdCounter++);
        const sub: StompSubscription = { id, destination, callback };
        this.subscriptions.set(id, sub);

        if (this.connected) {
            this.doSubscribe(sub);
        }

        return id;
    }

    private doSubscribe(sub: StompSubscription) {
        const frame: StompFrame = {
            command: 'SUBSCRIBE',
            headers: {
                'id': sub.id,
                'destination': sub.destination
            },
            body: ''
        };
        this.sendFrame(frame);
        this.log('Subscribed to', sub.destination, 'with id', sub.id);
    }

    /**
     * Unsubscribe from a subscription
     */
    public unsubscribe(subId: string) {
        if (this.subscriptions.has(subId)) {
            if (this.connected) {
                const frame: StompFrame = {
                    command: 'UNSUBSCRIBE',
                    headers: { 'id': subId },
                    body: ''
                };
                this.sendFrame(frame);
            }
            this.subscriptions.delete(subId);
        }
    }

    /**
     * Send a STOMP message to a destination
     */
    public publish(params: { destination: string; body?: string; headers?: Record<string, string> }) {
        const frame: StompFrame = {
            command: 'SEND',
            headers: {
                'destination': params.destination,
                'content-type': 'application/json',
                ...(params.headers || {})
            },
            body: params.body || ''
        };

        if (!this.connected) {
            this.log('Not connected, queuing message for', params.destination);
            this.messageQueue.push(frame);
            return;
        }

        this.sendFrame(frame);
    }

    /**
     * Disconnect gracefully
     */
    public deactivate() {
        this.shouldReconnect = false;
        this.clearReconnectTimer();
        this.stopHeartbeat();

        if (this.connected && this.socketTask) {
            const frame: StompFrame = {
                command: 'DISCONNECT',
                headers: {},
                body: ''
            };
            this.sendFrame(frame);
        }

        // Clear subscriptions
        this.subscriptions.clear();
        this.subIdCounter = 0;

        // Close socket
        if (this.socketTask) {
            try {
                this.socketTask.close({});
            } catch (e) {
                this.log('Error closing socket', e);
            }
            this.socketTask = null;
        }

        this.connected = false;
    }

    private sendFrame(frame: StompFrame) {
        if (this.socketTask) {
            const data = this.serializeFrame(frame);
            this.socketTask.send({
                data,
                fail: (err) => {
                    this.log('Send frame failed:', err);
                }
            });
        }
    }

    private startHeartbeat() {
        this.stopHeartbeat();
        if (this.heartbeatOutgoing > 0) {
            this.heartbeatTimer = setInterval(() => {
                if (this.connected && this.socketTask) {
                    this.socketTask.send({
                        data: '\n',
                        fail: () => { }
                    });
                }
            }, this.heartbeatOutgoing);
        }
    }

    private stopHeartbeat() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
    }

    private scheduleReconnect() {
        this.clearReconnectTimer();
        if (this.shouldReconnect && this.reconnectDelay > 0) {
            this.log(`Scheduling reconnect in ${this.reconnectDelay}ms`);
            this.reconnectTimer = setTimeout(() => {
                this.log('Attempting reconnect...');
                this.doConnect().catch(() => {
                    this.log('Reconnect failed');
                });
            }, this.reconnectDelay);
        }
    }

    private clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    public isConnected(): boolean {
        return this.connected;
    }
}
