
Page({
    data: {
        nickname: '',
        roomId: '',
        avatarUrl: '',
        avatars: [
            '/assets/avatars/cat.svg',
            '/assets/avatars/dog.svg',
            '/assets/avatars/rabbit.svg',
            '/assets/avatars/bear.svg'
        ]
    },

    onLoad() {
        const savedNickname = wx.getStorageSync('nickname');
        const savedAvatar = wx.getStorageSync('avatarUrl');
        let sessionId = wx.getStorageSync('sessionId');

        if (!sessionId) {
            sessionId = 'user_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
            wx.setStorageSync('sessionId', sessionId);
        }

        if (savedNickname) {
            this.setData({ nickname: savedNickname });
        }

        if (savedAvatar) {
            this.setData({ avatarUrl: savedAvatar });
        } else {
            this.randomAvatar();
        }
    },

    randomAvatar() {
        const randomIndex = Math.floor(Math.random() * this.data.avatars.length);
        this.setData({ avatarUrl: this.data.avatars[randomIndex] });
    },

    changeAvatar() {
        const currentIcon = this.data.avatarUrl;
        const currentIndex = this.data.avatars.indexOf(currentIcon);
        const nextIndex = (currentIndex + 1) % this.data.avatars.length;
        this.setData({ avatarUrl: this.data.avatars[nextIndex] });
    },

    onInputNickname(e: WechatMiniprogram.Input) {
        this.setData({ nickname: e.detail.value });
    },

    onInputRoomId(e: WechatMiniprogram.Input) {
        this.setData({ roomId: e.detail.value });
    },


    setNickname() {
        if (!this.data.nickname) {
            wx.showToast({ title: '请输入昵称', icon: 'none' });
            return false;
        }
        wx.setStorageSync('nickname', this.data.nickname);
        wx.setStorageSync('avatarUrl', this.data.avatarUrl);
        return true;
    },

    async createRoom() {
        if (!this.setNickname()) return;

        // Ensure completely clean state for a new game asynchronously
        wx.removeStorage({ key: 'nightInfoMessages' });
        wx.removeStorage({ key: 'evilBluffs' });
        wx.removeStorage({ key: 'game_intel' });
        wx.removeStorage({ key: 'game_notes' });
        wx.removeStorage({ key: 'assignedRole' });
        wx.removeStorage({ key: 'pendingRoomData' });

        wx.navigateTo({
            url: `/pages/room/waiting?action=create`
        });
    },

    async joinRoom() {
        if (!this.data.roomId) {
            wx.showToast({ title: '请输入房间号', icon: 'none' });
            return;
        }

        if (!this.setNickname()) return;

        // Ensure completely clean state when joining a new game asynchronously
        wx.removeStorage({ key: 'nightInfoMessages' });
        wx.removeStorage({ key: 'evilBluffs' });
        wx.removeStorage({ key: 'game_intel' });
        wx.removeStorage({ key: 'game_notes' });
        wx.removeStorage({ key: 'assignedRole' });
        wx.removeStorage({ key: 'pendingRoomData' });

        wx.navigateTo({
            url: `/pages/room/waiting?action=join&roomId=${this.data.roomId}`
        });
    }
});
