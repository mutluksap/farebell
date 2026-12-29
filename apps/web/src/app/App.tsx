import { Route, Routes } from "react-router";
import { AlertDetailPage } from "../features/alerts/AlertDetailPage.tsx";
import { AlertFormPage } from "../features/alerts/AlertFormPage.tsx";
import { AlertsPage } from "../features/alerts/AlertsPage.tsx";
import { ForgotPasswordPage } from "../features/auth/ForgotPasswordPage.tsx";
import { LoginPage } from "../features/auth/LoginPage.tsx";
import { RegisterPage } from "../features/auth/RegisterPage.tsx";
import { ResetPasswordPage } from "../features/auth/ResetPasswordPage.tsx";
import { VerifyEmailPage } from "../features/auth/VerifyEmailPage.tsx";
import { ProfilePage } from "../features/profile/ProfilePage.tsx";
import { AppLayout } from "./layout/AppLayout.tsx";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { RequireAccess } from "./RequireAccess.tsx";

export function App() {
  return (
    <Routes>
      <Route element={<RequireAccess access="guest" />}>
        <Route path="/giris" element={<LoginPage />} />
        <Route path="/kayit" element={<RegisterPage />} />
      </Route>
      <Route element={<RequireAccess access="user" />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<AlertsPage />} />
          <Route path="/alarm/yeni" element={<AlertFormPage />} />
          <Route path="/alarm/:id" element={<AlertDetailPage />} />
          <Route path="/alarm/:id/duzenle" element={<AlertFormPage />} />
          <Route path="/profil" element={<ProfilePage />} />
        </Route>
      </Route>
      <Route path="/sifremi-unuttum" element={<ForgotPasswordPage />} />
      <Route path="/sifre-sifirla" element={<ResetPasswordPage />} />
      <Route path="/eposta-dogrula" element={<VerifyEmailPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
