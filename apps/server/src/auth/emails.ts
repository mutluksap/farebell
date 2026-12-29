import type { EmailMessage } from "../notifications/email.ts";

// The user's name is left out on purpose: anyone can sign up with someone else's
// address, so the name could carry an attacker's text into a stranger's inbox.
interface Content {
  subject: string;
  intro: string;
  button: string;
  footer: string;
}

const verification: Content = {
  subject: "E-postanı doğrula",
  intro: "Uçuş Fiyat Alarmı hesabını kullanmaya başlamak için e-postanı doğrula. Bağlantı 1 saat geçerli.",
  button: "E-postamı doğrula",
  footer: "Bu hesabı sen açmadıysan bağlantıya tıklama ve bu maili yok say.",
};

const passwordReset: Content = {
  subject: "Şifreni yenile",
  intro: "Uçuş Fiyat Alarmı şifreni yenilemek için aşağıdaki bağlantıyı kullan. Bağlantı 1 saat geçerli.",
  button: "Yeni şifre belirle",
  footer: "Bunu sen istemediysen bu maili yok say, şifren değişmez.",
};

export const verificationEmail = (to: string, url: string) => render(to, url, verification);
export const passwordResetEmail = (to: string, url: string) => render(to, url, passwordReset);

function render(to: string, url: string, { subject, intro, button, footer }: Content): EmailMessage {
  const href = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return {
    to,
    subject,
    text: `${intro}\n\n${url}\n\n${footer}`,
    html: `<!doctype html>
<html lang="tr">
  <body style="margin:0;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#1b2430">
    <p>${intro}</p>
    <p><a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1b2430;color:#ffffff;text-decoration:none">${button}</a></p>
    <p style="font-size:14px;color:#5b6675">${footer}</p>
  </body>
</html>`,
  };
}
