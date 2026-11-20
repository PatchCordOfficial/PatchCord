/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2023 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { definePluginSettings, migratePluginToSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { getCustomColorString } from "@equicordplugins/customUserColors";
import { Devs, EquicordDevs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import { openUserProfile } from "@utils/discord";
import { isNonNullish } from "@utils/guards";
import definePlugin, { OptionType } from "@utils/types";
import { Channel, User } from "@vencord/discord-types";
import { AuthenticationStore, Avatar, GuildMemberStore, React, RelationshipStore, TypingStore, UserStore, useStateFromStores } from "@webpack/common";
import type { PropsWithChildren } from "react";

import managedStyle from "./style.css?managed";

const cl = classNameFactory("vc-typing-tweaks-");
const settings = definePluginSettings({
    showAvatars: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show avatars in the typing indicator"
    },
    showRoleColors: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show role colors in the typing indicator"
    },
    alternativeFormatting: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a more useful message when several users are typing"
    },
    amITyping: {
        type: OptionType.BOOLEAN,
        default: false,
        restartNeeded: true,
        description: "Shows you if other people can see you typing"
    }
});

export const buildSeveralUsers = ErrorBoundary.wrap(function buildSeveralUsers({ users, count, guildId }: { users: User[], count: number; guildId?: string; }) {
    return (
        <>
            {users.slice(0, 2).map(user => (
                <React.Fragment key={user.id}>
                    <TypingUser user={user} guildId={guildId} />
                    {", "}
                </React.Fragment>
            ))}
            and {count} others are typing...
        </>
    );
}, { noop: true });

interface TypingUserProps {
    user: User;
    guildId?: string;
}

const TypingUser = ErrorBoundary.wrap(function TypingUser({ user, guildId }: TypingUserProps) {
    const member = useStateFromStores([GuildMemberStore], () => guildId ? GuildMemberStore.getMember(guildId, user.id) : undefined, [guildId, user.id]);

    return (
        <strong
            className={cl("user")}
            role="button"
            onClick={() => {
                openUserProfile(user.id);
            }}
            style={{
                color: settings.store.showRoleColors ? getCustomColorString(user.id, true) ?? member?.colorString : undefined,
            }}
        >
            {settings.store.showAvatars && (
                <Avatar
                    className={cl("avatar")}
                    size="SIZE_16"
                    src={user.getAvatarURL(guildId, 128)} />
            )}
            {member?.nick
                || (!guildId && RelationshipStore.getNickname(user.id))
                || user.globalName
                || user.username
            }
        </strong>
    );
}, { noop: true });

migratePluginToSettings(true, "TypingTweaks", "AmITyping", "amITyping");
export default definePlugin({
    name: "TypingTweaks",
    description: "Show avatars and role colours in the typing indicator",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.zt, Devs.sadan, EquicordDevs.MrDiamond],
    settings,
    isModified: true,

    managedStyle,

    patches: [
        {
            find: "#{intl::SEVERAL_USERS_TYPING_STRONG}",
            group: true,
            replacement: [
                {
                    // Style the indicator and add function call to modify the children before rendering
                    match: /(?=(\i))(?<=\1=.{0,100}?#{intl::MULTIPLE_USERS_TYPING_STRONG}.{0,500}?"aria-hidden":!0,children:)\i/,
                    replace: "$self.renderTypingUsers({ users: arguments[0].typingUserObjects, guildId: arguments[0].channel?.guild_id, children: $1 })"
                },
                {
                    match: /(?<=function \i\(\i\)\{)(?=[^}]{0,150}?\{channel:\i,isThreadCreation:\i=!1,\.\.\.\i\})/,
                    replace: "const typingUserObjects=$self.useTypingUsers(arguments[0].channel);"
                },
                {
                    // Get the typing users as user objects instead of names
                    match: /typingUsers:(\i)\?\[\]:\i,/,
                    replace: "$&typingUserObjects:$1?[]:typingUserObjects,"
                }
            ]
        },
        {
            find: "this.handleDismissInviteEducation",
            predicate: () => settings.store.amITyping,
            replacement: {
                match: /\i\.default\.getCurrentUser\(\)/,
                replace: "\"\""
            }
        }
    ],

    useTypingUsers(channel: Channel | undefined): User[] {
        const typingUsers = useStateFromStores([TypingStore], () => channel ? TypingStore.getTypingUsers(channel.id) : undefined, [channel?.id]);
        const myId = useStateFromStores([AuthenticationStore], () => AuthenticationStore.getId());
        return Object.keys(typingUsers ?? {})
            .filter(id => (id !== myId || settings.store.amITyping) && !RelationshipStore.isBlockedOrIgnored(id))
            .map(id => UserStore.getUser(id))
            .filter(isNonNullish);
    },

    buildSeveralUsers,

    renderTypingUsers: ErrorBoundary.wrap(({ guildId, users, children }: PropsWithChildren<{ guildId?: string; users?: User[]; }>) => {
        if (!users?.length) return children;
        if (users.length > 3 && settings.store.alternativeFormatting) {
            return buildSeveralUsers({ users, guildId, count: users.length - 2 });
        }
        if (!Array.isArray(children)) return children;

        let element = 0;
        return children.map(child => {
            if (typeof child !== "object" || child === null || ("type" in child && child.type !== "strong")) return child;
            const user = users[element++];
            return user ? <TypingUser key={user.id} guildId={guildId} user={user} /> : child;
        });
    }, { noop: true })
});
