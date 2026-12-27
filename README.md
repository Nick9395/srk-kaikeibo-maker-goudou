# srk-kaikeibo-maker

合同会社向けの会計帳簿アプリです。開発は Docker だけで行い、手元の環境で完結します。

## 必要なソフト

- Docker Desktop。割り当てメモリは 4GB 以上
- Git
- Cursor の Dev Container
- 本番準備のときに `flyctl`

毎日の開発のために、Mac へ Node.js や PostgreSQL を直接入れません。

## 起動

1. `.env.example` を `.env.local` にコピーする
2. `.env.local` に、下の開発用の値を入れる
3. Cursor で Dev Container として開くか、`docker compose up` で起動する
4. ブラウザで [http://localhost:3000](http://localhost:3000) を開く
5. 開発中のメールは [http://localhost:8025](http://localhost:8025) で確認する

起動時に、ローカル DB へ認証用の表を作ります。

開発用 DB の接続値:

| 項目 | 値 |
| --- | --- |
| ホスト | `db` |
| ポート | `5432` |
| データベース名 | `kaikeibo` |
| ユーザー | `kaikeibo` |
| パスワード | `kaikeibo` |

アプリからの接続文字列:

```text
postgresql://kaikeibo:kaikeibo@db:5432/kaikeibo
```

手元から確認するとき:

```text
postgresql://kaikeibo:kaikeibo@localhost:5432/kaikeibo
```

`.env.local` の開発値:

```text
DATABASE_URL=postgresql://kaikeibo:kaikeibo@db:5432/kaikeibo
BETTER_AUTH_URL=http://localhost:3000
SMTP_HOST=mailpit
SMTP_PORT=1025
EMAIL_FROM=noreply@localhost
OPERATOR_EMAIL=operator@localhost
UPLOAD_DIR=/data/uploads
```

`BETTER_AUTH_SECRET` には、手元で作った長いランダム値を入れる。

## 開発で使わないもの

開発中は Neon、Resend、R2 に接続しない。データベースは Compose の PostgreSQL、メールは Mailpit、証憑は Docker volume に置く。

## 本番

本番用の `Dockerfile` はある。デプロイは後で行う。本番のアプリは Fly.io、データベースは Neon、メールは Resend、証憑とバックアップは Cloudflare R2 を使う。
