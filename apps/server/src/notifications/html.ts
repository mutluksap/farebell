// Mail programs ignore stylesheets, so every style is inline. Colours: apps/web/src/styles/_variables.scss.
export const styles = {
  button:
    "display:inline-block;padding:12px 22px;border:0;border-radius:99px;background:#ffd02e;color:#0c1a3a;font:700 16px/1.5 system-ui,sans-serif;text-decoration:none;cursor:pointer",
  link: "color:#1d5cff",
  muted: "font-size:14px;color:#5a6785",
};

export const escapeHtml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** `body` is HTML, the caller escapes what it puts in. */
export const htmlPage = (title: string, body: string): string => `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:24px;background:#ffffff;color:#0c1a3a;font:16px/1.5 system-ui,sans-serif">
    <div style="max-width:480px;margin:0 auto">
${body}
    </div>
  </body>
</html>`;
