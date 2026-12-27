# AGENTS.md

このファイルは実装時の短いルールです。詳細の正本はローカルの `memo` です。

## 実装前に読むもの

- 何を作るか: `memo/要件定義書.md`
- どう作るか: `memo/技術仕様書.md`
- 起動手順: ルートの `README.md`
- 触る機能に関係する章だけ読む
- `memo` は仕様の正本です。実装作業で書き換えない

## 守ること

- 対象は合同会社専用
- 計算はアルゴリズムのみ。LLM は使わない
- 申告書は作らない
- 金額は円単位の整数
- 貸借不一致は確定不可
- 権限、月次締め、操作履歴を崩さない
- 2割特例、個人事業主向け機能、対象外機能は作らない
- 開発は Docker でローカル完結する。開発に Neon は使わない
- コメントは日本語
- スタイルは Tailwind CSS を基本にする

## 技術スタック

Next.js / TypeScript / React / Tailwind CSS / Zod / PostgreSQL / Drizzle / Better Auth / Vitest / pnpm / Docker

本番は Fly.io と Neon。バックアップは R2。本番メールは Resend。開発中メールは Mailpit。

## 変更の扱い

- 仕様変更は要件定義書と技術仕様書を直す
- このファイルは、ルールや参照先が変わったときだけ直す

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
