/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { settings as PluginSettings } from "@equicordplugins/toastNotifications/index";
import { Channel, Message } from "@vencord/discord-types";
import { createRoot } from "@webpack/common";
import type { JSX } from "react";
import type { Root } from "react-dom/client";

import NotificationComponent from "./NotificationComponent";

interface NotificationGroup {
    queue: Array<{ id: string; element: JSX.Element; resolve(): void; }>;
    nextId: number;
    root: Root;
    container: HTMLDivElement;
}

export interface NotificationOptions {
    group?: string;
    position?: string;
    timeout?: number;
    opacity?: number;
    maxNotifications?: number;
}

const groups = new Map<string, NotificationGroup>();

function getNotificationGroup(groupId: string, position: string) {
    let group = groups.get(groupId);
    if (!group) {
        const container = document.createElement("div");
        container.id = groupId === "default" ? "vc-toast-notifications-container" : `vc-toast-notifications-container-${groupId}`;
        document.body.append(container);
        group = { queue: [], nextId: 0, root: createRoot(container), container };
        groups.set(groupId, group);
    }

    group.container.className = `vc-toast-notifications-container vc-toast-notifications-position-${position}`;
    return group;
}

export function setContainerPosition(position: string, groupId = "default") {
    const group = groups.get(groupId);
    if (group) group.container.className = `vc-toast-notifications-container vc-toast-notifications-position-${position}`;
}

interface BaseNotification {
    permanent?: boolean;
    dismissOnClick?: boolean;
    onClick?(): void;
    onClose?(): void;
}

export interface MessageNotification extends BaseNotification {
    message: Message;
    mockedMessage: Message;
    channel: Channel;
}

export interface SystemNotification extends BaseNotification {
    title: string;
    body: string;
    icon?: string;
}

export type NotificationData = MessageNotification | SystemNotification;

export async function showNotification(notification: NotificationData, options: NotificationOptions = {}) {
    const group = getNotificationGroup(options.group ?? "default", options.position ?? PluginSettings.store.position ?? "bottom-left");
    const thisNotificationID = (group.nextId++).toString();

    return new Promise<void>(resolve => {
        const ToastNotification = (
            <NotificationComponent
                key={thisNotificationID}
                {...notification}
                timeout={options.timeout}
                opacity={options.opacity}
                onClose={() => {
                    group.queue = group.queue.filter(n => n.id !== thisNotificationID);
                    notification.onClose?.();
                    group.root.render(<>{group.queue.map(n => n.element)}</>);
                    resolve();
                }}
            />
        );

        group.queue.push({ id: thisNotificationID, element: ToastNotification, resolve });

        if (group.queue.length > (options.maxNotifications ?? PluginSettings.store.maxNotifications)) group.queue.shift()?.resolve();

        group.root.render(<>{group.queue.map(n => n.element)}</>);
    });
}

/**
 * Tears down the notification root and removes the container from the DOM.
 * Called when the plugin is disabled.
 */
export function teardownNotifications(groupId = "default") {
    const group = groups.get(groupId);
    if (!group) return;
    for (const notification of group.queue) notification.resolve();
    group.root.unmount();
    group.container.remove();
    groups.delete(groupId);
}
