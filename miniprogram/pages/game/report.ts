// pages/game/report.ts
Page({
    data: {
        winnerTeam: 'Good', // Good or Evil
        mvp: {
            nickname: 'Alice',
            roleName: '占卜师',
            reason: '准确查验出恶魔，并在关键轮次带领好人投票。',
            avatar: ''
        },
        gameDuration: '45分钟',
        deathOrder: [
            { nickname: 'Bob', role: 'Soldier', day: 1 },
            { nickname: 'Charlie', role: 'Monk', day: 2 }
        ]
    },

    onLoad(options: any) {
        // In real app, get data from server or global state
    },

    backToHome() {
        wx.reLaunch({
            url: '/pages/home/index'
        });
    },

    shareReport() {
        wx.showToast({ title: '已生成长图', icon: 'success' });
    }
});
