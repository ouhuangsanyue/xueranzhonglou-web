// pages/game/board.ts
import { request } from '../../utils/network';
import { StompClient } from '../../utils/stomp';

const WS_URL = 'ws://127.0.0.1:8080/ws-native';
const SERVER_HOST = 'http://127.0.0.1:8080';

Page({
    data: {
        players: [] as any[],
        phase: 'DAY', // DAY, NIGHT, VOTE
        rawPhase: '', // Actual backend phase
        dayCount: 1,
        isNightActionVisible: false,
        nightActionData: {},
        messageLog: [] as string[],
        logScrollAnchor: '',
        backgroundClass: 'day-bg',
        roomId: '',
        mySessionId: '',
        isHost: false, // Updated from API
        playerCount: 12, // Default
        isRoleCollapsed: true,
        roleCardStyle: 'bottom: 490rpx; left: 50rpx; top: auto; right: auto;',
        screenSide: 'left', // Default to left side
        role: {
            id: 'imp',
            name: '小恶魔',
            description: '每个夜晚，你可以选择一名玩家：他死亡。如果你自杀，一名爪牙会变成小恶魔。',
            image: '/assets/roles/imp.png'
        },
        bluffs: [] as string[],
        selectedBluff: '',
        showBluffPicker: false,
        showNightInfoModal: false,
        nightInfoText: '',
        nightInfoAnimating: false,
        showSkillsList: false,
        skillCategoriesState: {
            TOWNSFOLK: true,
            OUTSIDER: true,
            EVIL: true,
            DEMON: true
        },
        showNominationModal: false,
        nominationMessage: '',
        allRoles: [] as any[],
        // 夜晚事件汇总
        showNightSummary: false,
        nightSummaryEvents: [] as string[],
        nightSummaryTitle: '',
        // 自己是否死亡
        isMeDead: false,
        // 游戏结束
        showGameOver: false,
        gameOverWinner: '',
        gameOverMessage: '',
        gameOverIsGoodWin: true,
        gameOverPlayers: [] as any[]
    },

    // 夜间事件缓冲区
    _nightEvents: [] as string[],
    // 防止天亮日志重复的标志（记录上一次已打印天亮的天数）
    _lastDawnDay: -1 as number,

    onLoad(options: any) {
        if (options.playerCount) {
            this.data.playerCount = parseInt(options.playerCount);
        }

        if (options.roleId) {
            const role = {
                id: options.roleId,
                name: options.roleName,
                description: decodeURIComponent(options.roleDesc || ''),
                image: decodeURIComponent(options.roleImage || '')
            };
            this.setData({ role });
        }

        if (options.roomId) {
            this.setData({ roomId: options.roomId });
        }

        const mySessionId = wx.getStorageSync('sessionId');
        this.setData({ mySessionId });

        this.initGame();

        // Populate All Roles (Mock Data for Troubles Brewing)
        this.setData({
            allRoles: [
                { id: 'WASHERWOMAN', name: '洗衣妇', team: 'TOWNSFOLK', description: '游戏开始时，你知道某个特定的好人身份，是哪两名玩家之一。', image: '/assets/roles/washerwoman.png' },
                { id: 'LIBRARIAN', name: '图书管理员', team: 'TOWNSFOLK', description: '游戏开始时，你知道某个特定的外来者身份，是哪两名玩家之一（或没有外来者）。', image: '/assets/roles/librarian.png' },
                { id: 'INVESTIGATOR', name: '调查员', team: 'TOWNSFOLK', description: '游戏开始时，你知道某个特定的爪牙身份，是哪两名玩家之一。', image: '/assets/roles/investigator.png' },
                { id: 'CHEF', name: '厨师', team: 'TOWNSFOLK', description: '游戏开始时，你知道坏人阵营的玩家连坐的数量。', image: '/assets/roles/chef.png' },
                { id: 'EMPATH', name: '共情者', team: 'TOWNSFOLK', description: '每个夜晚，你知道隔壁现存活的玩家中有几个是邪恶的。', image: '/assets/roles/empath.png' },
                { id: 'FORTUNE_TELLER', name: '占卜师', team: 'TOWNSFOLK', description: '每个夜晚，选择两名玩家：你知道其中是否至少有一个恶魔。（你的干扰者会被你当成恶魔）', image: '/assets/roles/fortuneteller.png' },
                { id: 'UNDERTAKER', name: '掘墓人', team: 'TOWNSFOLK', description: '每个夜晚，你知道昨天白天刚被处决的玩家是什么角色。', image: '/assets/roles/undertaker.png' },
                { id: 'MONK', name: '僧侣', team: 'TOWNSFOLK', description: '每个夜晚（除了第一夜），选择一名玩家（不能是你自己）：今晚恶魔无法选择该玩家作为目标。', image: '/assets/roles/monk.png' },
                { id: 'RAVENKEEPER', name: '守鸦人', team: 'TOWNSFOLK', description: '如果你在夜晚死亡，你可以选择一名玩家：你知道他的角色。', image: '/assets/roles/ravenkeeper.png' },
                { id: 'VIRGIN', name: '圣女', team: 'TOWNSFOLK', description: '当你在白天第一次被提名时，如果提名者是好人阵营，提名者被直接处决。', image: '/assets/roles/virgin.png' },
                { id: 'SLAYER', name: '杀手', team: 'TOWNSFOLK', description: '每局游戏限一次，在白天，你可以公开选择一名玩家：如果他是恶魔，他死亡。', image: '/assets/roles/slayer.png' },
                { id: 'SOLDIER', name: '士兵', team: 'TOWNSFOLK', description: '你不会死于恶魔能力。', image: '/assets/roles/soldier.png' },
                { id: 'MAYOR', name: '市长', team: 'TOWNSFOLK', description: '如果没有人被处决，而你存活，你的阵营获胜。如果你将在夜晚死亡，一名其他玩家可能会替你死。', image: '/assets/roles/mayor.png' },
                { id: 'BUTLER', name: '管家', team: 'OUTSIDER', description: '每个夜晚，选择除了你以外的一名玩家：明天你只能在他投票时才能投票。', image: '/assets/roles/butler.png' },
                { id: 'DRUNK', name: '酒鬼', team: 'OUTSIDER', description: '你不知道你是酒鬼。你认为你是某一个好人角色，但实际上你不是。', image: '/assets/roles/drunk.png' },
                { id: 'RECLUSE', name: '隐士', team: 'OUTSIDER', description: '你可能会被当做邪恶阵营（爪牙或恶魔），或是当做其他什么角色，即使你已经死亡。', image: '/assets/roles/recluse.png' },
                { id: 'SAINT', name: '圣徒', team: 'OUTSIDER', description: '如果你死于处决，你的阵营失败。', image: '/assets/roles/saint.png' },
                { id: 'POISONER', name: '下毒者', team: 'EVIL', description: '每个夜晚，选择一名玩家：他中毒了。', image: '/assets/roles/poisoner.png' },
                { id: 'SPY', name: '间谍', team: 'EVIL', description: '每个夜晚，你可以查看魔典。你可能会被当做一名好人角色，或是一名镇民，即使你已经死亡。', image: '/assets/roles/spy.png' },
                { id: 'SCARLET_WOMAN', name: '猩红女郎', team: 'EVIL', description: '如果恶魔死亡时存活玩家多于4人，你变成恶魔。（保留这个能力）', image: '/assets/roles/scarletwoman.png' },
                { id: 'BARON', name: '男爵', team: 'EVIL', description: '需要增加两名外来者来代替好人角色。（设置游戏时生效）', image: '/assets/roles/baron.png' },
                { id: 'IMP', name: '小恶魔', team: 'DEMON', description: '每个夜晚，你可以选择一名玩家：他死亡。如果你自杀，一名爪牙会变成小恶魔。', image: '/assets/roles/imp.png' }
            ]
        });
    },

    toggleRoleCard() {
        if ((this as any)._hasDraggedRole) {
            (this as any)._hasDraggedRole = false;
            return;
        }

        // If currently dragging or just finished, preventing toggle is handled by _hasDraggedRole

        // If we are about to EXPAND (currently collapsed):
        if (this.data.isRoleCollapsed) {
            const query = wx.createSelectorQuery();
            query.select('.role-info-card').boundingClientRect();
            query.exec((res) => {
                if (res[0]) {
                    const rect = res[0];
                    const sysInfo = wx.getSystemInfoSync();
                    const windowWidth = sysInfo.windowWidth;
                    const centerX = rect.left + rect.width / 2;
                    const isLeft = centerX < windowWidth / 2;

                    let style = '';
                    let screenSide = '';

                    if (isLeft) {
                        // Left side: Anchor Top-Left. Expand Right-Down.
                        // Remove transform, set explicit left/top.
                        style = `top: ${rect.top}px; left: ${rect.left}px; right: auto; bottom: auto; transform: none;`;
                        screenSide = 'left';
                    } else {
                        // Right side: Anchor Top-Right. Expand Left-Down.
                        // Remove transform, set explicit right/top.
                        style = `top: ${rect.top}px; right: ${windowWidth - rect.right}px; left: auto; bottom: auto; transform: none;`;
                        screenSide = 'right';
                    }

                    this.setData({
                        isRoleCollapsed: false,
                        roleCardStyle: style,
                        screenSide: screenSide
                    });
                }
            });
        } else {
            // If collapsing, we just collapse. The current anchor (left or right) holds, so it shrinks cleanly.
            this.setData({
                isRoleCollapsed: true
            });
        }
    },

    onRoleDragStart(e: WechatMiniprogram.TouchEvent) {
        (this as any)._roleStartX = e.touches[0].clientX;
        (this as any)._roleStartY = e.touches[0].clientY;
        (this as any)._hasDraggedRole = false;
    },

    onRoleDragMove(e: WechatMiniprogram.TouchEvent) {
        const x = e.touches[0].clientX;
        const y = e.touches[0].clientY;

        // Simple threshold check to avoid accidental drags
        if (!(this as any)._hasDraggedRole) {
            if (Math.abs(x - (this as any)._roleStartX) > 5 || Math.abs(y - (this as any)._roleStartY) > 5) {
                (this as any)._hasDraggedRole = true;
            }
        }

        if ((this as any)._hasDraggedRole) {
            this.setData({
                roleCardStyle: `top: ${y}px; left: ${x}px; transform: translate(-50%, -50%); right: auto; bottom: auto;`
            });
        }
    },

    onForceNight() {
        if (!this.data.isHost) return;
        if (this.data.phase === 'NIGHT') {
            return;
        }

        this.sendAction('END_DAY');
    },

    sendAction(actionType: string, targetId?: string, secondaryTargetId?: string) {
        if (!this.stompClient) return;

        const payload: any = {
            roomId: this.data.roomId,
            action: actionType
        };
        if (targetId) payload.targetId = targetId;
        if (secondaryTargetId) payload.secondaryTargetId = secondaryTargetId;

        this.stompClient.publish({
            destination: '/app/action',
            body: JSON.stringify(payload)
        });
    },

    addNotebookGlobalNote(msg: string) {
        const notebookCmp = this.selectComponent('.notebook-comp');
        if (notebookCmp && typeof notebookCmp.addGlobalNote === 'function') {
            notebookCmp.addGlobalNote(msg);
        } else {
            // fallback if component not ready
            const currentGlobal = wx.getStorageSync('game_global_intel') || [];
            currentGlobal.push(msg);
            wx.setStorageSync('game_global_intel', currentGlobal);
        }
    },

    stompClient: null as StompClient | null,

    async initGame() {
        const roomId = this.data.roomId;
        if (!roomId) return;

        try {
            const res: any = await request(`${SERVER_HOST}/api/room/${roomId}`, 'GET');
            if (res && res.roomId) {
                const hostSessionId = res.hostSessionId || '';
                const isNightPhase = res.phase === 'NIGHT';
                this.setData({
                    isHost: hostSessionId === this.data.mySessionId,
                    phase: isNightPhase ? 'NIGHT' : 'DAY',
                    rawPhase: res.phase === 'SETUP' ? 'DAY' : res.phase,
                    dayCount: res.dayNumber || 1,
                    backgroundClass: isNightPhase ? 'night-bg' : 'day-bg'
                });

                // Determine if "Me" is evil based on role
                const roleId = this.data.role?.id || 'unknown';
                const evilRoles = ['imp', 'poisoner', 'spy', 'scarlet_woman', 'baron'];
                const isEvil = evilRoles.includes(roleId.toLowerCase());

                const apiPlayers = res.players || [];
                // Sort by seatIndex
                apiPlayers.sort((a: any, b: any) => (a.seatIndex ?? 999) - (b.seatIndex ?? 999));

                const players = apiPlayers.map((p: any) => {
                    const isMe = p.sessionId === this.data.mySessionId;
                    return {
                        id: p.sessionId, // use string sessionId for identity
                        nickname: isMe ? `${p.nickname} (我)` : p.nickname,
                        roleName: isMe ? this.data.role.name : '',
                        avatar: p.avatarUrl || '',
                        isDead: !p.alive,
                        voteUsed: false,
                        mark: '',
                        isEvil: isMe ? isEvil : false
                    };
                });

                this.setData({ players });

                // If I am Evil, auto-show bluffs for UI effect
                if (isEvil) {
                    const storedBluffs = wx.getStorageSync('evilBluffs');
                    if (storedBluffs) {
                        this.showBluffsFromPayload(storedBluffs);
                    }
                }

                // Connect to websocket ONLY if not exists
                if (!this.stompClient) {
                    this.connectWebSocket();
                }

                // Check for first night info assigned while in waiting/draw screens
                const storedNightInfo: string[] = wx.getStorageSync('nightInfoMessages');
                if (storedNightInfo && storedNightInfo.length > 0) {
                    let firstMsg = storedNightInfo.shift() || '';

                    // Translate first msg as well
                    this.data.allRoles.forEach((r: any) => {
                        const regex = new RegExp(`\\b${r.id.toUpperCase()}\\b`, 'g');
                        firstMsg = firstMsg.replace(regex, r.name);
                    });
                    firstMsg = firstMsg.replace(/你的爪牙:\s*\n/g, '你的爪牙: 无\n');
                    firstMsg = firstMsg.replace(/你的爪牙:\s*$/g, '你的爪牙: 无');

                    wx.setStorageSync('nightInfoMessages', storedNightInfo);
                    this.setData({
                        showNightInfoModal: true,
                        nightInfoText: firstMsg,
                        nightInfoAnimating: false
                    });
                } else {
                    // 没有待展示的夜晚情报，但如果当前是夜晚阶段或者第一天白天，自动触发技能行动
                    const currentPhase = this.data.rawPhase;
                    if (currentPhase === 'NIGHT' || (currentPhase === 'DAY' && this.data.dayCount === 1)) {
                        setTimeout(() => { this.triggerNightAction(); }, 2000);
                    }
                }
            }
        } catch (e) {
            console.error('[Board] initGame failed:', e);
        }
    },

    connectWebSocket() {
        const roomId = this.data.roomId;
        const sessionId = this.data.mySessionId;
        if (!roomId || !sessionId) return;

        const client = new StompClient({
            url: WS_URL,
            reconnectDelay: 5000,
            heartbeatOutgoing: 10000,
            heartbeatIncoming: 10000,
            debug: true,
            connectHeaders: { 'login': sessionId }
        });

        this.stompClient = client;

        client.onConnect = () => {

            client.subscribe(`/topic/room/${roomId}`, (frame: any) => {
                try {
                    const event = JSON.parse(frame.body);
                    console.log('[Board][WS] 房间广播:', JSON.stringify(event));
                    this.handleRoomEvent(event);
                } catch (e) { }
            });
            client.subscribe(`/queue/room/${roomId}/user/${sessionId}`, (frame: any) => {
                try {
                    const event = JSON.parse(frame.body);
                    console.log('[Board][WS] 私人消息:', JSON.stringify(event));
                    this.handlePrivateEvent(event);
                } catch (e) { }
            });
            client.publish({
                destination: '/app/connect',
                body: JSON.stringify({ roomId, sessionId }),
            });

            // Notify server that we've seen the role and are on the board
            setTimeout(() => {
                this.sendAction('CONFIRM_ROLE');
            }, 500);
        };

        client.activate();
    },

    onUnload() {
        if (this.stompClient) {
            this.stompClient.deactivate();
        }
    },

    handleRoomEvent(event: any) {
        if (event.eventType === 'PHASE_CHANGE') {
            const phase = event.phase || event.data?.phase || 'DAY';
            const isNight = phase === 'NIGHT';
            const dayNum = event.dayNumber || event.data?.dayNumber || this.data.dayCount;

            // 从夜晚切换到白天时，展示夜间事件汇总（仅作为兜底，DAWN_DEATHS 已弹过则跳过）
            if (!isNight && this.data.phase === 'NIGHT' && !this.data.showNightSummary) {
                const events = this._nightEvents.slice();
                if (events.length === 0) {
                    events.push('昨夜平安无事。');
                }
                this.showNightSummaryModal(events, `第 ${this.data.dayCount} 夜 · 事件汇总`);
            }
            this._nightEvents = [];

            // 进入夜晚时清空事件缓冲
            if (isNight) {
                this._nightEvents = [];
            }

            this.setData({
                phase: isNight ? 'NIGHT' : 'DAY',
                rawPhase: phase,
                backgroundClass: isNight ? 'night-bg' : 'day-bg',
                dayCount: dayNum,
                isNightActionVisible: false
            });
            if (isNight) {
                this.addLog(`进入夜晚 (第 ${dayNum} 夜)`);
            } else {
                // 防止同一天 PHASE_CHANGE 触发多次导致重复
                if ((this as any)._lastDawnDay !== dayNum) {
                    (this as any)._lastDawnDay = dayNum;
                    this.addLog(`天亮了，今天是第 ${dayNum + 1} 天。`);
                }
            }
            // 进入夜晚或第一天白天时，自动触发角色技能行动
            if (isNight || (phase === 'DAY' && dayNum === 1)) {
                setTimeout(() => {
                    this.triggerNightAction();
                }, 1500);
            }
        } else if (event.eventType === 'DAWN_DEATHS') {
            // 夜晚结算：服务端推送死亡玩家列表
            const data = event.data || {};
            const deadPlayers: any[] = data.deadPlayers || [];
            const myId = this.data.mySessionId;
            let meJustDied = false;

            if (deadPlayers.length > 0) {
                const updatedPlayers = this.data.players.map(p => {
                    const dead = deadPlayers.find((d: any) => d.playerId === p.id);
                    if (dead) {
                        if (p.id === myId) {
                            meJustDied = true;
                        }
                        return { ...p, isDead: true };
                    }
                    return p;
                });
                this.setData({ players: updatedPlayers });

                // 收集死亡事件到夜间汇总
                for (const dp of deadPlayers) {
                    const name = dp.playerName || '某玩家';
                    const deathMsg = dp.playerId === myId
                        ? `💀 你死亡了。`
                        : `💀 ${name} 死亡了。`;
                    this._nightEvents.push(deathMsg);
                    this.addLog(deathMsg);
                }
            } else {
                this._nightEvents.push('昨夜平安无事。');
                this.addLog('昨夜平安无事。');
            }

            // 更新自己的死亡状态
            if (meJustDied) {
                this.setData({ isMeDead: true });
                // 守鸦人死亡时触发技能
                const roleId = (this.data.role.id || '').toLowerCase();
                if (roleId === 'ravenkeeper') {
                    this.addLog('🐦 你在夜间死亡了！守鸦人技能触发！');
                    setTimeout(() => {
                        this.triggerNightAction();
                    }, 500);
                }
            }

            // 展示夜间汇总弹窗
            this.showNightSummaryModal(this._nightEvents.slice(), `第 ${this.data.dayCount} 夜 · 事件汇总`);

        } else if (event.eventType === 'PLAYER_DEATH') {
            const data = event.data || {};
            const deadSessionId = data.sessionId || data.playerId;
            const nickname = data.nickname || data.playerName || '某玩家';
            const updatedPlayers = this.data.players.map(p => {
                if (p.id === deadSessionId) {
                    return { ...p, isDead: true };
                }
                return p;
            });
            this.setData({ players: updatedPlayers });

            // 检查是否是自己死亡
            if (deadSessionId === this.data.mySessionId) {
                this.setData({ isMeDead: true });
            }

            const deathMsg = `💀 ${nickname} 死亡了。`;
            this.addLog(deathMsg);

            // 夜间死亡事件收集
            if (this.data.phase === 'NIGHT') {
                this._nightEvents.push(deathMsg);
            }
        } else if (event.eventType === 'GAME_OVER') {
            const data = event.data || {};
            const winner = data.winningTeam || data.winner || '未知';
            const isGoodWin = winner === 'GOOD';
            const winnerText = isGoodWin ? '🛡️ 好人阵营获胜！' : '🔥 邪恶阵营获胜！';
            const message = event.message || winnerText;

            this.addLog(`🏆 游戏结束！${winnerText}`);

            // 立即关闭夜间汇总弹框，防止一闪而过
            this.dismissNightSummary();

            const roomId = this.data.roomId;
            request(`${SERVER_HOST}/api/room/${roomId}/settlement`, 'GET').then((res: any) => {
                const allRoles = this.data.allRoles || [];
                let revealList: any[] = [];

                if (res && res.players && res.players.length > 0) {
                    revealList = res.players.map((p: any) => {
                        const roleId = (p.realRole || p.role || p.roleId || '').toUpperCase();
                        const roleDef = allRoles.find((r: any) => r.id === roleId);
                        const roleName = roleDef ? roleDef.name : (p.roleName || roleId || '未知');
                        const team = roleDef ? roleDef.team : '';
                        const isEvil = ['EVIL', 'DEMON'].includes(team);
                        return {
                            nickname: p.nickname || p.playerName || '玩家',
                            roleName: roleName,
                            isDead: p.isDead || !p.alive,
                            isEvil: isEvil,
                            isMe: p.sessionId === this.data.mySessionId || p.playerId === this.data.mySessionId
                        };
                    });
                } else {
                    revealList = this.data.players.map((p: any) => {
                        const isMe = p.id === this.data.mySessionId;
                        return {
                            nickname: p.nickname || '玩家',
                            roleName: isMe ? this.data.role.name : '???',
                            isDead: p.isDead,
                            isEvil: isMe ? p.isEvil : false,
                            isMe: isMe
                        };
                    });
                }

                this.setData({
                    isNightActionVisible: false,
                    showNightInfoModal: false,
                    showBluffPicker: false,
                    showNightSummary: false,
                    showSkillsList: false,
                    showGameOver: true,
                    gameOverWinner: winnerText,
                    gameOverMessage: message,
                    gameOverIsGoodWin: isGoodWin,
                    gameOverPlayers: revealList
                });
            }).catch((err: any) => {
                console.error('[Board] fetch settlement failed:', err);
                const revealList = this.data.players.map((p: any) => {
                    const isMe = p.id === this.data.mySessionId;
                    return {
                        nickname: p.nickname || '玩家',
                        roleName: isMe ? this.data.role.name : '???',
                        isDead: p.isDead,
                        isEvil: isMe ? p.isEvil : false,
                        isMe: isMe
                    };
                });
                this.setData({
                    isNightActionVisible: false,
                    showNightInfoModal: false,
                    showBluffPicker: false,
                    showNightSummary: false,
                    showSkillsList: false,
                    showGameOver: true,
                    gameOverWinner: winnerText,
                    gameOverMessage: message,
                    gameOverIsGoodWin: isGoodWin,
                    gameOverPlayers: revealList
                });
            });
        } else if (event.eventType === 'PLAYER_JOINED' || event.eventType === 'PLAYER_LEFT') {
            this.initGame();
        } else if (event.eventType === 'NOMINATION') {
            const message = event.message || '有人发起了提名';

            // Show custom modal instead of wx.showModal
            this.setData({
                showNominationModal: true,
                nominationMessage: message
            });

            // Write to notebook overview
            this.addNotebookGlobalNote(`⚖️ 提名发起：${message}`);

        } else if (event.eventType === 'VOTE_NOTIFY') {
            // Assume the backend might send a VOTE_NOTIFY event when someone votes
            const message = event.message || '有玩家进行了投票';
            this.addNotebookGlobalNote(`✅ 投票通知：${message}`);
        }
    },

    handlePrivateEvent(event: any) {
        if (event.eventType === 'ROOM_STATE') {
            const res = event.room || event.data;
            if (res) {
                const isNightPhase = res.phase === 'NIGHT';
                this.setData({
                    isHost: res.hostSessionId === this.data.mySessionId,
                    phase: isNightPhase ? 'NIGHT' : 'DAY',
                    rawPhase: res.phase === 'SETUP' ? 'DAY' : res.phase,
                    dayCount: res.dayNumber || 1,
                    backgroundClass: isNightPhase ? 'night-bg' : 'day-bg'
                });

                const roleId = this.data.role?.id || 'unknown';
                const evilRoles = ['imp', 'poisoner', 'spy', 'scarlet_woman', 'baron'];
                const isEvil = evilRoles.includes(roleId.toLowerCase());

                const apiPlayers = res.players || [];
                apiPlayers.sort((a: any, b: any) => (a.seatIndex ?? 999) - (b.seatIndex ?? 999));

                const players = apiPlayers.map((p: any) => {
                    const isMe = p.sessionId === this.data.mySessionId;
                    // Keep track of frontend-specific local states
                    const existingP = this.data.players.find((oldP: any) => oldP.id === p.sessionId);
                    return {
                        id: p.sessionId,
                        nickname: isMe ? `${p.nickname} (我)` : p.nickname,
                        roleName: isMe ? this.data.role.name : '',
                        avatar: p.avatarUrl || '',
                        isDead: !p.alive,
                        voteUsed: existingP ? existingP.voteUsed : false,
                        mark: existingP ? existingP.mark : '',
                        isEvil: isMe ? isEvil : false,
                        bluff: existingP ? existingP.bluff : ''
                    };
                });
                this.setData({ players });
            }
        } else if (event.eventType === 'NIGHT_INFO') {


            let infoMsg = event.data?.info?.message || event.data?.message;
            if (infoMsg) {
                // Translate role codes to Chinese names
                this.data.allRoles.forEach((r: any) => {
                    const regex = new RegExp(`\\b${r.id.toUpperCase()}\\b`, 'g');
                    infoMsg = infoMsg.replace(regex, r.name);
                });

                // If minions are empty, add "无"
                infoMsg = infoMsg.replace(/你的爪牙:\s*\n/g, '你的爪牙: 无\n');
                infoMsg = infoMsg.replace(/你的爪牙:\s*$/g, '你的爪牙: 无');

                // Auto write info to notebook for "Me"
                const infoType = event.data?.infoType || '';
                const mySessionId = this.data.mySessionId;

                const startingInfoTypes = ['WASHERWOMAN_INFO', 'LIBRARIAN_INFO', 'INVESTIGATOR_INFO', 'CHEF_INFO', 'EMPATH_INFO', 'FORTUNE_TELLER_INFO', 'UNDERTAKER_INFO', 'RAVENKEEPER_INFO', 'DEMON_INFO', 'MINION_INFO'];

                if (mySessionId && startingInfoTypes.includes(infoType)) {
                    // Show in popup instead of saving immediately (will save on confirm)
                    this.setData({
                        showNightInfoModal: true,
                        nightInfoText: infoMsg,
                        nightInfoAnimating: false
                    });
                }
            }

            if (event.data?.infoType === 'MINION_INFO' && event.data?.info?.bluffs) {
                wx.setStorageSync('evilBluffs', event.data.info.bluffs);
                this.showBluffsFromPayload(event.data.info.bluffs);
            }
        }
    },

    showBluffsFromPayload(bluffsStr: string) {
        if (!bluffsStr) return;
        const bluffsArray = bluffsStr.split(',').map((s: string) => {
            const cleanId = s.trim().toUpperCase();
            const roleDef = this.data.allRoles.find(r => r.id.toUpperCase() === cleanId);
            return roleDef ? roleDef.name : s.trim();
        });

        this.setData({
            bluffs: bluffsArray,
            showBluffPicker: true
        });
    },

    onSelectBluff(e: any) {
        const bluff = e.currentTarget.dataset.role;
        this.setData({
            selectedBluff: bluff
        });
    },

    onConfirmBluff() {
        const bluff = this.data.selectedBluff;
        if (!bluff) return;

        const myIndex = this.data.players.findIndex(p => p.id === this.data.mySessionId);

        if (myIndex !== -1) {
            this.setData({
                showBluffPicker: false,
                [`players[${myIndex}].bluff`]: bluff
            });
        } else {
            this.setData({
                showBluffPicker: false,
                'players[0].bluff': bluff // fallback
            });
        }



        let bluffId = bluff;
        const roleDef = this.data.allRoles.find(r => r.name === bluff);
        if (roleDef) {
            bluffId = roleDef.id.toUpperCase();
        } else {
            // Check dictionary if name matching fails
            const dictDef = [
                { id: 'WASHERWOMAN', name: '洗衣妇' },
                { id: 'LIBRARIAN', name: '图书管理员' },
                { id: 'INVESTIGATOR', name: '调查员' },
                { id: 'CHEF', name: '厨师' },
                { id: 'EMPATH', name: '共情者' },
                { id: 'FORTUNE_TELLER', name: '占卜师' },
                { id: 'UNDERTAKER', name: '掘墓人' },
                { id: 'MONK', name: '僧侣' },
                { id: 'RAVENKEEPER', name: '守鸦人' },
                { id: 'VIRGIN', name: '贞节者' },
                { id: 'SLAYER', name: '杀手' },
                { id: 'SOLDIER', name: '士兵' },
                { id: 'MAYOR', name: '市长' },
                { id: 'BUTLER', name: '管家' },
                { id: 'DRUNK', name: '酒鬼' },
                { id: 'RECLUSE', name: '隐士' },
                { id: 'SAINT', name: '圣徒' },
                { id: 'POISONER', name: '下毒者' },
                { id: 'SPY', name: '间谍' },
                { id: 'SCARLET_WOMAN', name: '猩红女郎' },
                { id: 'BARON', name: '男爵' },
                { id: 'IMP', name: '小恶魔' }
            ].find(r => r.name === bluff);
            if (dictDef) bluffId = dictDef.id;
        }

        this.sendAction('SELECT_BLUFF', bluffId);

        // 如果是从夜晚情报确认流程跳转来的（小恶魔），此时补发 CONFIRM_NIGHT_INFO
        if ((this as any)._pendingConfirmNightInfo) {
            (this as any)._pendingConfirmNightInfo = false;
            this.sendAction('CONFIRM_NIGHT_INFO');
        }

        // After selecting bluff, trigger night action
        setTimeout(() => {
            this.triggerNightAction();
        }, 1000);
    },

    onConfirmNomination() {
        this.setData({ showNominationModal: false });
        this.sendAction('VOTE_YES');
        this.addNotebookGlobalNote(`你已同意了提名`);
    },

    onCancelNomination() {
        this.setData({ showNominationModal: false });
        this.sendAction('VOTE_NO');
        this.addNotebookGlobalNote(`你已拒绝了提名`);
    },

    onConfirmNightInfo() {
        const notebookCmp = this.selectComponent('.notebook-comp');
        if (notebookCmp) {
            notebookCmp.createSelectorQuery().select('.notebook-trigger').boundingClientRect((rect) => {
                this._startFlyAnimation(rect);
            }).exec();
        } else {
            this._startFlyAnimation(null);
        }
    },

    _startFlyAnimation(rect: any) {
        let animX = 35 * (wx.getSystemInfoSync().windowWidth / 100);
        let animY = 40 * (wx.getSystemInfoSync().windowHeight / 100);

        if (rect) {
            const sysInfo = wx.getSystemInfoSync();
            animX = rect.left + rect.width / 2 - sysInfo.windowWidth / 2;
            animY = rect.top + rect.height / 2 - sysInfo.windowHeight / 2;
        }

        this.setData({
            nightInfoAnimating: true,
            nightInfoAnimStyle: `--anim-x: ${animX}px; --anim-y: ${animY}px;`
        });

        setTimeout(() => {
            const infoMsg = this.data.nightInfoText;
            const mySessionId = this.data.mySessionId;
            if (mySessionId && infoMsg) {
                const intel = wx.getStorageSync('game_intel') || {};
                const currentIntel = intel[mySessionId] || '';
                const newIntel = `【第${this.data.dayCount}夜情报】：${infoMsg}`;

                if (!currentIntel.includes(infoMsg)) {
                    intel[mySessionId] = currentIntel ? currentIntel + '\n' + newIntel : newIntel;
                    wx.setStorageSync('game_intel', intel);
                }

                const notebookCmp = this.selectComponent('.notebook-comp');
                if (notebookCmp) {
                    notebookCmp.loadNotes();
                }
            }
            // Hide modal and complete
            this.setData({
                showNightInfoModal: false,
                nightInfoAnimating: false,
                nightInfoText: '',
                nightInfoAnimStyle: ''
            });

            const roleId = (this.data.role.id || '').toLowerCase();
            if (roleId === 'imp') {
                // 小恶魔：先弹出伪装身份选择，选择确认后再发 CONFIRM_NIGHT_INFO
                const storedBluffs = wx.getStorageSync('evilBluffs');
                if (storedBluffs) {
                    this.showBluffsFromPayload(storedBluffs);
                }
                // 标记需要在确认 bluff 后发送 CONFIRM_NIGHT_INFO
                (this as any)._pendingConfirmNightInfo = true;
            } else {
                // 其他角色：直接通知服务器
                this.sendAction('CONFIRM_NIGHT_INFO');
            }

        }, 600); // Wait 0.6s to match css animation
    },

    startNightPhase() {
        // Send /api/game/{roomId}/action to tell backend we want to go to night?
        // Let's rely on host button to trigger it?
        // Let's do nothing on UI simulation, rely on backend
    },

    startDayPhase(_killedPlayers: string[] = []) {
        // Obsolete UI simulation. Rely on backend

    },

    triggerNightAction() {
        const roleId = (this.data.role.id || '').toLowerCase();
        const rawPhase = this.data.rawPhase;
        const phaseName = rawPhase === 'NIGHT' ? '今晚' : '当前';
        const prefix = rawPhase === 'NIGHT' ? '🌙' : '🌟';

        // 已死亡的玩家不再行动（守鸦人除外，守鸦人的死亡触发通过 DAWN_DEATHS 单独处理）
        if (this.data.isMeDead && roleId !== 'ravenkeeper') {
            this.addLog(`${prefix} 你已死亡，无法行动。`);
            this.sendAction('SKIP_ABILITY');
            return;
        }

        // 需要夜晚选择目标的角色列表
        const activeRoles = ['imp', 'poisoner', 'monk', 'ravenkeeper', 'fortune_teller', 'butler', 'spy'];

        // 第一天限制：如果游戏逻辑强制需要第一天不行动（如僧侣、掘墓人）
        if (this.data.dayCount === 1) {
            if (roleId === 'monk' || roleId === 'undertaker') {
                this.addLog(`${prefix} 第一天，你不需要行动。`);
                this.sendAction('SKIP_ABILITY');
                return;
            }
        }

        // 小恶魔只在夜晚阶段才弹出行动界面，白天不弹出
        if (roleId === 'imp' && rawPhase !== 'NIGHT') {
            return;
        }

        // 守鸦人：只在自己死亡时才触发
        if (roleId === 'ravenkeeper') {
            const me = this.data.players.find(p => p.id === this.data.mySessionId);
            if (!me || !me.isDead) {
                // 守鸦人还活着，不需要行动（等后端发通知）
                this.addLog(`${prefix} ${phaseName}你没有需要主动发动的技能。`);
                this.sendAction('SKIP_ABILITY');
                return;
            }
        }

        if (!activeRoles.includes(roleId)) {
            // 被动角色或无夜间行动
            this.addLog(`${prefix} ${phaseName}你没有需要主动发动的技能。`);
            this.sendAction('SKIP_ABILITY');
            return;
        }

        // 根据角色生成专属提示
        let skillPrompt = '';
        switch (roleId) {
            case 'imp':
                skillPrompt = '🗡️ 请选择你要杀死的目标';
                break;
            case 'poisoner':
                skillPrompt = '🧪 请选择你要下毒的目标（被下毒的玩家今晚和明天能力失效）';
                break;
            case 'monk':
                skillPrompt = '🛡️ 请选择你要保护的玩家（不能选自己，今晚恶魔无法杀死他）';
                break;
            case 'butler':
                skillPrompt = '🍷 请选择你的主人（明天只有当他投票时你才能投票）';
                break;
            case 'fortune_teller':
                skillPrompt = '🔮 请选择两名玩家进行占卜（你会得知他们之中是否有恶魔）';
                break;
            case 'ravenkeeper':
                skillPrompt = '🐦 你已在夜间死亡！请选择一名玩家查看其真实角色';
                break;
            case 'spy':
                skillPrompt = '🕵️ 你可以查看魔典中的角色信息（等待说书人通知）';
                break;
            default:
                skillPrompt = '请选择一名玩家使用技能';
                break;
        }

        // 间谍特殊处理：只是查看信息，不需要选择目标
        if (roleId === 'spy') {
            this.addLog('🕵️ 间谍：等待说书人展示魔典信息...');
            this.sendAction('SKIP_ABILITY');
            return;
        }

        // 计算合法目标
        let validTargets: string[] = [];
        const myId = this.data.mySessionId;
        const players = this.data.players || [];

        switch (roleId) {
            case 'imp':
            case 'poisoner':
                // 小恶魔/下毒者: 选择存活玩家（包含自己）
                validTargets = players.filter(p => !p.isDead).map(p => p.id);
                break;
            case 'monk':
            case 'butler':
                // 僧侣/管家: 选择除自己以外的存活玩家
                validTargets = players.filter(p => !p.isDead && p.id !== myId).map(p => p.id);
                break;
            case 'ravenkeeper':
                // 守鸦人: 死亡时发动，选择除自己以外的任意玩家（无论死活）
                validTargets = players.filter(p => p.id !== myId).map(p => p.id);
                break;
            case 'fortune_teller':
                // 占卜师: 选择任意玩家（无论死活，原则上也能选自己）
                validTargets = players.map(p => p.id);
                break;
            default:
                // 默认限制为存活玩家
                validTargets = players.filter(p => !p.isDead).map(p => p.id);
                break;
        }

        this.setData({
            isNightActionVisible: true,
            nightActionData: {
                skillId: roleId,
                skillPrompt: skillPrompt,
                roleName: this.data.role.name,
                validTargets: validTargets,
                maxTargets: roleId === 'fortune_teller' ? 2 : 1
            }
        });
    },

    onNightAction(e: any) {
        const { targetPlayerId } = e.detail;


        this.setData({ isNightActionVisible: false });


        const roleId = this.data.role.id.toLowerCase();
        if (roleId === 'butler') {
            this.sendAction('CHOOSE_MASTER', targetPlayerId);
        } else {
            this.sendAction('USE_ABILITY', targetPlayerId);
        }
    },

    onCancelNightAction() {
        this.setData({ isNightActionVisible: false });
        this.addLog('你跳过了行动。');

        // 通知服务器跳过技能
        this.sendAction('SKIP_ABILITY');
    },

    triggerNightOutcome(targetId: string | null) {
        // Send actual action to backend in future iteration.
        // For now just close UI.
        this.addLog('你执行了行动' + (targetId ? ' 目标: ' + targetId : ''));
    },

    onConsumeVote(e: any) {
        const { index } = e.detail;
        const player = this.data.players[index];
        if (player.voteUsed) return;

        wx.showModal({
            title: '使用死票',
            content: `确定要使用 ${player.nickname} 的死票吗？`,
            success: (res) => {
                if (res.confirm) {
                    this.setData({
                        [`players[${index}].voteUsed`]: true
                    });
                    this.addLog(`${player.nickname} 使用了死后投票权。`);
                }
            }
        });
    },

    onPlayerTap(e: any) {
        const { player, index } = e.detail;
        const markOptions = ['标记：好人 (蓝)', '标记：坏人 (红)', '标记：存疑 (黄)', '清除标记'];
        const isMeSlayer = this.data.role.id.toLowerCase() === 'slayer';
        const isDayPhase = this.data.phase === 'DAY';

        let itemList = [player.nickname, ...markOptions];
        let nominateIndex = -1;

        if (isDayPhase && !player.isDead) {
            itemList.push('发起提名');
            nominateIndex = itemList.length - 1;
        }

        let slayerIndex = -1;
        if (isMeSlayer && isDayPhase) {
            itemList.push('🔫 开枪射杀 (杀手专享)');
            slayerIndex = itemList.length - 1;
        }

        wx.showActionSheet({
            itemList,
            success: (res) => {
                const tapIndex = res.tapIndex;
                if (tapIndex === 0) {
                    return;
                } else if (tapIndex >= 1 && tapIndex <= 4) {
                    this.updatePlayerMark(index, tapIndex);
                } else if (nominateIndex !== -1 && tapIndex === nominateIndex) {
                    this.sendAction('NOMINATE', player.id);
                } else if (slayerIndex !== -1 && tapIndex === slayerIndex) {
                    wx.showModal({
                        title: '发动杀手技能',
                        content: `确定要开枪射杀 ${player.nickname} 吗？本局限一次。`,
                        success: (modalRes) => {
                            if (modalRes.confirm) {
                                this.sendAction('SLAYER_SHOT', player.id);
                            }
                        }
                    });
                }
            }
        });
    },

    updatePlayerMark(index: number, actionIndex: number) {
        // actionIndex: 1=Good, 2=Bad, 3=Suspect, 4=Clear
        let mark = '';
        if (actionIndex === 1) mark = 'GOOD';
        else if (actionIndex === 2) mark = 'BAD';
        else if (actionIndex === 3) mark = 'SUSPECT';

        const key = `players[${index}].mark`;
        this.setData({ [key]: mark });
    },

    addLog(msg: string) {
        const logs = [...this.data.messageLog, msg];
        const lastIndex = logs.length - 1;
        // 滚动到最新消息（通过 scroll-into-view 定位到最后一条 log-item 的 id）
        this.setData({ messageLog: logs, logScrollAnchor: `log-item-${lastIndex}` });
    },

    toggleSkillsList() {
        this.setData({ showSkillsList: !this.data.showSkillsList });
    },

    toggleSkillCategory(e: any) {
        const category = e.currentTarget.dataset.category as keyof typeof this.data.skillCategoriesState;
        const key = `skillCategoriesState.${category}`;
        this.setData({
            [key]: !this.data.skillCategoriesState[category]
        });
    },

    showNightSummaryModal(events: string[], title: string) {
        // 游戏已结束时不弹出夜间汇总
        if (this.data.showGameOver) return;

        if ((this as any)._nightSummaryTimer) {
            clearTimeout((this as any)._nightSummaryTimer);
            (this as any)._nightSummaryTimer = null;
        }
        this.setData({
            showNightSummary: true,
            nightSummaryEvents: events,
            nightSummaryTitle: title
        });
        (this as any)._nightSummaryTimer = setTimeout(() => {
            if (this.data.showNightSummary) {
                this.dismissNightSummary();
            }
        }, 5000);
    },

    dismissNightSummary() {
        if ((this as any)._nightSummaryTimer) {
            clearTimeout((this as any)._nightSummaryTimer);
            (this as any)._nightSummaryTimer = null;
        }
        this.setData({
            showNightSummary: false,
            nightSummaryEvents: [],
            nightSummaryTitle: ''
        });
    },

    returnToHome() {
        // 断开 WebSocket
        if (this.stompClient) {
            this.stompClient.deactivate();
            this.stompClient = null;
        }
        // 清除游戏状态
        wx.removeStorageSync('assignedRole');
        wx.removeStorageSync('nightInfoMessages');
        wx.removeStorageSync('evilBluffs');
        wx.removeStorageSync('game_intel');
        wx.removeStorageSync('game_notes');
        // 返回首页
        wx.reLaunch({
            url: '/pages/home/index'
        });
    },

    playAgain() {
        // 断开 WebSocket
        if (this.stompClient) {
            this.stompClient.deactivate();
            this.stompClient = null;
        }
        // 清除游戏状态
        wx.removeStorageSync('assignedRole');
        wx.removeStorageSync('nightInfoMessages');
        wx.removeStorageSync('evilBluffs');
        wx.removeStorageSync('game_intel');
        wx.removeStorageSync('game_notes');
        // 返回房间等待界面
        wx.reLaunch({
            url: `/pages/room/waiting?roomId=${this.data.roomId}&isHost=false`
        });
    },

    stopProp() { }
});
