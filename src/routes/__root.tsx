import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import css from "../paper.css?url";
import { siteSeo } from "../studio/site";
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width,initial-scale=1" },
      { title: siteSeo.title },
      { name: "description", content: siteSeo.description },
    ],
    links: [{ rel: "stylesheet", href: css }],
  }),
  shellComponent: Page,
  notFoundComponent: () => <a href="/">回到涂个乐</a>,
});
function Page({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
