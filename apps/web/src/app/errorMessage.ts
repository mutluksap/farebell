import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, type AlertError, type MeError } from "@flight-radar/shared";

const meMessages: Record<MeError, string> = {
  unauthorized: "Oturumun kapanmış. Tekrar giriş yap.",
  forbidden: "Bu işlem için yetkin yok.",
  invalid_input: "Girdiğin bilgileri kontrol et.",
  password_required: "Devam etmek için şifreni yaz.",
  invalid_password: "Şifre yanlış.",
  sign_in_again: "Güvenlik için çıkış yapıp yeniden giriş yap, sonra tekrar dene.",
  push_failed: "Deneme bildirimi gönderilemedi. Biraz sonra tekrar dene.",
};

export const alertMessages: Record<Exclude<AlertError, MeError>, string> = {
  email_not_verified: "Alarm kurmak için önce e-postanı doğrula.",
  not_found: "Alarm bulunamadı.",
  unknown_airport: "Bu havalimanı tanınmıyor. Listeden yeniden seç.",
  same_place: "Kalkış ve varış aynı yer olamaz.",
  departure_in_past: "Gidiş tarihi geçmişte olamaz.",
  return_before_departure: "Dönüş, gidişten önce olamaz.",
};

const authMessages: Record<string, string> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Bu e-postayla zaten bir hesap var. Giriş yapmayı dene.",
  VALIDATION_ERROR: "Girdiğin bilgileri kontrol et.",
  INVALID_EMAIL: "Geçerli bir e-posta adresi yaz.",
  PASSWORD_TOO_SHORT: `Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı.`,
  PASSWORD_TOO_LONG: `Şifre en fazla ${PASSWORD_MAX_LENGTH} karakter olabilir.`,
  INVALID_EMAIL_OR_PASSWORD: "E-posta veya şifre yanlış.",
  INVALID_PASSWORD: "Mevcut şifren yanlış.",
  INVALID_TOKEN: "Bağlantı geçersiz veya süresi dolmuş.",
  TOKEN_EXPIRED: "Bağlantının süresi dolmuş.",
  USER_NOT_FOUND: "Bu bağlantıya ait bir hesap bulunamadı.",
  INVALID_USER: "Bu bağlantı, açık olan hesaba ait değil.",
  EMAIL_ALREADY_VERIFIED: "E-postan zaten doğrulanmış.",
  DAILY_EMAILS_USED: "Bugün gönderebileceğimiz mail sayısı doldu. Yarın tekrar dene.",
  PROVIDER_NOT_FOUND: "Google ile giriş şu an kullanılamıyor.",
};

const fallback = "Bir şeyler ters gitti. Tekrar dene.";

export function errorCode(error: unknown): string | undefined {
  const data = (error as { data?: { code?: unknown; error?: unknown } } | undefined)?.data;
  const code = data?.code ?? data?.error;
  return typeof code === "string" ? code : undefined;
}

export function errorMessage(error: unknown): string {
  const { status, data } = (error ?? {}) as { status?: unknown; data?: { retryAfter?: number } };

  if (status === 429) {
    const seconds = data?.retryAfter;
    const wait = !seconds ? "Biraz" : seconds < 60 ? `${seconds} saniye` : `${Math.ceil(seconds / 60)} dakika`;
    return `Çok fazla deneme yaptın. ${wait} sonra tekrar dene.`;
  }
  if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") {
    return "Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.";
  }

  const code = errorCode(error);
  if (!code) return fallback;
  return authMessages[code] ?? meMessages[code as MeError] ?? alertMessages[code as keyof typeof alertMessages] ?? fallback;
}
