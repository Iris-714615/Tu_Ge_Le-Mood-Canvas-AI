import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import css from "../paper.css?url";
import { siteSeo } from "../studio/site";
export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width,initial-scale=1" },
      { title: siteSeo.title },
      { name: "description", content: siteSeo.description },
      { name: "theme-color", content: "#1c3931" },
    ],
    links: [
      ...(matches.some(match => match.routeId.startsWith("/admin")) ? [] : [{ rel: "stylesheet", href: css }]),
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/icon.svg" },
      { rel: "manifest", href: "/site.webmanifest" },
    ],
  }),
  shellComponent: Page,
  notFoundComponent: () => <a href="/">回到涂个乐</a>,
});
function Page({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" data-product-locale="zh">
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
