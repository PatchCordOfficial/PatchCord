/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { setContainerPosition, showNotification, SystemNotification, teardownNotifications } from "@equicordplugins/toastNotifications/components/Notifications";
import { EquicordDevs } from "@utils/constants";
import { openUserProfile } from "@utils/discord";
import definePlugin, { makeRange, OptionType } from "@utils/types";
import { ChannelStore, GuildMemberStore, GuildStore, IconUtils, PresenceStore, RelationshipStore, SelectedChannelStore, StreamerModeStore, UserStore } from "@webpack/common";

interface VoiceState {
    userId: string;
    channelId?: string | null;
    oldChannelId?: string | null;
}

const settings = definePluginSettings({
    position: {
        type: OptionType.SELECT,
        description: "The position of voice activity toasts.",
        options: [
            { label: "Bottom Left", value: "bottom-left", default: true },
            { label: "Top Left", value: "top-left" },
            { label: "Top Right", value: "top-right" },
            { label: "Bottom Right", value: "bottom-right" }
        ],
        onChange: value => setContainerPosition(value, "voice-activity")
    },
    timeout: {
        type: OptionType.SLIDER,
        description: "Time in seconds voice activity toasts stay visible.",
        default: 5,
        markers: makeRange(1, 15, 1)
    },
    opacity: {
        type: OptionType.SLIDER,
        description: "The opacity of voice activity toasts.",
        default: 100,
        markers: makeRange(10, 100, 10)
    },
    maxNotifications: {
        type: OptionType.SLIDER,
        description: "Maximum number of voice activity toasts shown at once.",
        default: 3,
        markers: makeRange(1, 5, 1)
    },
    scope: {
        type: OptionType.SELECT,
        description: "Choose which voice channels can trigger a toast.",
        options: [
            { label: "My voice channel", value: "current", default: true },
            { label: "All voice channels", value: "all" }
        ]
    },
    showJoins: {
        type: OptionType.BOOLEAN,
        description: "Show when someone joins a voice channel.",
        default: true
    },
    showLeaves: {
        type: OptionType.BOOLEAN,
        description: "Show when someone leaves a voice channel.",
        default: true
    },
    showMoves: {
        type: OptionType.BOOLEAN,
        description: "Show when someone moves between voice channels.",
        default: true
    },
    showSelf: {
        type: OptionType.BOOLEAN,
        description: "Show toasts for your own voice activity.",
        default: false
    },
    onlyWhileConnected: {
        type: OptionType.BOOLEAN,
        description: "Show voice activity toasts only while you are connected to a voice channel.",
        default: false
    },
    ignoreBots: {
        type: OptionType.BOOLEAN,
        description: "Hide toasts for bots.",
        default: true
    },
    ignoreBlockedUsers: {
        type: OptionType.BOOLEAN,
        description: "Hide toasts for blocked users.",
        default: true
    },
    disableInStreamerMode: {
        type: OptionType.BOOLEAN,
        description: "Hide toasts while streamer mode is enabled.",
        default: true
    },
    respectDoNotDisturb: {
        type: OptionType.BOOLEAN,
        description: "Hide toasts while your status is Do Not Disturb.",
        default: false
    },
    exampleButton: {
        type: OptionType.COMPONENT,
        description: "Preview a voice activity toast.",
        component: () => <Button onClick={showExample}>Show Example Toast</Button>
    }
});

let quietUntil = 0;

function showVoiceToast(notification: SystemNotification) {
    void showNotification(notification, {
        group: "voice-activity",
        position: settings.store.position,
        timeout: settings.store.timeout,
        opacity: settings.store.opacity,
        maxNotifications: settings.store.maxNotifications
    });
}

function showExample() {
    const user = UserStore.getCurrentUser();
    showVoiceToast({
        title: `${user.globalName || user.username} joined voice`,
        body: "#General · Example server",
        icon: IconUtils.getUserAvatarURL(user, false, 64)
    });
}

function notifyVoiceTransition(userId: string, oldChannelId?: string | null, channelId?: string | null) {
    if (oldChannelId === channelId) return;
    if (settings.store.onlyWhileConnected && !SelectedChannelStore.getVoiceChannelId() && userId !== UserStore.getCurrentUser().id) return;
    if (settings.store.disableInStreamerMode && StreamerModeStore.enabled) return;
    const ownId = UserStore.getCurrentUser().id;
    if (settings.store.respectDoNotDisturb && PresenceStore.getStatus(ownId) === "dnd") return;
    if (userId !== ownId) {
        if (Date.now() < quietUntil) return;
        if (settings.store.ignoreBlockedUsers && RelationshipStore.isBlocked(userId)) return;
    }

    const user = UserStore.getUser(userId);
    if (!user || settings.store.ignoreBots && user.bot) return;

    const currentChannelId = SelectedChannelStore.getVoiceChannelId();
    const inCurrentChannel = settings.store.scope === "all" || oldChannelId === currentChannelId || channelId === currentChannelId;
    if (!inCurrentChannel && userId !== ownId) return;

    const moved = !!oldChannelId && !!channelId;
    if (moved && !settings.store.showMoves) return;
    if (!oldChannelId && !settings.store.showJoins) return;
    if (!channelId && !settings.store.showLeaves) return;

    const channel = ChannelStore.getChannel(channelId ?? oldChannelId ?? "");
    if (!channel) return;
    const oldChannel = oldChannelId ? ChannelStore.getChannel(oldChannelId) : null;
    const name = channel.guild_id ? GuildMemberStore.getMember(channel.guild_id, userId)?.nick || user.globalName || user.username : user.globalName || user.username;
    const guildName = channel.guild_id ? GuildStore.getGuild(channel.guild_id)?.name : undefined;
    const label = channel.isDM() ? "Direct call" : channel.isGroupDM() ? "Group call" : `#${channel.name}`;
    const oldLabel = oldChannel?.isDM() ? "Direct call" : oldChannel?.isGroupDM() ? "Group call" : `#${oldChannel?.name}`;
    const body = moved && oldChannel
        ? `${oldLabel} → ${label}${guildName ? ` · ${guildName}` : ""}`
        : `${label}${guildName ? ` · ${guildName}` : ""}`;

    showVoiceToast({
        title: `${name} ${moved ? "moved voice channels" : channelId ? "joined voice" : "left voice"}`,
        body,
        icon: IconUtils.getUserAvatarURL(user, false, 64),
        onClick: () => openUserProfile(userId)
    });
}

export default definePlugin({
    name: "VoiceActivityToasts",
    description: "Show customizable toasts when people join, leave, or move between voice channels.",
    tags: ["Voice", "Notifications"],
    authors: [EquicordDevs.Solar],
    settings,
    flux: {
        VOICE_CHANNEL_SELECT({ channelId, currentVoiceChannelId }: { channelId: string | null; currentVoiceChannelId: string | null; }) {
            if (channelId) quietUntil = Date.now() + 5000;
            if (settings.store.onlyWhileConnected && !channelId) return;
            if (settings.store.showSelf) notifyVoiceTransition(UserStore.getCurrentUser().id, currentVoiceChannelId, channelId);
        },
        VOICE_STATE_UPDATES({ voiceStates }: { voiceStates: VoiceState[]; }) {
            const ownId = UserStore.getCurrentUser().id;
            for (const { userId, oldChannelId, channelId } of voiceStates) {
                if (userId !== ownId) notifyVoiceTransition(userId, oldChannelId, channelId);
            }
        }
    },
    start() {
        quietUntil = Date.now() + 5000;
    },
    stop() {
        quietUntil = 0;
        teardownNotifications("voice-activity");
    }
});
