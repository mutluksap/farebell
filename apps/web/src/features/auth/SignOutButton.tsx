import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useSignOutMutation } from "./authApi.ts";

export function SignOutButton() {
  const [signOut, { isLoading, error }] = useSignOutMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  async function handleClick() {
    const result = await signOut();
    if (result.error) return;
    dispatch(api.util.resetApiState());
    navigate("/giris", { replace: true });
  }

  return (
    <>
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      <Button variant="secondary" onClick={handleClick} disabled={isLoading}>
        Çıkış yap
      </Button>
    </>
  );
}
