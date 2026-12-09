import { permanentRedirect } from "next/navigation";
import { SIGN_IN_PATH, safeRelativeReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";

// Discord uniquement (09/12/2026) : l'inscription email/mot de passe est
// supprimée, le compte se crée au premier passage par Discord sur /signin.
// Redirection PERMANENTE (308) plutôt qu'un 404 pour les liens déjà indexés ;
// return_to est conservé (re-validé : chemin relatif sûr uniquement).
export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string }>;
}) {
  const returnTo = safeRelativeReturnPath((await searchParams).return_to || "/");
  permanentRedirect(
    returnTo === "/" ? SIGN_IN_PATH : `${SIGN_IN_PATH}?return_to=${encodeURIComponent(returnTo)}`,
  );
}
