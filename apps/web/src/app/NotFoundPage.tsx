import { Link } from "react-router";
import { AuthPanel } from "../features/auth/AuthPanel.tsx";

export function NotFoundPage() {
  return (
    <AuthPanel title="Sayfa bulunamadı">
      <p>Aradığın adres yok veya taşınmış.</p>
      <p>
        <Link to="/">Ana sayfaya dön</Link>
      </p>
    </AuthPanel>
  );
}
