// pages/room/waiting.ts
import { request } from '../../utils/network';
import { StompClient } from '../../utils/stomp';

// Server config
const WS_URL = 'ws://127.0.0.1:8080/ws-native';
const SERVER_HOST = 'http://127.0.0.1:8080';

// Role Distribution Table: [Townsfolk, Outsider, Minion, Demon]
const DISTRIBUTION_TABLE: Record<number, number[]> = {
    5: [3, 0, 1, 1],
    6: [3, 1, 1, 1],
    7: [5, 0, 1, 1],
    8: [5, 1, 1, 1],
    9: [5, 2, 1, 1],
    10: [7, 0, 2, 1],
    11: [7, 1, 2, 1],
    12: [7, 2, 2, 1],
    13: [9, 0, 3, 1],
    14: [9, 1, 3, 1],
    15: [9, 2, 3, 1]
};

interface PlayerInfo {
    sessionId: string;
    nickname: string;
    seatIndex: number;
    alive: boolean;
    connected?: boolean;
}

interface SeatSlot {
    index: number;
    occupied: boolean;
    player?: PlayerInfo;
    isHost: boolean;
    isSelf: boolean;
}

Page({
    data: {
        roomId: '',
        isHost: false,
        roomName: '',
        seats: [] as SeatSlot[],
        playerCount: 0,
        maxSeats: 15,
        roleDist: [0, 0, 0, 0],
        canStart: false,
        wsConnected: false,
        hostSessionId: '',
        phase: 'WAITING',
        pageStatus: 'initializing', // 'initializing' | 'ready' | 'error'
        errorMessage: '',
    },

    // STOMP client instance
    stompClient: null as StompClient | null,
    // Subscription IDs for cleanup
    subIds: [] as string[],
    // Track players map
    playersMap: new Map<string, PlayerInfo>(),
    // 防止重复跳转
    _navigatedToGame: false,

    onLoad(options: any) {
        const action = options.action; // 'create' | 'join'
        const roomId = options.roomId || '';
        const isHost = action === 'create' || options.isHost === 'true';
        const maxSeats = 15;
        const sessionId = wx.getStorageSync('sessionId');
        const nickname = wx.getStorageSync('nickname') || '我';

        this.setData({
            roomId,
            isHost,
            maxSeats,
            hostSessionId: isHost ? sessionId : '',
            pageStatus: 'initializing'
        });

        if (action === 'create') {
            this.performCreateRoom(sessionId, nickname);
        } else if (action === 'join' && roomId) {
            this.performJoinRoom(roomId, sessionId, nickname);
        } else {
            // Fallback
            this.setData({ pageStatus: 'ready' });
            this.fetchRoomInfo();
            this.connectWebSocket();
        }
    },

    async performCreateRoom(sessionId: string, nickname: string) {
        try {
            const roomName = `${nickname}的房间`;
            const res: any = await request(`${SERVER_HOST}/api/room/create`, 'POST', {
                sessionId: sessionId,
                nickname: nickname,
                roomName: roomName
            });

            if (res.success) {
                this.setData({
                    roomId: res.roomId,
                    pageStatus: 'ready'
                });
                // Initialize self
                this.playersMap.set(sessionId, {
                    sessionId,
                    nickname,
                    avatarUrl: wx.getStorageSync('avatarUrl'),
                    seatIndex: 0,
                    alive: true,
                    connected: true,
                });
                this.rebuildSeats();

                // Connect WS
                this.connectWebSocket();
            } else {
                this.setData({
                    pageStatus: 'error',
                    errorMessage: res.message || '创建房间失败'
                });
            }
        } catch (e) {
            console.error(e);
            this.setData({
                pageStatus: 'error',
                errorMessage: '网络错误，请稍后重试'
            });
        }
    },

    async performJoinRoom(roomId: string, sessionId: string, nickname: string) {
        try {
            const res: any = await request(`${SERVER_HOST}/api/room/${roomId}/join`, 'POST', {
                sessionId: sessionId,
                nickname: nickname
            });

            if (res.success) {
                this.setData({ pageStatus: 'ready' });
                await this.fetchRoomInfo();
                this.connectWebSocket();
            } else {
                this.setData({
                    pageStatus: 'error',
                    errorMessage: res.message || '加入房间失败'
                });
            }
        } catch (e) {
            console.error(e);
            this.setData({
                pageStatus: 'error',
                errorMessage: '网络错误或房间不存在'
            });
        }
    },

    goBack() {
        wx.navigateBack({
            delta: 1,
            fail: () => {
                wx.reLaunch({ url: '/pages/home/index' });
            }
        });
    },

    onUnload() {
        // Clean up WebSocket on page destroy
        this.disconnectWebSocket();
    },

    /**
     * Fetch room info from REST API to get the full player list
     */
    async fetchRoomInfo() {
        const roomId = this.data.roomId;
        if (!roomId) return;

        try {
            const res: any = await request(
                `${SERVER_HOST}/api/room/${roomId}`,
                'GET'
            );

            // The GET response is the RoomResponse directly (not wrapped in success/room)
            if (res && res.roomId) {
                const sessionId = wx.getStorageSync('sessionId');
                const hostSessionId = res.hostSessionId || '';

                this.setData({
                    roomName: res.roomName || '',
                    hostSessionId: hostSessionId,
                    isHost: hostSessionId === sessionId,
                    phase: res.phase || 'WAITING',
                });

                // Rebuild players map with the full player list from API
                this.playersMap.clear();
                const players: PlayerInfo[] = res.players || [];
                for (const p of players) {
                    this.playersMap.set(p.sessionId, {
                        ...p,
                        connected: true,
                    });
                }

                this.rebuildSeats();

            }
        } catch (e) {
            console.error('[Waiting] Failed to fetch room info:', e);
        }
    },

    /**
     * Initialize WebSocket connection (STOMP over native WebSocket)
     */
    async connectWebSocket() {
        const roomId = this.data.roomId;
        const sessionId = wx.getStorageSync('sessionId');

        if (!roomId || !sessionId) {
            wx.showToast({ title: '连接参数缺失', icon: 'none' });
            return;
        }

        const client = new StompClient({
            url: WS_URL,
            reconnectDelay: 5000,
            heartbeatOutgoing: 10000,
            heartbeatIncoming: 10000,
            debug: true,
            connectHeaders: {
                'login': sessionId,
            },
        });

        this.stompClient = client;

        client.onConnect = () => {

            this.setData({ wsConnected: true });
            this.setupSubscriptions();
            this.sendConnectRegister();
        };

        client.onDisconnect = () => {

            this.setData({ wsConnected: false });
        };

        client.onError = (error: string) => {
            console.error('[Waiting] STOMP error:', error);
            wx.showToast({ title: '连接异常', icon: 'none' });
        };

        try {
            await client.activate();
        } catch (e) {
            console.error('[Waiting] WebSocket connect failed:', e);
            wx.showToast({ title: '连接服务器失败', icon: 'none' });
        }
    },

    /**
     * Subscribe to STOMP channels
     */
    setupSubscriptions() {
        const client = this.stompClient;
        if (!client) return;

        const roomId = this.data.roomId;
        const sessionId = wx.getStorageSync('sessionId');

        // 1. Subscribe to room broadcast channel
        const subRoom = client.subscribe(`/topic/room/${roomId}`, (frame: any) => {
            try {
                const event = JSON.parse(frame.body);
                console.log('[Waiting][WS] 房间广播:', JSON.stringify(event));
                this.handleRoomEvent(event);
            } catch (e) {
                console.error('[Waiting] Parse room event failed:', e);
            }
        });
        this.subIds.push(subRoom);

        // 2. Subscribe to chat channel
        const subChat = client.subscribe(`/topic/room/${roomId}/chat`, (frame: any) => {
            try {
                const chatMsg = JSON.parse(frame.body);
                console.log('[Waiting][WS] 聊天:', JSON.stringify(chatMsg));
            } catch (e) {
                console.error('[Waiting] Parse chat failed:', e);
            }
        });
        this.subIds.push(subChat);

        // 3. Subscribe to private channel
        const subPrivate = client.subscribe(`/queue/room/${roomId}/user/${sessionId}`, (frame: any) => {
            try {
                const event = JSON.parse(frame.body);
                console.log('[Waiting][WS] 私人消息:', JSON.stringify(event));
                this.handlePrivateEvent(event);
            } catch (e) {
                console.error('[Waiting] Parse private event failed:', e);
            }
        });
        this.subIds.push(subPrivate);
    },

    /**
     * Send /app/connect to register the WebSocket session
     */
    sendConnectRegister() {
        const client = this.stompClient;
        if (!client) return;

        const roomId = this.data.roomId;
        const sessionId = wx.getStorageSync('sessionId');

        client.publish({
            destination: '/app/connect',
            body: JSON.stringify({ roomId, sessionId }),
        });

    },

    /**
     * Handle broadcast room events
     */
    handleRoomEvent(event: any) {
        switch (event.eventType) {
            case 'GAME_START':
                // 延迟跳转，等待 ROLE_ASSIGNMENT 先到达并存储角色数据
                setTimeout(() => {
                    this.navigateToGame();
                }, 2000);
                break;
            case 'PLAYER_JOINED':
                this.onPlayerJoined(event);
                break;
            case 'PLAYER_LEFT':
                this.onPlayerLeft(event);
                break;
            case 'PLAYER_CONNECTED':
                this.onPlayerConnected(event);
                break;
            case 'PLAYER_DISCONNECTED':
                this.onPlayerDisconnected(event);
                break;
            case 'PHASE_CHANGE':
                this.onPhaseChange(event);
                break;
            case 'PLAYER_DEATH':
                // Not relevant during waiting phase
                break;
            case 'GAME_OVER':
                // Not relevant during waiting phase
                break;
            default:

        }
    },

    /**
     * Handle private events
     */
    handlePrivateEvent(event: any) {
        switch (event.eventType) {
            case 'ROOM_STATE':
                this.onRoomState(event);
                break;
            case 'ROLE_ASSIGNMENT':
                // Game is starting, save role

                if (event.data) {
                    wx.setStorageSync('assignedRole', event.data);
                    // Clear out old night info when a new role is assigned
                    wx.removeStorageSync('nightInfoMessages');
                    wx.removeStorageSync('evilBluffs');
                    wx.removeStorageSync('game_intel');
                    wx.removeStorageSync('game_notes');
                }
                // 收到角色分配后也尝试跳转（防止 GAME_START 未触发的情况）
                this.navigateToGame();
                break;
            case 'NIGHT_INFO':


                // Keep the original string message
                const infoMsg = event.data?.info?.message || event.data?.message || event.message;
                if (infoMsg) {
                    const existing = wx.getStorageSync('nightInfoMessages') || [];
                    existing.push(infoMsg);
                    wx.setStorageSync('nightInfoMessages', existing);
                }

                // Ensure structured data like 'bluffs' for demons is persisted
                if (event.data?.infoType === 'MINION_INFO' && event.data?.info?.bluffs) {
                    wx.setStorageSync('evilBluffs', event.data.info.bluffs);
                }
                break;
            case 'ERROR':
                wx.showToast({ title: event.message || '操作错误', icon: 'none' });
                break;
            default:
                // Fallback for other INFO events if any
                if (event.eventType && event.eventType.includes('INFO')) {

                    const msg = event.data?.info?.message || event.data?.message || event.message;
                    if (msg) {
                        const existing = wx.getStorageSync('nightInfoMessages') || [];
                        existing.push(msg);
                        wx.setStorageSync('nightInfoMessages', existing);
                    }
                }

        }
    },

    /**
     * ROOM_STATE: Full room snapshot received after /app/connect
     */
    onRoomState(event: any) {
        const room = event.room || event.data;
        if (!room) return;



        // Store room info
        const hostSessionId = room.hostSessionId || '';
        const sessionId = wx.getStorageSync('sessionId');

        this.setData({
            roomName: room.roomName || '',
            hostSessionId: hostSessionId,
            isHost: hostSessionId === sessionId,
            phase: room.phase || 'WAITING',
        });

        // Clear and rebuild players map
        this.playersMap.clear();
        const players: PlayerInfo[] = room.players || [];
        for (const p of players) {
            this.playersMap.set(p.sessionId, { ...p, connected: true });
        }

        this.rebuildSeats();
    },

    /**
     * PLAYER_JOINED: New player joined the room
     */
    onPlayerJoined(event: any) {
        const data = event.data || {};
        const { sessionId, nickname, seatIndex, playerCount } = data;

        if (sessionId && !this.playersMap.has(sessionId)) {
            this.playersMap.set(sessionId, {
                sessionId,
                nickname: nickname || '???',
                seatIndex: seatIndex ?? this.playersMap.size,
                alive: true,
                connected: true,
            });
        }

        if (playerCount !== undefined) {
            this.setData({ playerCount });
        }

        wx.showToast({ title: event.message || `${nickname} 加入了`, icon: 'none', duration: 1500 });
        this.rebuildSeats();
    },

    /**
     * PLAYER_LEFT: Player left the room
     */
    onPlayerLeft(event: any) {
        const data = event.data || {};
        const { sessionId, playerCount } = data;

        if (sessionId) {
            this.playersMap.delete(sessionId);
        }

        if (playerCount !== undefined) {
            this.setData({ playerCount });
        }


        this.rebuildSeats();
    },

    /**
     * PLAYER_CONNECTED: Player's WebSocket is connected
     */
    onPlayerConnected(_event: any) {
        // event.message contains the nickname

    },

    /**
     * PLAYER_DISCONNECTED: Player's WebSocket disconnected
     */
    onPlayerDisconnected(_event: any) {

    },

    /**
     * PHASE_CHANGE: Game phase changed
     */
    onPhaseChange(event: any) {
        const phase = event.phase || event.data?.phase || '';
        this.setData({ phase });


        // If game is starting, navigate
        if (phase === 'FIRST_NIGHT' || phase === 'SETUP') {
            wx.hideLoading();
            this.navigateToGame();
        }
    },

    /**
     * 统一跳转到游戏页（防重复）
     */
    navigateToGame() {
        if (this._navigatedToGame) return;
        // 确保角色数据已存储后再跳转
        const assignedRole = wx.getStorageSync('assignedRole');
        if (!assignedRole) {
            // 角色数据还没到，延迟重试
            setTimeout(() => {
                this.navigateToGame();
            }, 1000);
            return;
        }
        this._navigatedToGame = true;
        wx.navigateTo({
            url: `/pages/game/draw?roomId=${this.data.roomId}&playerCount=${this.data.maxSeats}`
        });
    },

    /**
     * Rebuild the seat grid from playersMap
     */
    rebuildSeats() {
        const sessionId = wx.getStorageSync('sessionId');
        const hostSessionId = this.data.hostSessionId;
        const maxSeats = this.data.maxSeats;

        // Convert map to array sorted by seatIndex
        const players: PlayerInfo[] = Array.from(this.playersMap.values()) as PlayerInfo[];
        players.sort((a: PlayerInfo, b: PlayerInfo) => (a.seatIndex ?? 999) - (b.seatIndex ?? 999));

        const seats: SeatSlot[] = [];

        for (let i = 0; i < players.length; i++) {
            const player = players[i];
            seats.push({
                index: i,
                occupied: true,
                player,
                isHost: player.sessionId === hostSessionId,
                isSelf: player.sessionId === sessionId,
            });
        }

        // If the room is not full, add exactly one invite slot
        if (players.length < maxSeats) {
            seats.push({
                index: players.length,
                occupied: false,
                isHost: false,
                isSelf: false,
            });
        }

        const realPlayerCount = players.length;
        const canStart = this.data.isHost && realPlayerCount >= 5; // at least 5 players
        const dist = DISTRIBUTION_TABLE[realPlayerCount] || [0, 0, 0, 0];

        this.setData({
            seats,
            playerCount: realPlayerCount,
            roleDist: dist,
            canStart,
        });
    },

    /**
     * Copy room ID for sharing / inviting
     */
    invitePlayer() {
        wx.setClipboardData({
            data: this.data.roomId,
            success: () => {
                wx.showToast({ title: '房间号已复制', icon: 'success' });
            }
        });
    },

    /**
     * Start Game (host only)
     */
    async startGame() {
        if (!this.data.isHost) return;
        if (!this.data.canStart) {
            wx.showToast({
                title: `至少需要5名玩家 (${this.data.playerCount}/${this.data.maxSeats})`,
                icon: 'none'
            });
            return;
        }

        try {
            wx.showLoading({ title: '开始游戏...' });
            const sessionId = wx.getStorageSync('sessionId');

            const res: any = await request(
                `${SERVER_HOST}/api/game/${this.data.roomId}/start`,
                'POST',
                { sessionId }
            );

            wx.hideLoading();

            if (res.success) {
                // API 成功后跳转到抽牌页面
                this.navigateToGame();
            } else {
                wx.showToast({ title: res.message || '开始失败', icon: 'none' });
            }
        } catch (e) {
            console.error(e);
            wx.hideLoading();
            wx.showToast({ title: '网络错误', icon: 'none' });
        }
    },

    /**
     * Exit the room
     */
    exitRoom() {
        wx.showModal({
            title: '提示',
            content: '确定要退出房间吗？',
            success: async (modalRes) => {
                if (modalRes.confirm) {
                    try {
                        wx.showLoading({ title: '退出中...' });
                        const sessionId = wx.getStorageSync('sessionId');

                        const res: any = await request(
                            `${SERVER_HOST}/api/room/${this.data.roomId}/leave`,
                            'POST',
                            { sessionId }
                        );

                        wx.hideLoading();

                        // Disconnect WebSocket
                        this.disconnectWebSocket();

                        if (res.success) {
                            wx.showToast({ title: res.message || '已离开房间', icon: 'success' });
                            wx.reLaunch({ url: '/pages/home/index' });
                        } else {
                            wx.showToast({ title: res.message || '退出失败', icon: 'none' });
                        }
                    } catch (e) {
                        console.error(e);
                        wx.hideLoading();
                        wx.showToast({ title: '网络错误', icon: 'none' });
                    }
                }
            }
        });
    },

    /**
     * Disconnect WebSocket and clean up
     */
    disconnectWebSocket() {
        if (this.stompClient) {
            this.stompClient.deactivate();
            this.stompClient = null;
        }
        this.subIds = [];
        this.playersMap.clear();
    },

    onShareAppMessage() {
        return {
            title: `房间号: ${this.data.roomId} - 来一把血染钟楼!`,
            path: `/pages/home/index?roomId=${this.data.roomId}`
        };
    }
});
