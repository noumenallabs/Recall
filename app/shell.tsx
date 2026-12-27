import type { ReactNode } from "react";

export function AccessShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="accessmain">
      <article>
        <p className="eyebrow">RECALL</p>
        <h1>{title}</h1>
        {children}
      </article>
    </main>
  );
}
