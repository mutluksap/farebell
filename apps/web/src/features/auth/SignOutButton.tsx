import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useAddPushDeviceMutation, useRemovePushDeviceMutation } from "../profile/profileApi.ts";
import { getSubscription, toDevice } from "../profile/push.ts";
import { useSignOutMutation } from "./authApi.ts";

export function SignOutButton() {
  const [signOut, { isLoading, error }] = useSignOutMutation();
  const [removeDevice, { isLoading: isRemoving }] = useRemovePushDeviceMutation();
  const [addDevice] = useAddPushDeviceMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  async function handleClick() {
    // Whoever uses this device next must not see the notifications.
    const subscription = await getSubscription().catch(() => null);
    if (subscription) await removeDevice({ endpoint: subscription.endpoint });
    const result = await signOut();
    if (result.error) {
      if (subscription) addDevice(toDevice(subscription, false)); // still signed in
      return;
    }
    await subscription?.unsubscribe().catch(() => {});
    dispatch(api.util.resetApiState());
    navigate("/giris", { replace: true });
  }

  return (
    <>
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}
      <Button variant="secondary" onClick={handleClick} disabled={isLoading || isRemoving}>
        Çıkış yap
      </Button>
    </>
  );
}
