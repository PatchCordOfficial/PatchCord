/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// @description Checks that PatchCord plugins load in Sunbird.
// @version 1.0.0
// @author Solar
// @platform windows

(() => {
    const settings = phoenix.settings.define({
        greeting: {
            type: "text",
            title: "Greeting",
            description: "The message shown when the test command runs.",
            default: "PatchCord is alive!"
        },
        showToast: {
            type: "switch",
            title: "Show toast",
            description: "Also show a toast notification when the command runs.",
            default: true
        }
    });

    phoenix.onUnload(phoenix.commands.register({
        name: "patchtest",
        description: "Runs a quick PatchCord test.",
        execute(_args, ctx) {
            const { greeting, showToast } = settings;
            ctx.reply(greeting);
            if (showToast) phoenix.ui.toast(greeting);
        }
    }));
})();
