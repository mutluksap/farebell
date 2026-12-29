import { useEffect } from "react";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { appUrl } from "./appUrl.ts";
import { useSignInSocialMutation } from "./authApi.ts";

export function GoogleButton({ errorPath }: { errorPath: "/giris" | "/kayit" }) {
  const [signInSocial, { isLoading, isSuccess, error, reset }] = useSignInSocialMutation();

  // Coming back with the browser's back button restores the page with the button still locked.
  useEffect(() => {
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, [reset]);

  async function handleClick() {
    const result = await signInSocial({ callbackURL: appUrl("/"), errorCallbackURL: appUrl(errorPath) });
    if (result.data) window.location.assign(result.data.url);
  }

  if (!__GOOGLE_SIGN_IN__) return null;
  return (
    <>
      <Button variant="secondary" onClick={handleClick} disabled={isLoading || isSuccess}>
        Google ile devam et
      </Button>
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
    </>
  );
}
