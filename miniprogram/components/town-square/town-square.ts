Component({
    properties: {
        players: {
            type: Array,
            value: []
        },
        phase: {
            type: String,
            value: 'DAY'
        },
        myId: {
            type: Number,
            value: 0
        }
    },

    data: {
        // Calculated positions for circular layout
        layoutPlayers: [] as any[],
        denseMode: false,
        focusedPlayerName: ''
    },

    observers: {
        'players': function (players) {
            if (!players || players.length === 0) return;
            this.calculateLayout(players);
        }
    },

    methods: {
        calculateLayout(players: any[]) {
            const count = players.length;
            const radius = 280; // rpx
            const centerX = 350; // rpx
            const centerY = 350; // rpx

            // If > 8 players, we use Dense Mode: Hide names on seats, show on tap in center.
            const denseMode = count > 8;

            const layoutPlayers = players.map((p, index) => {
                const angle = (2 * Math.PI * index) / count - Math.PI / 2;
                const x = centerX + radius * Math.cos(angle) - 50; // Offset for avatar size (100/2)
                const y = centerY + radius * Math.sin(angle) - 50;

                // Vector from seat center (50,50) towards board center is angle + Math.PI
                // Avatar radius is 45. Seat num radius is 20.
                // To clear avatar, we need distance > 45 + 10 = 55.
                // Set to 62 to be clearly separated.
                const rSeat = 62;
                const seatNumX = 50 + rSeat * Math.cos(angle + Math.PI) - 20; // -20 to center 40px element
                const seatNumY = 50 + rSeat * Math.sin(angle + Math.PI) - 20;
                const seatNumStyle = `left: ${seatNumX}rpx; top: ${seatNumY}rpx;`;

                // Vote Count: Outer circle side
                // Vector from seat center away from board center is angle
                const rVote = 45; // slightly closer
                const voteX = 50 + rVote * Math.cos(angle) - 20; // -20 to center 40px element
                const voteY = 50 + rVote * Math.sin(angle) - 20;
                const voteCountStyle = `left: ${voteX}rpx; top: ${voteY}rpx;`;

                return {
                    ...p,
                    x,
                    y,
                    seatNumStyle,
                    voteCountStyle
                };
            });

            this.setData({ layoutPlayers, denseMode });
        },

        onTapPlayer(e: WechatMiniprogram.TouchEvent) {
            const index = e.currentTarget.dataset.index;
            const player = this.data.players[index];

            // Update focused player name for center display in dense mode
            this.setData({ focusedPlayerName: player.nickname });

            this.triggerEvent('playertap', { player, index });
        },

        onConsumeVote(e: WechatMiniprogram.TouchEvent) {
            const index = e.currentTarget.dataset.index;
            this.triggerEvent('consumeVote', { index });
        }
    }
});
