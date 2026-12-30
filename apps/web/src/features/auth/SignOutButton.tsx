import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import { api } from "../../app/api.ts";
import { errorMessage } from "../../app/errorMessage.ts";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useAddPushDeviceMutation, useRemovePushDeviceMutation } from "../profile/profileApi.ts";
import { getSubscription, keepFor, toDevice } from "../profile/push.ts";
import { useSignOutMutation } from "./authApi.ts";
import { useSession } from "./useSession.ts";

export function SignOutButton() {
  const [signOut, { isLoading, error }] = useSignOutMutation();
  const [removeDevice, { isLoading: isRemoving }] = useRemovePushDeviceMutation();
  const [addDevice] = useAddPushDeviceMutation();
  const userId = useSession().data?.user.id;
  const dispatch = useDispatch();
  const navigate = useNavigate();

  async function handleClick() {
    // Whoever uses this device next must not see the notifications. The browser keeps its subscription,
    // so they are on again when the same user signs in here (usePushSync).
    const subscription = await getSubscription().catch(() => null);
    const removal = subscription && (await removeDevice({ endpoint: subscription.endpoint }));
    const result = await signOut();
    if (result.error) {
      if (subscription) await addDevice(toDevice(subscription, false)); // still signed in
      return;
    }
    if (removal?.error) await subscription?.unsubscribe().catch(() => {}); // the server would still send to it
    else if (userId) keepFor(userId);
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
