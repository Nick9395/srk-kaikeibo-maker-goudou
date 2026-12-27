import nodemailer from "nodemailer";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} が設定されていません`);
  }
  return value;
}

export async function sendMail(to: string, subject: string, text: string) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("本番メールは未接続です");
  }

  const transporter = nodemailer.createTransport({
    host: requireEnv("SMTP_HOST"),
    port: Number(requireEnv("SMTP_PORT")),
    secure: false,
  });

  await transporter.sendMail({
    from: requireEnv("EMAIL_FROM"),
    to,
    subject,
    text,
  });
}
