import { Link } from "react-router";
import { PageTitle } from "../../components/PageTitle.tsx";

export function AlertNotFound() {
  return (
    <>
      <PageTitle>Sayfa bulunamadı</PageTitle>
      <h1>Sayfa bulunamadı</h1>
      <p>Aradığın alarm yok veya silinmiş.</p>
      <p>
        <Link to="/">Ana sayfaya dön</Link>
      </p>
    </>
  );
}
