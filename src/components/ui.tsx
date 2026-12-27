import Link from "next/link";
import type { ReactNode } from "react";

export function PageShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-6 sm:gap-6 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold text-zinc-950 sm:text-2xl">{title}</h1>
        {subtitle ? <p className="text-base text-zinc-700 sm:text-lg">{subtitle}</p> : null}
      </div>
      {children}
    </main>
  );
}

export function Field({
  label,
  name,
  type = "text",
  autoComplete,
  required = true,
  defaultValue,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  defaultValue?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-zinc-800">
      {label}
      <input
        className="min-h-11 rounded border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-950"
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        defaultValue={defaultValue}
      />
    </label>
  );
}

export function SubmitButton({ children }: { children: ReactNode }) {
  return (
    <button
      className="min-h-11 w-full rounded bg-zinc-900 px-4 py-3 text-base font-medium text-white sm:w-auto"
      type="submit"
    >
      {children}
    </button>
  );
}

export function ErrorText({ message }: { message?: string }) {
  if (!message) {
    return null;
  }
  return <p className="text-sm text-red-700">{message}</p>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="text-sm text-zinc-700">{children}</p>;
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="inline-flex min-h-11 items-center text-base text-zinc-800 underline" href={href}>
      {children}
    </Link>
  );
}

export function EntryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      className="inline-flex min-h-11 w-full items-center justify-center rounded border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-950"
      href={href}
    >
      {children}
    </Link>
  );
}

export function BackLink() {
  return <TextLink href="/">もどる</TextLink>;
}

export function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
