Component({
    properties: {
        show: {
            type: Boolean,
            value: false
        },
        actionData: {
            type: Object,
            value: {}
        },
        players: {
            type: Array,
            value: []
        },
        isEvil: {
            type: Boolean,
            value: false
        }
    },

    data: {
        selectedTargets: [] as string[],
        timeLeft: 60,
        timer: null as number | null,
        maxTargets: 1
    },

    observers: {
        'show': function (show) {
            if (show) {
                const max = this.properties.actionData.maxTargets || 1;
                this.setData({ timeLeft: 60, selectedTargets: [], maxTargets: max });
                this.startTimer();
            } else {
                this.stopTimer();
            }
        }
    },

    lifetimes: {
        detached() {
            this.stopTimer();
        }
    },

    methods: {
        startTimer() {
            this.stopTimer();
            const timer = setInterval(() => {
                if (this.data.timeLeft <= 0) {
                    this.stopTimer();
                    this.cancelAction();
                    return;
                }
                this.setData({ timeLeft: this.data.timeLeft - 1 });
            }, 1000);
            this.setData({ timer });
        },

        stopTimer() {
            if (this.data.timer) {
                clearInterval(this.data.timer);
                this.setData({ timer: null });
            }
        },

        onSelectTarget(e: WechatMiniprogram.TouchEvent) {
            const id = e.currentTarget.dataset.id;
            // Validate target
            if (this.properties.actionData.validTargets && !this.properties.actionData.validTargets.includes(id)) {
                return;
            }

            const targets = this.data.selectedTargets.slice();
            const idx = targets.indexOf(id);

            if (idx >= 0) {
                // 取消选择
                targets.splice(idx, 1);
            } else {
                if (this.data.maxTargets === 1) {
                    // 单选模式：替换
                    targets.length = 0;
                    targets.push(id);
                } else {
                    // 多选模式：已满则不添加
                    if (targets.length >= this.data.maxTargets) {
                        return;
                    }
                    targets.push(id);
                }
            }

            this.setData({ selectedTargets: targets });
        },

        confirmAction() {
            const targets = this.data.selectedTargets;
            if (targets.length < this.data.maxTargets) return;

            this.triggerEvent('action', {
                skillId: this.properties.actionData.skillId,
                targetPlayerId: targets.length === 1 ? targets[0] : targets.join(','),
                targets: targets
            });
        },

        cancelAction() {
            this.triggerEvent('cancel');
        }
    }
});
