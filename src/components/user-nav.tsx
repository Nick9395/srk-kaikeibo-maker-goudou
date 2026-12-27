"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { logoutAction } from "@/server/actions";

type MenuName = "user" | "settings" | null;

function PersonIcon() {
  return (
    <svg className="user-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="3.25" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M5.5 19.25c.7-3.2 3.2-5 6.5-5s5.8 1.8 6.5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg className="user-icon" viewBox="0 0 24 24" aria-hidden="true">
      {/* 中心穴と8歯の外形を (12, 12) 基準の上下左右対称にする */}
      <circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M10.34 5.35 L10.73 2.94 L13.27 2.94 L13.66 5.35 L15.53 6.13 L17.51 4.69 L19.31 6.49 L17.87 8.47 L18.65 10.34 L21.06 10.73 L21.06 13.27 L18.65 13.66 L17.87 15.53 L19.31 17.51 L17.51 19.31 L15.53 17.87 L13.66 18.65 L13.27 21.06 L10.73 21.06 L10.34 18.65 L8.47 17.87 L6.49 19.31 L4.69 17.51 L6.13 15.53 L5.35 13.66 L2.94 13.27 L2.94 10.73 L5.35 10.34 L6.13 8.47 L4.69 6.49 L6.49 4.69 L8.47 6.13 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function UserMenu({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="user-popup" role="menu">
      <Link className="user-popup-item" href="/" role="menuitem" onClick={onNavigate}>
        ホーム
      </Link>
      <form action={logoutAction}>
        <button className="user-popup-item" type="submit" role="menuitem">
          ログアウト
        </button>
      </form>
    </div>
  );
}

function SettingsMenu({
  canManageUsers,
  onNavigate,
}: {
  canManageUsers: boolean;
  onNavigate: () => void;
}) {
  return (
    <div className="user-popup" role="menu">
      <Link className="user-popup-item" href="/account" role="menuitem" onClick={onNavigate}>
        アカウント設定
      </Link>
      {canManageUsers ? (
        <Link className="user-popup-item" href="/members" role="menuitem" onClick={onNavigate}>
          ユーザー管理
        </Link>
      ) : null}
    </div>
  );
}

export function UserNav({
  title,
  canManageUsers,
}: {
  title: string;
  canManageUsers: boolean;
}) {
  const [open, setOpen] = useState<MenuName>(null);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!(target instanceof Element) || !target.closest(".user-nav-slot")) {
        setOpen(null);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  function toggle(menu: MenuName) {
    setOpen((current) => (current === menu ? null : menu));
  }

  return (
    <>
      <aside className="user-sidebar">
        <div className="user-nav-slot">
          <button
            className="user-nav-button"
            type="button"
            aria-expanded={open === "user"}
            aria-label="ユーザーメニュー"
            onClick={() => toggle("user")}
          >
            <PersonIcon />
          </button>
          {open === "user" ? <UserMenu onNavigate={() => setOpen(null)} /> : null}
        </div>
        <div className="user-nav-slot">
          <button
            className="user-nav-button"
            type="button"
            aria-expanded={open === "settings"}
            onClick={() => toggle("settings")}
          >
            <GearIcon />
            <span>設定</span>
          </button>
          {open === "settings" ? (
            <SettingsMenu canManageUsers={canManageUsers} onNavigate={() => setOpen(null)} />
          ) : null}
        </div>
      </aside>

      <header className="user-header">
        <div className="user-nav-slot">
          <button
            className="user-nav-button"
            type="button"
            aria-expanded={open === "user"}
            aria-label="ユーザーメニュー"
            onClick={() => toggle("user")}
          >
            <PersonIcon />
          </button>
          {open === "user" ? <UserMenu onNavigate={() => setOpen(null)} /> : null}
        </div>
        <p className="user-header-title">{title}</p>
      </header>

      <nav className="user-footer">
        <div className="user-nav-slot">
          <button
            className="user-nav-button"
            type="button"
            aria-expanded={open === "settings"}
            onClick={() => toggle("settings")}
          >
            <GearIcon />
            <span>設定</span>
          </button>
          {open === "settings" ? (
            <SettingsMenu canManageUsers={canManageUsers} onNavigate={() => setOpen(null)} />
          ) : null}
        </div>
      </nav>
    </>
  );
}
