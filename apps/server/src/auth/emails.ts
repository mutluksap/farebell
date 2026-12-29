import type { EmailMessage } from "../notifications/email.ts";
import { button as buttonLink, htmlPage, styles } from "../notifications/html.ts";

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

export const verificationEmail = (to: string, url: string, appUrl: string) => render(to, url, appUrl, verification);
export const passwordResetEmail = (to: string, url: string, appUrl: string) => render(to, url, appUrl, passwordReset);

function render(to: string, url: string, appUrl: string, { subject, intro, button, footer }: Content): EmailMessage {
  return {
    to,
    subject,
    text: `${intro}\n\n${url}\n\n${footer}`,
    html: htmlPage({
      title: subject,
      body: `<h1 style="${styles.title}">${subject}</h1>
<p style="margin:12px 0 24px">${intro}</p>
${buttonLink(url, button)}
<p style="margin:24px 0 0;${styles.muted}">${footer}</p>`,
      appUrl,
    }),
  };
}
