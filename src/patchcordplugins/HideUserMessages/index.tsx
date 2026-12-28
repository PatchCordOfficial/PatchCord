/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { EquicordDevs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { ChannelStore, FluxDispatcher } from "@webpack/common";

interface MessageLike {
    author?: { id?: string; };
}

interface FluxEvent {
    type?: string;
    message?: MessageLike;
    notification?: { message?: MessageLike; };
}

interface ChannelStreamItem {
    type: string;
    content?: unknown;
}

const settings = definePluginSettings({
    hiddenUserIds: {
        type: OptionType.STRING,
        description: "User IDs to hide, separated by commas or new lines.",
        default: "",
        multiline: true,
        restartNeeded: true
    }
});

let hiddenUserIds = new Set<string>();

function parseUserIds(value: string) {
    return new Set(value.split(/[\s,]+/).filter(Boolean));
}

function isHiddenMessage(message: unknown) {
    if (!message || typeof message !== "object" || !("author" in message)) return false;
    const { author } = message as MessageLike;
    return typeof author?.id === "string" && hiddenUserIds.has(author.id);
}

function interceptor(event: FluxEvent) {
    if (event.type !== "NOTIFICATION_CREATE") return;

    const { message, notification } = event;
    if (isHiddenMessage(message ?? notification?.message)) return false;
}

export default definePlugin({
    name: "HideUserMessages",
    description: "Hide messages, pings, and DMs from specific users without blocking them.",
    tags: ["Chat", "Privacy", "Utility"],
    authors: [EquicordDevs.Solar],
    settings,
    patches: [
        {
            find: '"dm-quick-launcher"===',
            replacement: [
                {
                    match: /render\(\)\{/,
                    replace: "$&this.props.privateChannelIds=$self.filterPrivateChannelIds(this.props.privateChannelIds);"
                },
                {
                    match: /renderRow=\i=>\{/,
                    replace: "$&this.props.privateChannelIds=$self.filterPrivateChannelIds(this.props.privateChannelIds);"
                },
                {
                    match: /renderDM=\(\i,\i\)=>\{/,
                    replace: "$&this.props.privateChannelIds=$self.filterPrivateChannelIds(this.props.privateChannelIds);"
                }
            ]
        },
        {
            find: "`forum-post-action-bar-",
            replacement: {
                match: /(?<=\);)(let \i=null,\i=\[\],\i=(\i))/,
                replace: "$2=$self.filterStream($2);$1"
            }
        },
        {
            find: ".NITRO_NOTIFICATION,[",
            replacement: {
                match: /\i\(\)\(\i\.type.{0,40}Message must not be a thread starter message/,
                replace: "if($self.shouldHideMessage(arguments[0].message))return null;$&"
            }
        },
        {
            find: ".GUILD_APPLICATION_PREMIUM_SUBSCRIPTION||",
            replacement: {
                match: /(?=let \i,\{repliedAuthor:)/,
                replace: "if($self.shouldHideMessage(arguments[0]?.referencedMessage?.message))return null;"
            }
        },
        {
            find: '"ReadStateStore"',
            replacement: {
                match: /(?<=MESSAGE_CREATE:function\((\i)\){)/,
                replace: (_, props) => `if($self.shouldHideMessage(${props}.message))return;`
            }
        }
    ],
    start() {
        hiddenUserIds = parseUserIds(settings.store.hiddenUserIds);
        FluxDispatcher.addInterceptor(interceptor);
    },
    stop() {
        hiddenUserIds = new Set();
        const index = FluxDispatcher._interceptors.indexOf(interceptor);
        if (index > -1) FluxDispatcher._interceptors.splice(index, 1);
    },
    shouldHideMessage(message: unknown) {
        return isHiddenMessage(message);
    },
    filterStream(channelStream: ChannelStreamItem[]) {
        const filtered: ChannelStreamItem[] = [];

        for (const item of channelStream) {
            const isMessage = item.type === "MESSAGE" || item.type === "THREAD_STARTER_MESSAGE";
            if (isMessage && isHiddenMessage(item.content)) continue;

            if (!Array.isArray(item.content)) {
                filtered.push(item);
                continue;
            }

            const content = item.content.filter(subItem => {
                if (!subItem || typeof subItem !== "object") return true;
                const sub = subItem as ChannelStreamItem;
                const subIsMessage = sub.type === "MESSAGE" || sub.type === "THREAD_STARTER_MESSAGE";
                return !(subIsMessage && isHiddenMessage(sub.content));
            });

            if (content.length) filtered.push({ ...item, content });
        }

        while (filtered.length && filtered[filtered.length - 1].type === "DIVIDER") filtered.pop();

        return filtered;
    },
    filterPrivateChannelIds(privateChannelIds: string[]) {
        return privateChannelIds.filter(id => {
            const channel = ChannelStore.getChannel(id);
            if (!channel?.isDM()) return true;
            return !channel.recipients.some(recipientId => hiddenUserIds.has(recipientId));
        });
    }
});
