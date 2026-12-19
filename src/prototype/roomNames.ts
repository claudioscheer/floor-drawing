/** Catalog names in Portuguese and Spanish, indexed by the English name. */
export const roomNames: Record<string, [string, string]> = {
  Room: ["Cômodo", "Habitación"],
  "Living room": ["Sala de estar", "Sala de estar"],
  "Dining room": ["Sala de jantar", "Comedor"],
  Kitchen: ["Cozinha", "Cocina"],
  Bedroom: ["Quarto", "Dormitorio"],
  Bathroom: ["Banheiro", "Baño"],
  Office: ["Escritório", "Oficina"],
};

/** Separate an explicit request for translated room labels from placement text.
 * @param q Case- and accent-folded request.
 * @returns Layout command and optional target language.
 */
export function roomLanguage(q: string) {
  const suffix = q.match(
    /\s+(?:in|em|en) (spanish|espanhol|espanol|portuguese|portugues|english|ingles)[.!?]*$/,
  );
  const language = suffix?.[1];
  return {
    command: suffix ? q.slice(0, suffix.index).trimEnd() : q,
    locale: !language
      ? undefined
      : /^(spanish|espan)/.test(language)
        ? "es"
        : language.startsWith("portugu")
          ? "pt-BR"
          : "en",
  };
}
