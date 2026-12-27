import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { registeredEmail } from "./access";
import { APP_NAME } from "./app";
import { sessionCookiePolicy } from "./cookie-policy";
import { sendMail } from "./mail";
import { eq } from "drizzle-orm";

const isProduction = process.env.NODE_ENV === "production";
const cookiePolicy = sessionCookiePolicy(isProduction);

export const auth = betterAuth({
  appName: APP_NAME,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 24,
    revokeSessionsOnPasswordReset: true,
  },
  session: {
    expiresIn: 60 * 60 * 12,
    disableSessionRefresh: true,
    additionalFields: {
      lastActiveAt: {
        type: "date",
        required: false,
      },
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", required: true, input: false },
      companyId: { type: "string", required: true, input: false },
      loginId: { type: "string", required: false, input: false },
      contactEmail: { type: "string", required: false, input: false },
      isActive: { type: "boolean", required: true, input: false },
      mustChangePassword: { type: "boolean", required: true, input: false },
      twoFactorMethod: { type: "string", required: false, input: false },
    },
  },
  rateLimit: {
    enabled: false,
  },
  trustedOrigins: process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : [],
  advanced: {
    useSecureCookies: false,
    cookiePrefix: cookiePolicy.prefix,
    defaultCookieAttributes: {
      httpOnly: cookiePolicy.httpOnly,
      sameSite: cookiePolicy.sameSite,
      path: cookiePolicy.path,
      secure: cookiePolicy.secure,
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => ({
          data: {
            ...session,
            lastActiveAt: new Date(),
          },
        }),
      },
    },
  },
  plugins: [
    twoFactor({
      issuer: APP_NAME,
      twoFactorCookieMaxAge: 600,
      accountLockout: {
        enabled: true,
        maxFailedAttempts: 7,
        durationSeconds: 900,
      },
      totpOptions: {
        digits: 6,
        period: 30,
      },
      backupCodeOptions: {
        storeBackupCodes: "encrypted",
      },
      otpOptions: {
        period: 10,
        digits: 6,
        allowedAttempts: 7,
        storeOTP: "hashed",
        sendOTP: async ({ user, otp }) => {
          const [row] = await db
            .select()
            .from(schema.user)
            .where(eq(schema.user.id, user.id))
            .limit(1);
          if (!row) {
            return;
          }
          const to = registeredEmail({
            role: row.role as "contractor" | "tax_accountant" | "staff" | "viewer",
            isActive: row.isActive,
            mustChangePassword: row.mustChangePassword,
            twoFactorEnabled: row.twoFactorEnabled,
            contactEmail: row.contactEmail,
            email: row.email,
          });
          if (!to || to.endsWith("@kaikeibo.invalid")) {
            return;
          }
          await sendMail(
            to,
            "二段階認証コード",
            `認証コードは ${otp} です。有効期限は10分です。`,
          );
        },
      },
    }),
    nextCookies(),
  ],
});
