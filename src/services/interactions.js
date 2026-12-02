import api from "./api";

export async function likeProfile(profileId) {
  return (await likeProfileWithMatch(profileId)).match;
}

// Mesma curtida, com a conversa criada pelo match (para abrir o chat direto
// do "É um Match!"): { match, conversationId }.
export async function likeProfileWithMatch(profileId) {
  if (profileId === null || profileId === undefined || profileId === "") {
    throw new Error("Não foi possível curtir um perfil sem identificador.");
  }

  const { data } = await api.post(`/api/curtir/${encodeURIComponent(profileId)}`);
  if (typeof data?.match !== "boolean") {
    throw new Error("A resposta da API de curtida não contém o resultado do match.");
  }

  return { match: data.match, conversationId: data.match ? data.conversationId ?? null : null };
}

// Passar um perfil (swipe para a esquerda / botão X). Mesma rota do web:
// POST /api/passar/:usuarioId — o perfil não volta a aparecer na Descoberta.
export async function passProfile(profileId) {
  if (profileId === null || profileId === undefined || profileId === "") {
    throw new Error("Não foi possível passar um perfil sem identificador.");
  }
  const { data } = await api.post(`/api/passar/${encodeURIComponent(profileId)}`);
  return data;
}

// A API antiga respondia 400 "Você já curtiu este perfil." ao repetir uma
// curtida (a atual responde 200 idempotente). Esse caso não é falha: o perfil
// já foi processado, então a Descoberta só segue para o próximo cartão.
const ALREADY_PROCESSED = /j[áa]\s+(curtiu|passou|interagiu|registr)/i;

export function isAlreadyProcessedError(error) {
  const status = error?.response?.status;
  if (status !== 400 && status !== 409) return false;
  const body = error?.response?.data;
  const text = typeof body === "string" ? body : body?.message || body?.error || "";
  return ALREADY_PROCESSED.test(String(text));
}
