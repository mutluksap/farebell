import { Link } from "react-router";
import { PageHeader } from "../../components/PageHeader.tsx";

export function AlertNotFound() {
  return (
    <>
      <PageHeader title="Sayfa bulunamadı" />
      <p>Aradığın alarm yok veya silinmiş.</p>
      <p>
        <Link to="/">Ana sayfaya dön</Link>
      </p>
    </>
  );
}
