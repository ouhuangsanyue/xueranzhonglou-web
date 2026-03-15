// pages/game/draw.ts
Page({
    data: {
        isFlipped: false,
        role: {
            id: 'unknown',
            name: '正在获取身份...',
            team: 'unknown',
            teamText: '未知',
            description: '请稍候...',
            image: '/assets/roles/unknown.png'
        },
        nightInfo: '',
        playerCount: 12,
        roomId: ''
    },

    getFactionText(faction: string): string {
        switch ((faction || '').toUpperCase()) {
            case 'VILLAGER': return '村民';
            case 'OUTSIDER': return '外来者';
            case 'MINION': return '爪牙';
            case 'DEMON': return '恶魔';
            default: return '未知';
        }
    },

    onLoad(options: any) {
        if (options.playerCount) {
            this.setData({ playerCount: parseInt(options.playerCount) });
        }
        if (options.roomId) {
            this.setData({ roomId: options.roomId });
        }

        const rolesDictionary = [
            { id: 'WASHERWOMAN', name: '洗衣妇', team: 'villager', teamText: '村民', description: '你在首夜会得知两名玩家中的一名是特定的村民。', image: '/assets/roles/washerwoman.png' },
            { id: 'LIBRARIAN', name: '图书管理员', team: 'villager', teamText: '村民', description: '你在首夜会得知两名玩家中的一名是特定的外来者。(或得知没有外来者在场)', image: '/assets/roles/librarian.png' },
            { id: 'INVESTIGATOR', name: '调查员', team: 'villager', teamText: '村民', description: '你在首夜会得知两名玩家中的一名是特定的爪牙。', image: '/assets/roles/investigator.png' },
            { id: 'CHEF', name: '厨师', team: 'villager', teamText: '村民', description: '你在首夜会得知场上有多少对邪恶玩家相邻坐着。', image: '/assets/roles/chef.png' },
            { id: 'EMPATH', name: '共情者', team: 'villager', teamText: '村民', description: '每个夜晚，你会得知你存活的邻座中有多少名是邪恶玩家。', image: '/assets/roles/empath.png' },
            { id: 'FORTUNE_TELLER', name: '占卜师', team: 'villager', teamText: '村民', description: '每个夜晚，选择两名玩家：你会得知他们其中是否有恶魔。有一名好人玩家会被你错误地认为是恶魔。', image: '/assets/roles/fortuneteller.png' },
            { id: 'UNDERTAKER', name: '掘墓人', team: 'villager', teamText: '村民', description: '每个夜晚*，你会得知今天被处决的玩家的角色。', image: '/assets/roles/undertaker.png' },
            { id: 'MONK', name: '僧侣', team: 'villager', teamText: '村民', description: '每个夜晚*，选择一名其他玩家：今晚恶魔无法杀死他。', image: '/assets/roles/monk.png' },
            { id: 'RAVENKEEPER', name: '守鸦人', team: 'villager', teamText: '村民', description: '如果你在夜间死亡，你会被唤醒并选择一名玩家：你会得知他的角色。', image: '/assets/roles/ravenkeeper.png' },
            { id: 'VIRGIN', name: '贞节者', team: 'villager', teamText: '村民', description: '第一次有村民提名你时，该村民立即被处决。', image: '/assets/roles/virgin.png' },
            { id: 'SLAYER', name: '杀手', team: 'villager', teamText: '村民', description: '游戏中一次，在白天，公开选择一名玩家：如果他是恶魔，他死亡。', image: '/assets/roles/slayer.png' },
            { id: 'SOLDIER', name: '士兵', team: 'villager', teamText: '村民', description: '你无法被恶魔杀死。', image: '/assets/roles/soldier.png' },
            { id: 'MAYOR', name: '市长', team: 'villager', teamText: '村民', description: '如果只剩下3名玩家存活且当天没有人被处决，你的阵营获胜。如果你被恶魔杀死，另一名玩家可能代替你死亡。', image: '/assets/roles/mayor.png' },
            { id: 'BUTLER', name: '管家', team: 'outsider', teamText: '外来者', description: '每个夜晚，选择一名玩家（不能是你自己）：明天，只有当你的主人投票时你才能投票。', image: '/assets/roles/butler.png' },
            { id: 'DRUNK', name: '酒鬼', team: 'outsider', teamText: '外来者', description: '你不知道你是酒鬼。你以为自己是一名村民，但你不是。', image: '/assets/roles/drunk.png' },
            { id: 'RECLUSE', name: '隐士', team: 'outsider', teamText: '外来者', description: '你可能被视为邪恶阵营或特定的爪牙/恶魔，即使你已死亡。', image: '/assets/roles/recluse.png' },
            { id: 'SAINT', name: '圣徒', team: 'outsider', teamText: '外来者', description: '如果你被处决，你的阵营输掉游戏。', image: '/assets/roles/saint.png' },
            { id: 'POISONER', name: '毒师', team: 'minion', teamText: '爪牙', description: '每个夜晚，选择一名玩家：他的能力今晚和明天白天都会失效。', image: '/assets/roles/poisoner.png' },
            { id: 'SPY', name: '间谍', team: 'minion', teamText: '爪牙', description: '每个夜晚，你可以查看魔典。你可能被视为好人阵营。即使你已死亡，你仍可能被视为好人。', image: '/assets/roles/spy.png' },
            { id: 'SCARLET_WOMAN', name: '猩红女郎', team: 'minion', teamText: '爪牙', description: '如果场上有5名或更多玩家存活且恶魔死亡，你变成恶魔。', image: '/assets/roles/scarletwoman.png' },
            { id: 'BARON', name: '男爵', team: 'minion', teamText: '爪牙', description: '场上有+2外来者。', image: '/assets/roles/baron.png' },
            { id: 'IMP', name: '小恶魔', team: 'demon', teamText: '恶魔', description: '每个夜晚*，选择一名玩家：他死亡。如果你以这种方式自杀，一名爪牙会变成小恶魔。', image: '/assets/roles/imp.png' }
        ];

        this.loadRole(rolesDictionary, 0);
    },

    loadRole(rolesDictionary: any[], retryCount: number) {
        const assignedRole = wx.getStorageSync('assignedRole');

        if (!assignedRole) {
            // 角色数据还没到，重试（最多 5 次）
            if (retryCount < 5) {
                setTimeout(() => {
                    this.loadRole(rolesDictionary, retryCount + 1);
                }, 1000);
            }
            return;
        }

        // First respect seenRole exactly as WS sends
        const roleName = assignedRole.seenRole || assignedRole.realRole || assignedRole.roleName || assignedRole.name || '未知身份';
        // Match against Chinese name or English ID
        let roleDef = rolesDictionary.find(r =>
            r.name === roleName ||
            r.id.toUpperCase() === String(roleName).toUpperCase()
        );

        if (roleDef) {
            this.setData({ role: roleDef });
        } else {
            this.setData({
                role: {
                    id: assignedRole.roleId || assignedRole.id || 'unknown',
                    name: roleName,
                    team: (assignedRole.faction || assignedRole.team || 'unknown').toLowerCase(),
                    teamText: this.getFactionText(assignedRole.faction || assignedRole.team),
                    description: assignedRole.abilityDescription || assignedRole.description || '暂无描述',
                    image: `/assets/roles/${(assignedRole.roleId || assignedRole.id || String(roleName)).toLowerCase()}.png`
                }
            });
        }

        // Read night info that might have been received during ROLE_ASSIGNMENT phase
        const nightInfoMessages = wx.getStorageSync('nightInfoMessages') || [];
        if (nightInfoMessages.length > 0) {
            this.setData({ nightInfo: nightInfoMessages.join('\n') });
        }
    },

    flipCard() {
        this.setData({ isFlipped: !this.data.isFlipped });
    },

    confirmRole() {
        const role = this.data.role;
        // Encode complex fields
        const params = `roomId=${this.data.roomId}&playerCount=${this.data.playerCount}&roleId=${role.id}&roleName=${role.name}&roleDesc=${encodeURIComponent(role.description)}&roleImage=${encodeURIComponent(role.image)}`;
        wx.redirectTo({
            url: `/pages/game/board?${params}`
        });
    }
});
