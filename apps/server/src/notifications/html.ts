// Mail programs know little more than tables and inline styles. Colours: apps/web/src/styles/_variables.scss.
const font = "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const table = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

export const styles = {
  title: "margin:0;font-size:26px;line-height:1.25;font-weight:800;letter-spacing:-0.02em",
  button: `display:block;box-sizing:border-box;width:100%;margin:0;padding:14px 22px;border:0;border-radius:16px;background:#ffd02e;color:#0c1a3a;font:700 16px/1.5 ${font};text-align:center;text-decoration:none;cursor:pointer`,
  link: "color:#1d5cff;font-weight:600",
  muted: "font-size:14px;color:#5a6785",
};

export const escapeHtml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export const link = (url: string, text: string): string => `<a href="${escapeHtml(url)}" style="${styles.link}">${text}</a>`;

/** Cells next to each other. Outlook does not pass the font on to a table in a table. */
export const row = (cells: string, style: string): string =>
  `<table ${table} style="font-family:${font};${style}"><tr>${cells}</tr></table>`;

/** A link that looks like the button. The cell is yellow too, for Outlook, which gives links no room inside. */
export const button = (url: string, text: string): string =>
  row(
    `<td align="center" style="padding:0;border-radius:16px;background:#ffd02e"><a href="${escapeHtml(url)}" style="${styles.button}">${text}</a></td>`,
    "margin:0",
  );

/** A picture from apps/web/public/mail. Old mails still ask for them, so a file there must not go away. */
export const picture = (appUrl: string, name: string, width: number, alt: string, style: string): string =>
  `<img src="${escapeHtml(appUrl)}/mail/${name}.png" width="${width}" alt="${alt}" style="${style}">`;

interface Page {
  title: string;
  body: string; // HTML, the caller escapes what it puts in
  footer?: string; // HTML
  appUrl: string; // "" on our own site
}

/**
 * The sky of the site above a white sheet. Its clouds are cut out of the picture, so they stay as
 * bright as the sheet when a mail program makes it dark. The comments are for Outlook, which knows no `max-width`.
 */
export const htmlPage = ({ title, body, footer = "", appUrl }: Page): string => `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width">
    <meta name="color-scheme" content="light">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#eef3fd;color:#0c1a3a;font:16px/1.5 ${font}">
    <table ${table} style="background:#eef3fd"><tr><td align="center" style="padding:16px 10px 32px">
      <!--[if mso]><table role="presentation" width="560" align="center"><tr><td><![endif]-->
      <table ${table} style="max-width:560px;border-radius:22px;background:#ffffff;color:#0c1a3a;font:16px/1.5 ${font};text-align:left">
        <tr><td>${picture(appUrl, "header", 560, "Uçuş Fiyat Alarmı", `display:block;width:100%;height:auto;border-radius:22px 22px 0 0;color:#1450f0;font:800 22px/2 ${font};text-align:center`)}</td></tr>
        <tr><td style="padding:12px 22px 28px">
${body}
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      <div style="max-width:516px;padding:16px 12px 0;${styles.muted}">${footer}</div>
    </td></tr></table>
  </body>
</html>`;
