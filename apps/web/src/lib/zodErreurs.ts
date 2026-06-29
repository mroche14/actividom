/**
 * Aplatit une erreur de validation zod (`ZodError`) en une liste de messages
 * lisibles, à afficher sous un formulaire. Chaque message de champ est préfixé
 * par le nom du champ concerné ; les messages de niveau formulaire (refine)
 * restent seuls.
 *
 * Typage structurel (`flatten()`) pour ne pas dépendre directement de `zod`
 * côté front : la dépendance vit dans `@actividom/shared`.
 */
type ErreurAplatissable = {
  flatten(): {
    formErrors: string[];
    fieldErrors: Record<string, string[] | undefined>;
  };
};

export function messagesZod(error: ErreurAplatissable): string[] {
  const { formErrors, fieldErrors } = error.flatten();
  const parChamp = Object.entries(fieldErrors).flatMap(([champ, msgs]) =>
    (msgs ?? []).map((m) => `${champ} : ${m}`),
  );
  return [...formErrors, ...parChamp];
}
