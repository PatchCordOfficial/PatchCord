/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { EquicordDevs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin from "@utils/types";
import { FluxStore } from "@vencord/discord-types";
import { findByPropsLazy, findStoreLazy } from "@webpack";
import { FluxDispatcher, UserStore } from "@webpack/common";

interface Keybind {
    id: string;
    action: string;
    shortcut: [number, number, number][];
    enabled: boolean;
    managed: boolean;
    params: Record<string, unknown>;
}

const KeybindsStore: FluxStore & { getUserAgnosticState(): Record<string, Keybind>; } = findStoreLazy("KeybindsStore");
const KeybindActions: { addKeybind(keybind: Omit<Keybind, "id">): Promise<void>; } = findByPropsLazy("addKeybind", "setKeybind", "deleteKeybind");
const storageKey = "KeepKeybinds_keybinds";
const logger = new Logger("KeepKeybinds");
let revision = 0;
let restoring = false;

function getCustomKeybinds() {
    return Object.values(KeybindsStore.getUserAgnosticState()).filter(keybind => !keybind.managed);
}

function saveKeybinds() {
    if (restoring) return;
    revision++;
    return DataStore.set(storageKey, getCustomKeybinds());
}

async function restoreKeybinds() {
    if (restoring || !UserStore.getCurrentUser() || getCustomKeybinds().length) return;

    const before = revision;
    const saved = await DataStore.get<Keybind[]>(storageKey);
    if (!saved?.length || revision !== before || getCustomKeybinds().length) return;

    restoring = true;
    try {
        for (const { id, ...keybind } of saved) {
            if (revision !== before) break;
            await KeybindActions.addKeybind(keybind);
        }
    } finally {
        restoring = false;
    }
}

export default definePlugin({
    name: "KeepKeybinds",
    description: "Saves custom Discord keybinds on this device and restores them after logout resets them.",
    authors: [EquicordDevs.Solar],

    start() {
        const before = revision;
        FluxDispatcher.wait(() => {
            if (revision !== before) return;
            const task = getCustomKeybinds().length ? saveKeybinds() : restoreKeybinds();
            void task?.catch(error => logger.error("Could not load or save keybinds.", error));
        });
    },

    stop() {
        revision++;
    },

    flux: {
        KEYBINDS_ADD_KEYBIND: saveKeybinds,
        KEYBINDS_SET_KEYBIND: saveKeybinds,
        KEYBINDS_DELETE_KEYBIND: saveKeybinds,
        LOGOUT() {
            revision++;
        },
        CONNECTION_OPEN: restoreKeybinds
    }
});
