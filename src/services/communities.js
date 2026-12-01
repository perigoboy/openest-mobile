// Comunidades (API /api/communities) — mesmo contrato do web.
// Texto vai pelo socket quando conectado (tempo real, com confirmação); se
// não, pela API REST. As regras (ex.: só admins no Avisos) são do servidor.
import api from "./api";
import { getSocket, SOCKET_ACK_TIMEOUT_MS } from "./socket";
import { multipartUploadConfig } from "./uploadConfig";
import { resolveMediaUrl } from "../utils/mediaUrl";

export const COMMUNITY_CATEGORIES = ["Liberal", "Casais", "Não-Monogamia", "Geral"];
export const PRIVACY_OPTIONS = [
  { value: "open", label: "Aberta", description: "Qualquer pessoa entra", icon: "globe-outline" },
  { value: "approval", label: "Sob aprovação", description: "Admins aprovam os pedidos", icon: "shield-checkmark-outline" },
  { value: "invite_only", label: "Somente convite", description: "Não aparece em Descobrir", icon: "lock-closed-outline" },
];
export const privacyOption = (value) => PRIVACY_OPTIONS.find((p) => p.value === value) || PRIVACY_OPTIONS[0];

export const apiError = (err, fallback = "Não foi possível concluir agora.") =>
  err?.response?.data?.error || err?.message || fallback;

const base = (id) => `/api/communities/${encodeURIComponent(id)}`;
const midia = (url) => (url ? resolveMediaUrl(url) || url : null);

// URLs de mídia acessíveis pelo celular (localhost → IP da API).
const comMidia = (perfil) => (perfil ? { ...perfil, avatar: midia(perfil.avatar) } : perfil);
export const normalizeMessage = (m) => (m ? { ...m, media_url: midia(m.media_url), sender: comMidia(m.sender) } : m);
const normalizeCommunity = (c) => (c ? { ...c, avatar_url: midia(c.avatar_url) } : c);

export async function listCommunities(params = {}) {
  const { data } = await api.get("/api/communities", { params });
  return {
    mine: (data.mine || []).map(normalizeCommunity),
    pending: (data.pending || []).map(normalizeCommunity),
    discover: (data.discover || []).map(normalizeCommunity),
  };
}

export async function fetchMyMatches() {
  const { data } = await api.get("/api/communities/matches");
  return (data.matches || []).map(comMidia);
}

export async function uploadCommunityAvatar(asset) {
  if (!asset?.uri) throw new Error("Foto inválida.");
  const form = new FormData();
  form.append("image", { uri: asset.uri, name: asset.fileName || `comunidade-${Date.now()}.jpg`, type: asset.mimeType || "image/jpeg" });
  const { data } = await api.post("/api/communities/upload-avatar", form, multipartUploadConfig());
  return data.url;
}

export async function createCommunity(payload) {
  const { data } = await api.post("/api/communities", payload);
  return normalizeCommunity(data);
}

export async function fetchCommunity(id) {
  const { data } = await api.get(base(id));
  return normalizeCommunity(data);
}

export const joinCommunity = async (id) => (await api.post(`${base(id)}/join`)).data;
export const leaveCommunity = async (id) => (await api.post(`${base(id)}/leave`)).data;
export const deleteCommunity = async (id) => (await api.delete(base(id))).data;
export const fetchMembers = async (id) => ((await api.get(`${base(id)}/members`)).data.members || []).map(comMidia);
export const fetchRequests = async (id) => ((await api.get(`${base(id)}/requests`)).data.requests || []).map(comMidia);
export const approveRequest = async (id, userId) => (await api.post(`${base(id)}/requests/${userId}/approve`)).data;
export const rejectRequest = async (id, userId) => (await api.post(`${base(id)}/requests/${userId}/reject`)).data;

export async function fetchEligibleMatches(id) {
  const { data } = await api.get(`${base(id)}/eligible-matches`);
  return { canAdd: data.can_add !== false, matches: (data.matches || []).map(comMidia) };
}

