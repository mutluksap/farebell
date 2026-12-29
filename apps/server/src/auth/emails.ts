import type { EmailMessage } from "../notifications/email.ts";
import { escapeHtml, htmlPage, styles } from "../notifications/html.ts";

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
  return {
    to,
    subject,
    text: `${intro}\n\n${url}\n\n${footer}`,
    html: htmlPage(
      subject,
      `<p>${intro}</p>
<p><a href="${escapeHtml(url)}" style="${styles.button}">${button}</a></p>
<p style="${styles.muted}">${footer}</p>`,
    ),
  };
}
