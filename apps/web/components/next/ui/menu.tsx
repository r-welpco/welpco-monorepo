"use client";

import type { ReactElement, ReactNode } from "react";
import * as RadixMenu from "@radix-ui/react-dropdown-menu";

import { getPortalRoot } from "@/components/next/lib/portal-root";

import "./menu.css";

/**
 * The v2 menu: a short list of actions that opens from a button. Keyboard
 * (arrows, type-ahead, Escape) and focus return are handled by Radix.
 */
export function Menu({
  trigger,
  children,
  align = "start",
  minWidth = 220,
  onCloseAutoFocus,
}: {
  /** The button that opens the menu (one element). */
  trigger: ReactElement;
  children: ReactNode;
  align?: "start" | "end";
  minWidth?: number;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <RadixMenu.Root>
      <RadixMenu.Trigger asChild>{trigger}</RadixMenu.Trigger>
      <RadixMenu.Portal container={getPortalRoot()}>
        <RadixMenu.Content
          className="nx-menu"
          align={align}
          sideOffset={8}
          collisionPadding={12}
          style={{ minWidth }}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {children}
        </RadixMenu.Content>
      </RadixMenu.Portal>
    </RadixMenu.Root>
  );
}

export function MenuItem({
  children,
  icon,
  onSelect,
  tone,
  disabled,
}: {
  children: ReactNode;
  icon?: ReactNode;
  onSelect?: () => void;
  tone?: "danger";
  disabled?: boolean;
}) {
  return (
    <RadixMenu.Item className="nx-menu-item" data-tone={tone} disabled={disabled} onSelect={onSelect}>
      {icon ? (
        <span className="nx-menu-item-icon" aria-hidden>
          {icon}
        </span>
      ) : null}
      <span className="nx-menu-item-text">{children}</span>
    </RadixMenu.Item>
  );
}

/** Who or what the menu is about; not an action. */
export function MenuHeader({ title, detail }: { title: ReactNode; detail?: ReactNode }) {
  return (
    <RadixMenu.Label className="nx-menu-head">
      <span className="nx-menu-head-title">{title}</span>
      {detail ? <span className="nx-menu-head-detail">{detail}</span> : null}
    </RadixMenu.Label>
  );
}

export function MenuSeparator() {
  return <RadixMenu.Separator className="nx-menu-sep" />;
}
