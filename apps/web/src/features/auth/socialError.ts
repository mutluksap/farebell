/** `error` query values that Google sign in appends to `errorCallbackURL`. */
export function socialErrorMessage(error: string): string {
  if (error === "account_not_linked") {
    return "Bu e-postayla, henüz doğrulanmamış şifreli bir hesap var. Güvenliğin için Google'ı bağlamadık. Şifrenle giriş yapıp e-postanı doğrula. Şifreni bilmiyorsan “Şifremi unuttum”u kullan.";
  }
  if (error === "google_email_not_verified") {
    return "Google bu hesabın e-postasını doğrulamamış. E-postanı Google'da doğrula ya da şifreyle kayıt ol.";
  }
  if (error === "access_denied") return "Google ile girişten vazgeçtin.";
  return "Google ile giriş yapılamadı. Tekrar dene.";
}
