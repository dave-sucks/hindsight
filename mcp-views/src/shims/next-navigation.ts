/** next/navigation inside the view: going to a page opens it in Hindsight. */
import { openLink } from "../links";

const router = { push: openLink };

export function useRouter() {
  return router;
}
