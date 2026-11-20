/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { ComponentType } from "react";

export type ToastVariant = "default" | "success" | "critical";

export interface ToastData {
    text: string;
    variant?: ToastVariant;
    position?: "top" | "bottom";
    duration?: number;
    icon?: ComponentType;
    iconColor?: string;
}