export async function addMatchesToCommunity(id, userIds) {
  if (!Array.isArray(userIds) || !userIds.length) throw new Error("Selecione pelo menos uma pessoa.");
  const { data } = await api.post(`${base(id)}/members/from-matches`, { userIds });
  return data;
}

export const createGroup = async (id, payload) => (await api.post(`${base(id)}/groups`, payload)).data;
export const joinGroup = async (id, groupId) => (await api.post(`${base(id)}/groups/${groupId}/join`)).data;
export const leaveGroup = async (id, groupId) => (await api.post(`${base(id)}/groups/${groupId}/leave`)).data;
export const markGroupRead = async (id, groupId) => (await api.post(`${base(id)}/groups/${groupId}/read`)).data;

// Membros de um subgrupo (toque no nome do grupo, no chat): admins primeiro,
// com o formato (Individual/Casal) e as fotos para os Stories.
export async function fetchGroupMembers(id, groupId) {
  const { data } = await api.get(`${base(id)}/groups/${groupId}/members`);
  return {
    community: data?.community || null,
    group: data?.group || null,
    members: (data?.members || []).map((m) => ({
      ...comMidia(m),
      photos: Array.isArray(m.photos) ? m.photos.map(midia).filter(Boolean) : [],
    })),
  };
}

export async function fetchGroupMessages(id, groupId, page = 1) {
  const { data } = await api.get(`${base(id)}/groups/${groupId}/messages`, { params: { page, limit: 30 } });
  return { ...data, messages: (data.messages || []).map(normalizeMessage) };
}

export async function sendGroupText(id, groupId, content, replyToId = null) {
  const socket = getSocket();
  if (socket?.connected) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Tempo esgotado ao enviar a mensagem.")), SOCKET_ACK_TIMEOUT_MS);
      socket.emit("send_community_message", { group_id: Number(groupId), content, reply_to_id: replyToId }, (ack) => {
        clearTimeout(timer);
        if (ack?.ok) resolve(normalizeMessage(ack.message));
        else {
          const err = new Error(ack?.error || "Não foi possível enviar.");
          err.response = { status: ack?.status, data: { error: ack?.error } };
          reject(err);
        }
      });
    });
  }
  const { data } = await api.post(`${base(id)}/groups/${groupId}/messages`, { content, reply_to_id: replyToId });
  return normalizeMessage(data);
}

export async function sendGroupImage(id, groupId, asset, { caption = "", viewOnce = false, replyToId = null } = {}) {
  if (!asset?.uri) throw new Error("Imagem inválida para envio.");
  const form = new FormData();
  if (caption && caption.trim()) form.append("caption", caption.trim());
  if (viewOnce) form.append("is_view_once", "true");
  if (replyToId != null) form.append("reply_to_id", String(replyToId));
  form.append("image", { uri: asset.uri, name: asset.fileName || `grupo-${Date.now()}.jpg`, type: asset.mimeType || "image/jpeg" });
  const { data } = await api.post(`${base(id)}/groups/${groupId}/messages/image`, form, multipartUploadConfig());
  return normalizeMessage(data);
}

export async function openGroupViewOnce(id, messageId) {
  const { data } = await api.patch(`${base(id)}/messages/${messageId}/open-view-once`);
  return { url: midia(data.url), caption: data.caption || null };
}

export const fetchCommunityEvents = async (id) => (await api.get(`${base(id)}/events`)).data;
export const createCommunityEvent = async (id, payload) => (await api.post(`${base(id)}/events`, payload)).data;
export const rsvpCommunityEvent = async (id, eventId, going) => (await api.post(`${base(id)}/events/${eventId}/rsvp`, { going })).data;
export const deleteCommunityEvent = async (id, eventId) => (await api.delete(`${base(id)}/events/${eventId}`)).data;
