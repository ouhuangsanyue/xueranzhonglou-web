Component({
    properties: {
        players: {
            type: Array,
            value: []
        },
        myId: {
            type: String,
            value: ''
        }
    },

    data: {
        isOpen: false,
        notes: {} as Record<string, string>,
        intel: {} as Record<string, string>,
        selectedPlayerId: '',
        selectedPlayerName: '',
        stylePos: '', // To control position
        isDragging: false, // internal flag for interaction feedback
        viewAllMode: false, // New state for viewing all notes
        unreadCount: 0,
        globalIntel: [] as string[]
    },

    lifetimes: {
        attached() {
            this.loadNotes();

            // Initialize position variables
            (this as any)._lastX = 0;
            (this as any)._lastY = 0;
            (this as any)._canDrag = false;
        }
    },

    /**
     * Component methods
     */
    methods: {
        loadNotes() {
            const notes = wx.getStorageSync('game_notes') || {};
            const intel = wx.getStorageSync('game_intel') || {};
            const globalIntel = wx.getStorageSync('game_global_intel') || [];
            this.setData({ notes, intel, globalIntel });
        },
        addGlobalNote(msg: string) {
            const currentGlobal = wx.getStorageSync('game_global_intel') || [];
            currentGlobal.push(msg);
            wx.setStorageSync('game_global_intel', currentGlobal);

            // Only increment unread if notebook is not currently open
            const newUnread = this.data.isOpen ? 0 : this.data.unreadCount + 1;

            this.setData({
                globalIntel: currentGlobal,
                unreadCount: newUnread
            });

            // Re-trigger animation by removing and re-adding class (handled via wxml data-binding or setTimeout trick)
            // Here we'll just toggle a temporary flag if we want to restart animation, but pure CSS with continuous animation or keyframe is easier.
        },
        toggle() {
            if ((this as any)._hasDragged) {
                (this as any)._hasDragged = false;
                return;
            }
            this.setData({ isOpen: !this.data.isOpen });
            if (this.data.isOpen) {
                this.setData({ unreadCount: 0 }); // reset unread when opened
            }
        },

        // Dragging Logic
        onTouchStart(e: WechatMiniprogram.TouchEvent) {
            (this as any)._startX = e.touches[0].clientX;
            (this as any)._startY = e.touches[0].clientY;
            (this as any)._hasDragged = false; // Reset drag flag
            (this as any)._canDrag = false; // Reset drag permission
        },

        onLongPress(_e: WechatMiniprogram.TouchEvent) {
            (this as any)._canDrag = true;
            (this as any)._hasDragged = true; // Mark as dragged to prevent toggle
            wx.vibrateShort({ type: 'medium' }); // Feedback

            // Initialize position for dragging based on current touch if getting element rect is too slow
            // Better to update position to center on finger or keep relative offset

            // We need current element position to calculate offset. 
            // But to simplify, we can just center it or use the touch point.
            // Let's snap the center to the finger for now or just move it.
        },

        onTouchMove(e: WechatMiniprogram.TouchEvent) {
            if (!(this as any)._canDrag) return;

            const x = e.touches[0].clientX;
            const y = e.touches[0].clientY;

            // Simple drag: center the element on the finger
            // The element is 100rpx ~ 50px.
            const w = 50;
            const h = 50;

            // Boundary checks
            const { windowWidth, windowHeight } = wx.getSystemInfoSync();
            let newLeft = x - w / 2;
            let newTop = y - h / 2;

            // Clamp
            if (newLeft < 0) newLeft = 0;
            if (newLeft > windowWidth - w) newLeft = windowWidth - w;
            if (newTop < 0) newTop = 0;
            if (newTop > windowHeight - h) newTop = windowHeight - h;

            this.setData({
                stylePos: `left: ${newLeft}px; top: ${newTop}px; right: auto; bottom: auto;`
            });
        },

        onTouchEnd() {
            (this as any)._canDrag = false;
            // Optionally save position to storage
        },

        selectPlayer(e: WechatMiniprogram.TouchEvent) {
            const id = e.currentTarget.dataset.id;
            const name = e.currentTarget.dataset.name;
            this.setData({
                selectedPlayerId: id,
                selectedPlayerName: name,
                viewAllMode: false
            });
        },

        toggleViewAll() {
            this.setData({
                viewAllMode: !this.data.viewAllMode,
                selectedPlayerId: ''
            });
        },

        onInputNote(e: WechatMiniprogram.Input) {
            const id = this.data.selectedPlayerId;
            if (!id) return;

            const value = e.detail.value;
            const notes = { ...this.data.notes, [id]: value };

            this.setData({ notes });
            wx.setStorageSync('game_notes', notes);
        },

        close() {
            this.setData({ isOpen: false });
        }
    }
});
