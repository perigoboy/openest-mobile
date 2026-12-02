// Curtidas e perfil de outra pessoa (mesmo contrato do web):
//   POST /api/interactions          curtir/passar com origem (comunidade/Descobrir)
//   GET  /api/interactions/received "Quem curtiu você"
//   GET  /api/users/:id             perfil completo + relationshipWithMe
// Também guarda o contador de curtidas recebidas (badge em Conversas e
// Comunidades), atualizado pelo socket `new_like_received`.
import api from "./api";
import { resolveMediaUrl } from "../utils/mediaUrl";

const midia = (url) => (url ? resolveMediaUrl(url) || url : null);
const comFotos = (p) =>
  p ? { ...p, avatar: midia(p.avatar), photos: Array.isArray(p.photos) ? p.photos.map(midia).filter(Boolean) : [] } : p;

export async function likeUser(targetUserId, { source = "discovery", communityId = null } = {}) {
  const { data } = await api.post("/api/interactions", { targetUserId, type: "like", source, communityId });
  return data; // { matched, status, conversationId? }
}

// ── Super Match (★): 2 a cada 24h ───────────────────────────────────────
export const SUPER_LIMIT = 2;
export const SUPER_COLOR = "#F59E0B";
export const SUPER_QUOTA_PADRAO = { limit: SUPER_LIMIT, used: 0, remaining: SUPER_LIMIT, nextResetAt: null };

export async function fetchSuperQuota() {
  const { data } = await api.get("/api/interactions/super-like-quota");
  return { ...SUPER_QUOTA_PADRAO, ...(data || {}) };
}

// Envia o ★. Resposta: { matched, conversationId, isSuperMatch, superQuota }.
// 429 (cota acabou) chega como erro com response.data.nextResetAt.
export async function superLikeUser(targetUserId, { source = "discovery", communityId = null } = {}) {
  const { data } = await api.post("/api/interactions", { targetUserId, type: "like", isSuper: true, source, communityId });
  return data;
}

// "3h 20min" / "45min" até a próxima recarga (nextResetAt em ISO).
export function formatarRecarga(nextResetAt, agora = new Date()) {
  const alvo = nextResetAt ? new Date(nextResetAt).getTime() : NaN;
  if (!Number.isFinite(alvo)) return "algumas horas";
  const minutos = Math.max(1, Math.ceil((alvo - agora.getTime()) / 60000));
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return h ? `${h}h ${m}min` : `${m}min`;
}

export function avisoLimiteSuper(nextResetAt, agora = new Date()) {
  return `Você já usou seus 2 Super Matches de hoje. Próximo disponível em ${formatarRecarga(nextResetAt, agora)}.`;
}

export async function passUser(targetUserId, { source = "discovery", communityId = null } = {}) {
  const { data } = await api.post("/api/interactions", { targetUserId, type: "pass", source, communityId });
  return data;
}

export async function fetchReceivedLikes() {
  const { data } = await api.get("/api/interactions/received");
  const likes = Array.isArray(data?.likes) ? data.likes.map(comFotos) : [];
  setLikesCount(likes.length);
  return { count: likes.length, likes };
}

export async function fetchUserProfile(userId) {
  const { data } = await api.get(`/api/users/${encodeURIComponent(userId)}`);
  return comFotos(data);
}

// Botão contextual conforme a relação comigo.
export function relationAction(relationship) {
  switch (relationship) {
    case "matched":
      return { key: "chat", label: "Abrir chat privado", icon: "chatbubble-ellipses-outline", highlight: false };
    case "liked_me":
      return { key: "like_back", label: "Curtir de volta (Dar Match)", icon: "heart", highlight: true };
    case "liked_by_me":
      return { key: "sent", label: "Curtida enviada", icon: "checkmark-circle", highlight: false, disabled: true };
    case "self":
      return null;
    default:
      return { key: "like", label: "Curtir / Dar Match", icon: "heart-outline", highlight: false };
  }
}

// ── Contador de curtidas recebidas (pub/sub simples) ─────────────────────
let contador = 0;
const ouvintes = new Set();

export function getLikesCount() {
  return contador;
}

export function setLikesCount(valor) {
  const novo = Math.max(0, Number(valor) || 0);
  if (novo === contador) return;
  contador = novo;
  ouvintes.forEach((fn) => {
    try {
      fn(novo);
    } catch (error) {
      console.error("Erro no contador de curtidas:", error);
    }
  });
}

export function subscribeLikesCount(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

// Atualiza o contador pela API (sem quebrar a tela se falhar).
export async function refreshLikesCount() {
  try {
    const { data } = await api.get("/api/interactions/received");
    setLikesCount(Array.isArray(data?.likes) ? data.likes.length : data?.count || 0);
  } catch (_) {
    // offline: mantém o último valor
  }
  return contador;
}
